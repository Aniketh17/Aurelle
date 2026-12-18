/**
 * The operation planner: ONE implementation of every write, shared by the phone (IndexedDB)
 * and the server (D1). It reads current state through a tiny Reader interface and returns the
 * full rows to upsert. It never writes and never reads the clock (`now` is passed in).
 *
 * Domain rules that refuse an operation throw `Rejection` with a message fit for the user.
 */
import { INGREDIENT_BY_ID, checkTransaction, iouOutstanding, nextOccurrence, type LLine, type LTxn } from '@aurelle/core';
import { onboardingRows } from './onboarding.ts';
import { settingsPatchColumns, type LineIn, type Operation } from './ops.ts';
import type {
  AccountRow,
  CategoryRow,
  IouRow,
  OccurrenceStateRow,
  PersonRow,
  RowOf,
  ScheduleRow,
  SettingsRow,
  SyncedTable,
  TransactionLineRow,
  TransactionRow,
} from './rows.ts';

export class Rejection extends Error {}

export interface Reader {
  get<T extends SyncedTable>(table: T, id: string): Promise<RowOf<T> | null>;
  /** Rows where `field` equals `value` (deleted rows included). */
  where<T extends SyncedTable>(table: T, field: string, value: string): Promise<RowOf<T>[]>;
}

export interface Mutation<T extends SyncedTable = SyncedTable> {
  table: T;
  row: RowOf<T>;
}

type Std = { created_at: string; updated_at: string; deleted_at: string | null; version: number };
const fresh = (now: string): Std => ({ created_at: now, updated_at: now, deleted_at: null, version: 1 });
const bump = <R extends Std>(row: R, changes: Partial<R>, now: string): R => ({ ...row, ...changes, updated_at: now, version: row.version + 1 });
const m = <T extends SyncedTable>(table: T, row: RowOf<T>): Mutation => ({ table, row }) as Mutation;

/** Defaults for the single settings row (mirror migration defaults). */
export function defaultSettings(now: string): SettingsRow {
  return {
    id: 'me',
    display_name: null,
    theme: 'system',
    country: 'NZ',
    currency: 'NZD',
    timezone: 'Pacific/Auckland',
    date_format: 'DD/MM/YYYY',
    budget_period: 'fortnightly',
    period_anchor_date: null,
    emergency_buffer_cents: 0,
    warnings_enabled: 1,
    warning_threshold_pct: 80,
    balance_check_interval_days: 7,
    shopping_frequency: null,
    onboarding_completed_at: null,
    ...fresh(now),
  };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/** Merchant ids are derived from the name so every device produces the same id (R4). */
export function merchantId(name: string): string | null {
  const slug = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug ? `m-${slug}` : null;
}

export const iouIdForLine = (lineId: string) => `i-${lineId}`;
export const occurrenceStateId = (scheduleId: string, dueDate: string) => `o-${scheduleId}-${dueDate}`.slice(0, 64);

async function need<T>(p: Promise<T | null>, msg: string): Promise<T> {
  const v = await p;
  if (!v || (typeof v === 'object' && 'deleted_at' in v && (v as { deleted_at: unknown }).deleted_at)) throw new Rejection(msg);
  return v;
}

async function liveAccount(r: Reader, id: string): Promise<AccountRow> {
  const a = await need(r.get('accounts', id), 'That account no longer exists.');
  if (a.archived_at) throw new Rejection(`“${a.name}” is archived.`);
  return a;
}

async function liveCategory(r: Reader, id: string): Promise<CategoryRow> {
  return need(r.get('categories', id), 'That category no longer exists.');
}

/** Resolve people referenced by lines: existing, or created in this operation. */
async function people(r: Reader, ids: string[], newPeople: { id: string; name: string }[], now: string): Promise<Mutation[]> {
  const out: Mutation[] = [];
  const created = new Map(newPeople.map((p) => [p.id, p]));
  for (const id of new Set(ids)) {
    if (created.has(id)) {
      if (await r.get('people', id)) throw new Rejection('That person already exists.');
      const p = created.get(id)!;
      out.push(m('people', { id, name: p.name, note: null, archived_at: null, ...fresh(now) } satisfies PersonRow));
    } else {
      await need(r.get('people', id), 'That person no longer exists.');
    }
  }
  return out;
}

async function merchantMutation(
  r: Reader,
  merchant: { id: string; name: string } | null,
  lines: LineIn[],
  account_id: string,
  date: string,
  now: string,
): Promise<{ mutation: Mutation | null; id: string | null }> {
  if (!merchant) return { mutation: null, id: null };
  if (merchantId(merchant.name) !== merchant.id) throw new Rejection('Merchant id does not match its name.');
  const existing = await r.get('merchants', merchant.id);
  const category = lines.find((l) => l.category_id)?.category_id ?? existing?.default_category_id ?? null;
  const row = existing
    ? bump(existing, { name: merchant.name, default_category_id: category, default_account_id: account_id, last_used_on: date, deleted_at: null }, now)
    : { id: merchant.id, name: merchant.name, default_category_id: category, default_account_id: account_id, last_used_on: date, ...fresh(now) };
  return { mutation: m('merchants', row), id: merchant.id };
}

/** Lines + the IOUs their person-shares create. */
function lineRows(txn: TransactionRow, lines: LineIn[], description: string | null, now: string): { lines: TransactionLineRow[]; ious: IouRow[] } {
  const L: TransactionLineRow[] = lines.map((l) => ({ id: l.id, transaction_id: txn.id, category_id: l.category_id, person_id: l.person_id, amount_cents: l.amount_cents, ...fresh(now) }));
  const I: IouRow[] = lines
    .filter((l) => l.person_id)
    .map((l) => ({
      id: iouIdForLine(l.id),
      person_id: l.person_id!,
      direction: 'owed_to_me',
      amount_cents: l.amount_cents,
      date: txn.date,
      description,
      category_id: null,
      origin_line_id: l.id,
      written_off_on: null,
      write_off_category_id: null,
      ...fresh(now),
    }));
  return { lines: L, ious: I };
}

function engineCheck(txn: TransactionRow, lines: TransactionLineRow[]) {
  const problem = checkTransaction(txn as LTxn, lines as LLine[]);
  if (problem) throw new Rejection(problem);
}

async function checkLineRefs(r: Reader, txn: TransactionRow, lines: LineIn[]) {
  for (const l of lines) {
    if (l.category_id) {
      const c = await liveCategory(r, l.category_id);
      const want = txn.kind === 'income' ? 'income' : 'expense';
      if (c.kind !== want) throw new Rejection(`“${c.name}” is an ${c.kind} category.`);
    }
  }
  if (txn.kind === 'refund') {
    if (!txn.refund_of_id) return;
    const orig = await need(r.get('transactions', txn.refund_of_id), 'The original purchase no longer exists.');
    if (orig.kind !== 'expense') throw new Rejection('Only an expense can be refunded.');
  }
}

/** Every IOU created from these lines must have no repayments before it can change. */
async function assertUnsettled(r: Reader, lineIds: string[]) {
  for (const id of lineIds) {
    const iou = await r.get('ious', iouIdForLine(id));
    if (!iou || iou.deleted_at) continue;
    const s = (await r.where('settlements', 'iou_id', iou.id)).filter((x) => !x.deleted_at);
    if (s.length) throw new Rejection('Someone has already paid back part of this. Remove that repayment first.');
    if (iou.written_off_on) throw new Rejection('A share of this was written off. Undo the write-off first.');
  }
}

function isOccurrence(s: ScheduleRow, due: string): boolean {
  return nextOccurrence(s, due) === due;
}

/* ------------------------------------------------------------------ */
/* The planner                                                         */
/* ------------------------------------------------------------------ */

export async function planOp(op: Operation, r: Reader, now: string): Promise<Mutation[]> {
  switch (op.type) {
    case 'settings.patch': {
      const s = (await r.get('settings', 'me')) ?? defaultSettings(now);
      return [m('settings', bump(s, settingsPatchColumns(op.payload) as Partial<SettingsRow>, now))];
    }

    case 'onboarding.complete': {
      const s = (await r.get('settings', 'me')) ?? defaultSettings(now);
      if (s.onboarding_completed_at) throw new Rejection('Setup was already completed.');
      const rows = onboardingRows(op.payload, op.op_id, now);
      for (const a of rows.accounts) if (await r.get('accounts', a.id)) throw new Rejection('Duplicate account.');
      for (const t of rows.transactions) if (await r.get('transactions', t.id)) throw new Rejection('Duplicate transaction.');
      return [
        m('settings', bump(s, rows.settings, now)),
        ...rows.accounts.map((x) => m('accounts', x)),
        ...rows.transactions.map((x) => m('transactions', x)),
        ...rows.schedules.map((x) => m('schedules', x)),
        ...rows.budgets.map((x) => m('budgets', x)),
        ...rows.stores.map((x) => m('stores', x)),
      ];
    }

    case 'txn.record': {
      const p = op.payload;
      if (await r.get('transactions', p.txn.id)) throw new Rejection('This was already recorded.');
      await liveAccount(r, p.txn.account_id);
      const out: Mutation[] = await people(r, p.lines.flatMap((l) => (l.person_id ? [l.person_id] : [])), p.new_people, now);
      const merchant = await merchantMutation(r, p.merchant, p.lines, p.txn.account_id, p.txn.date, now);
      const txn: TransactionRow = {
        ...p.txn,
        merchant_id: merchant.id,
        transfer_group_id: null,
        source: p.occurrence ? 'occurrence' : 'manual',
        op_id: op.op_id,
        ...fresh(now),
      };
      await checkLineRefs(r, txn, p.lines);
      const { lines, ious } = lineRows(txn, p.lines, p.txn.description ?? p.merchant?.name ?? null, now);
      engineCheck(txn, lines);
      if (merchant.mutation) out.push(merchant.mutation);
      out.push(m('transactions', txn), ...lines.map((x) => m('transaction_lines', x)), ...ious.map((x) => m('ious', x)));

      if (p.occurrence) {
        const s = await need(r.get('schedules', p.occurrence.schedule_id), 'That bill no longer exists.');
        const want = s.kind === 'income' ? 'income' : 'expense';
        if (txn.kind !== want) throw new Rejection(s.kind === 'income' ? 'Expected pay is recorded as income.' : 'A bill is paid with an expense.');
        if (!isOccurrence(s, p.occurrence.due_date)) throw new Rejection('That date is not one of this bill’s due dates.');
        const sid = occurrenceStateId(s.id, p.occurrence.due_date);
        const st = await r.get('occurrence_states', sid);
        if (st && !st.deleted_at && st.status === 'paid') throw new Rejection(`${s.name} for that date is already marked paid.`);
        const row: OccurrenceStateRow = st
          ? bump(st, { status: 'paid', transaction_id: txn.id, deleted_at: null }, now)
          : { id: sid, schedule_id: s.id, due_date: p.occurrence.due_date, status: 'paid', expected_amount_cents: null, transaction_id: txn.id, ...fresh(now) };
        out.push(m('occurrence_states', row));
      }
      return out;
    }

    case 'txn.update': {
      const p = op.payload;
      const old = await need(r.get('transactions', p.txn.id), 'This transaction no longer exists.');
      if (old.kind !== p.txn.kind) throw new Rejection('The type of a transaction can’t be changed.');
      if (!['expense', 'income', 'refund', 'adjustment', 'opening_balance'].includes(old.kind)) throw new Rejection('This kind of entry can’t be edited; delete and record it again.');
      if (old.kind === 'opening_balance' && (p.lines.length || p.txn.account_id !== old.account_id)) throw new Rejection('Only the amount and date of an opening balance can change.');
      await liveAccount(r, p.txn.account_id);
      const oldLines = (await r.where('transaction_lines', 'transaction_id', old.id)).filter((l) => !l.deleted_at);
      await assertUnsettled(r, oldLines.map((l) => l.id));

      const out: Mutation[] = await people(r, p.lines.flatMap((l) => (l.person_id ? [l.person_id] : [])), p.new_people, now);
      const merchant = await merchantMutation(r, p.merchant, p.lines, p.txn.account_id, p.txn.date, now);
      const txn = bump(old, { ...p.txn, merchant_id: merchant.id }, now);
      await checkLineRefs(r, txn, p.lines);
      for (const l of p.lines) if (oldLines.some((o) => o.id === l.id) || (await r.get('transaction_lines', l.id))) throw new Rejection('Line ids must be new.');
      const { lines, ious } = lineRows(txn, p.lines, p.txn.description ?? p.merchant?.name ?? null, now);
      engineCheck(txn, lines);

      for (const l of oldLines) {
        out.push(m('transaction_lines', bump(l, { deleted_at: now }, now)));
        const iou = await r.get('ious', iouIdForLine(l.id));
        if (iou && !iou.deleted_at) out.push(m('ious', bump(iou, { deleted_at: now }, now)));
      }
      if (merchant.mutation) out.push(merchant.mutation);
      out.push(m('transactions', txn), ...lines.map((x) => m('transaction_lines', x)), ...ious.map((x) => m('ious', x)));
      return out;
    }

    case 'txn.delete': {
      const t = await need(r.get('transactions', op.payload.id), 'This transaction no longer exists.');
      if (t.kind === 'opening_balance') throw new Rejection('The opening balance can be edited, but not deleted.');
      const group = t.transfer_group_id ? (await r.where('transactions', 'transfer_group_id', t.transfer_group_id)).filter((x) => !x.deleted_at) : [t];
      const out: Mutation[] = [];
      for (const x of group) {
        const lines = (await r.where('transaction_lines', 'transaction_id', x.id)).filter((l) => !l.deleted_at);
        await assertUnsettled(r, lines.map((l) => l.id));
        out.push(m('transactions', bump(x, { deleted_at: now }, now)));
        for (const l of lines) {
          out.push(m('transaction_lines', bump(l, { deleted_at: now }, now)));
          const iou = await r.get('ious', iouIdForLine(l.id));
          if (iou && !iou.deleted_at) out.push(m('ious', bump(iou, { deleted_at: now }, now)));
        }
        for (const s of (await r.where('settlements', 'transaction_id', x.id)).filter((s) => !s.deleted_at)) out.push(m('settlements', bump(s, { deleted_at: now }, now)));
        for (const o of (await r.where('occurrence_states', 'transaction_id', x.id)).filter((o) => !o.deleted_at)) out.push(m('occurrence_states', bump(o, { deleted_at: now }, now)));
      }
      return out;
    }

    case 'txn.restore': {
      const t = await r.get('transactions', op.payload.id);
      if (!t) throw new Rejection('Nothing to restore.');
      if (!t.deleted_at) return [];
      const stamp = t.deleted_at;
      const group = t.transfer_group_id ? (await r.where('transactions', 'transfer_group_id', t.transfer_group_id)).filter((x) => x.deleted_at === stamp) : [t];
      const out: Mutation[] = [];
      for (const x of group) {
        out.push(m('transactions', bump(x, { deleted_at: null }, now)));
        for (const l of (await r.where('transaction_lines', 'transaction_id', x.id)).filter((l) => l.deleted_at === stamp)) {
          out.push(m('transaction_lines', bump(l, { deleted_at: null }, now)));
          const iou = await r.get('ious', iouIdForLine(l.id));
          if (iou && iou.deleted_at === stamp) out.push(m('ious', bump(iou, { deleted_at: null }, now)));
        }
        for (const s of (await r.where('settlements', 'transaction_id', x.id)).filter((s) => s.deleted_at === stamp)) out.push(m('settlements', bump(s, { deleted_at: null }, now)));
        for (const o of (await r.where('occurrence_states', 'transaction_id', x.id)).filter((o) => o.deleted_at === stamp)) out.push(m('occurrence_states', bump(o, { deleted_at: null }, now)));
      }
      return out;
    }

    case 'iou.record': {
      const p = op.payload;
      if (await r.get('ious', p.iou.id)) throw new Rejection('This was already recorded.');
      const out = await people(r, [p.iou.person_id], p.new_people, now);
      const c = await liveCategory(r, p.iou.category_id);
      if (c.kind !== 'expense') throw new Rejection('Choose a spending category for your share.');
      out.push(
        m('ious', {
          ...p.iou,
          direction: 'i_owe',
          origin_line_id: null,
          written_off_on: null,
          write_off_category_id: null,
          ...fresh(now),
        } satisfies IouRow),
      );
      return out;
    }

    case 'settle.record': {
      const p = op.payload;
      if (await r.get('transactions', p.txn_id)) throw new Rejection('This was already recorded.');
      await liveAccount(r, p.account_id);
      const person = await need(r.get('people', p.person_id), 'That person no longer exists.');
      const perIou = new Map<string, number>();
      for (const a of p.allocations) perIou.set(a.iou_id, (perIou.get(a.iou_id) ?? 0) + a.amount_cents);
      for (const [iouId, amount] of perIou) {
        const iou = await need(r.get('ious', iouId), 'That debt no longer exists.');
        if (iou.person_id !== p.person_id || iou.direction !== p.direction) throw new Rejection('That debt belongs to someone else.');
        const settled = (await r.where('settlements', 'iou_id', iouId)).filter((s) => !s.deleted_at);
        if (amount > iouOutstanding(iou, settled)) throw new Rejection(`That’s more than ${person.name} has outstanding.`);
      }
      const total = p.allocations.reduce((s, a) => s + a.amount_cents, 0);
      const txn: TransactionRow = {
        id: p.txn_id,
        account_id: p.account_id,
        date: p.date,
        kind: p.direction === 'owed_to_me' ? 'reimbursement_received' : 'settlement_paid',
        amount_cents: p.direction === 'owed_to_me' ? total : -total,
        merchant_id: null,
        description: p.direction === 'owed_to_me' ? `Repaid by ${person.name}` : `Paid back ${person.name}`,
        transfer_group_id: null,
        refund_of_id: null,
        source: 'manual',
        op_id: op.op_id,
        ...fresh(now),
      };
      engineCheck(txn, []);
      return [
        m('transactions', txn),
        ...p.allocations.map((a) => m('settlements', { id: a.id, iou_id: a.iou_id, transaction_id: txn.id, amount_cents: a.amount_cents, date: p.date, ...fresh(now) })),
      ];
    }

    case 'iou.write_off': {
      const p = op.payload;
      const iou = await need(r.get('ious', p.iou_id), 'That debt no longer exists.');
      if (iou.direction !== 'owed_to_me') throw new Rejection('Only money owed to you can be written off.');
      if (iou.written_off_on) throw new Rejection('Already written off.');
      const settled = (await r.where('settlements', 'iou_id', iou.id)).filter((s) => !s.deleted_at);
      if (iouOutstanding(iou, settled) === 0) throw new Rejection('Nothing is outstanding.');
      const c = await liveCategory(r, p.category_id);
      if (c.kind !== 'expense') throw new Rejection('Choose a spending category.');
      return [m('ious', bump(iou, { written_off_on: p.date, write_off_category_id: p.category_id }, now))];
    }

    case 'occurrence.set': {
      const p = op.payload;
      const s = await need(r.get('schedules', p.schedule_id), 'That bill no longer exists.');
      if (!isOccurrence(s, p.due_date)) throw new Rejection('That date is not one of this bill’s due dates.');
      const sid = occurrenceStateId(s.id, p.due_date);
      const st = await r.get('occurrence_states', sid);
      const live = st && !st.deleted_at ? st : null;
      if (live?.status === 'paid' && p.action !== 'set_amount') throw new Rejection('It’s already marked paid. Delete the payment to change this.');
      const base: OccurrenceStateRow = st
        ? bump(st, { deleted_at: null }, now)
        : { id: sid, schedule_id: s.id, due_date: p.due_date, status: 'pending', expected_amount_cents: null, transaction_id: null, ...fresh(now) };
      if (!live) base.status = 'pending';
      switch (p.action) {
        case 'skip':
          return [m('occurrence_states', { ...base, status: 'skipped' })];
        case 'unskip':
          if (!live || live.status !== 'skipped') return [];
          return [m('occurrence_states', base.expected_amount_cents ? { ...base, status: 'pending' } : { ...base, status: 'pending', deleted_at: now })];
        case 'set_amount':
          return [m('occurrence_states', { ...base, expected_amount_cents: p.expected_amount_cents ?? null })];
      }
    }

    case 'transfer.record': {
      const p = op.payload;
      if ((await r.get('transactions', p.out_id)) || (await r.get('transactions', p.in_id))) throw new Rejection('This was already recorded.');
      const from = await liveAccount(r, p.from_account_id);
      const to = await liveAccount(r, p.to_account_id);
      const leg = (id: string, account_id: string, amount: number, description: string): TransactionRow => ({
        id,
        account_id,
        date: p.date,
        kind: 'transfer',
        amount_cents: amount,
        merchant_id: null,
        description: p.description ?? description,
        transfer_group_id: p.group_id,
        refund_of_id: null,
        source: 'manual',
        op_id: op.op_id,
        ...fresh(now),
      });
      return [
        m('transactions', leg(p.out_id, from.id, -p.amount_cents, `To ${to.name}`)),
        m('transactions', leg(p.in_id, to.id, p.amount_cents, `From ${from.name}`)),
      ];
    }

    case 'balance.check': {
      const p = op.payload;
      if (await r.get('balance_checks', p.id)) throw new Rejection('This was already recorded.');
      await liveAccount(r, p.account_id);
      const diff = p.stated_balance_cents - p.computed_balance_cents;
      const out: Mutation[] = [];
      if (p.adjustment_txn_id) {
        if (diff === 0) throw new Rejection('There is no difference to record.');
        out.push(
          m('transactions', {
            id: p.adjustment_txn_id,
            account_id: p.account_id,
            date: p.date,
            kind: 'adjustment',
            amount_cents: diff,
            merchant_id: null,
            description: 'Balance check adjustment',
            transfer_group_id: null,
            refund_of_id: null,
            source: 'reconciliation',
            op_id: op.op_id,
            ...fresh(now),
          }),
        );
      }
      out.push(
        m('balance_checks', {
          id: p.id,
          account_id: p.account_id,
          date: p.date,
          stated_balance_cents: p.stated_balance_cents,
          computed_balance_cents: p.computed_balance_cents,
          adjustment_transaction_id: p.adjustment_txn_id,
          ...fresh(now),
        }),
      );
      return out;
    }

    case 'person.upsert': {
      const p = op.payload;
      const ex = await r.get('people', p.id);
      const archived_at = p.archived === undefined ? (ex?.archived_at ?? null) : p.archived ? now : null;
      return [m('people', ex ? bump(ex, { name: p.name, note: p.note, archived_at, deleted_at: null }, now) : { id: p.id, name: p.name, note: p.note, archived_at, ...fresh(now) })];
    }

    case 'category.upsert': {
      const p = op.payload;
      const ex = await r.get('categories', p.id);
      if (ex?.is_system && ex.kind !== p.kind) throw new Rejection('A built-in category can’t change between spending and income.');
      if (!ex) {
        const all = await r.where('categories', 'kind', p.kind);
        if (all.some((c) => !c.deleted_at && c.name.toLowerCase() === p.name.toLowerCase())) throw new Rejection('A category with that name already exists.');
      }
      return [
        m(
          'categories',
          ex
            ? bump(ex, { name: p.name, grp: p.grp, icon: p.icon, color: p.color }, now)
            : { ...p, sort_order: 1000, is_system: 0, archived_at: null, ...fresh(now) },
        ),
      ];
    }

    case 'category.archive': {
      const c = await need(r.get('categories', op.payload.id), 'That category no longer exists.');
      return [m('categories', bump(c, { archived_at: op.payload.archived ? now : null }, now))];
    }

    case 'schedule.upsert': {
      const p = op.payload;
      if (p.category_id) await liveCategory(r, p.category_id);
      if (p.account_id) await liveAccount(r, p.account_id);
      if (p.end_date && p.end_date < p.anchor_date) throw new Rejection('The end date is before the first date.');
      const ex = await r.get('schedules', p.id);
      const fields = {
        name: p.name,
        kind: p.kind,
        amount_cents: p.amount_cents,
        amount_is_estimate: (p.amount_is_estimate ? 1 : 0) as 0 | 1,
        category_id: p.category_id,
        account_id: p.account_id,
        frequency: p.frequency,
        anchor_date: p.anchor_date,
        month_day_rule: (p.anchor_date.endsWith('-31') ? 'last_day' : 'same_day') as 'same_day' | 'last_day',
        end_date: p.end_date,
      };
      if (ex && ex.kind !== p.kind) throw new Rejection('A bill can’t become income (or the reverse). Create a new one.');
      return [m('schedules', ex ? bump(ex, { ...fields, active: 1, deleted_at: null }, now) : { id: p.id, ...fields, interval_count: 1, active: 1, ...fresh(now) })];
    }

    case 'schedule.archive': {
      const s = await need(r.get('schedules', op.payload.id), 'That bill no longer exists.');
      return [m('schedules', bump(s, { active: 0 }, now))];
    }

    case 'account.create': {
      const p = op.payload;
      if (await r.get('accounts', p.id)) throw new Rejection('This account already exists.');
      const accounts = await r.where('accounts', 'currency', 'NZD');
      return [
        m('accounts', { id: p.id, name: p.name, type: p.type, currency: 'NZD', is_spendable: p.is_spendable ? 1 : 0, sort_order: accounts.length, archived_at: null, ...fresh(now) }),
        m('transactions', {
          id: p.opening_txn_id,
          account_id: p.id,
          date: p.opening_date,
          kind: 'opening_balance',
          amount_cents: p.opening_balance_cents,
          merchant_id: null,
          description: 'Opening balance',
          transfer_group_id: null,
          refund_of_id: null,
          source: 'manual',
          op_id: op.op_id,
          ...fresh(now),
        }),
      ];
    }

    case 'budget.set': {
      const p = op.payload;
      if (p.category_id) {
        const c = await liveCategory(r, p.category_id);
        if (c.kind !== 'expense') throw new Rejection('Budgets are for spending categories.');
      }
      const id = `b-${p.category_id ?? 'all'}-${p.effective_from}`.slice(0, 64);
      const ex = await r.get('budgets', id);
      const fields = { category_id: p.category_id, period_type: p.period_type, amount_cents: p.amount_cents, effective_from: p.effective_from };
      return [m('budgets', ex ? bump(ex, { ...fields, deleted_at: null }, now) : { id, ...fields, ...fresh(now) })];
    }

    case 'planned.upsert': {
      const p = op.payload;
      if (p.category_id) await liveCategory(r, p.category_id);
      const ex = await r.get('planned_expenses', p.id);
      const fields = { name: p.name, amount_cents: p.amount_cents, date: p.date, category_id: p.category_id, status: p.status };
      return [m('planned_expenses', ex ? bump(ex, fields, now) : { id: p.id, ...fields, ...fresh(now) })];
    }

    case 'product.upsert': {
      const p = op.payload;
      if (p.expense_category_id) await liveCategory(r, p.expense_category_id);
      if (p.barcode) {
        const clash = (await r.where('products', 'barcode', p.barcode)).find((x) => !x.deleted_at && x.id !== p.id);
        if (clash) throw new Rejection(`That barcode already belongs to “${clash.name}”.`);
      }
      const ex = await r.get('products', p.id);
      const fields = {
        name: p.name,
        brand: p.brand,
        barcode: p.barcode,
        product_category: p.product_category,
        expense_category_id: p.expense_category_id,
        unit: p.unit,
        pack_qty: p.pack_qty,
        pack_unit: p.pack_unit,
        external_source: p.external_source,
      };
      return [
        m(
          'products',
          ex ? bump(ex, { ...fields, deleted_at: null }, now) : { id: p.id, ...fields, low_stock_threshold: null, default_location_id: null, ingredient_id: null, ...fresh(now) },
        ),
      ];
    }

    case 'list.upsert': {
      const p = op.payload;
      if (p.store_id) await need(r.get('stores', p.store_id), 'That store no longer exists.');
      const ex = await r.get('shopping_lists', p.id);
      const completed_at = p.status === 'completed' ? (ex?.completed_at ?? now) : null;
      const fields = { name: p.name, store_id: p.store_id, budget_cents: p.budget_cents, status: p.status, completed_at };
      return [m('shopping_lists', ex ? bump(ex, fields, now) : { id: p.id, ...fields, ...fresh(now) })];
    }

    case 'list_item.upsert': {
      const p = op.payload;
      const list = await need(r.get('shopping_lists', p.list_id), 'That list no longer exists.');
      if (list.status !== 'active') throw new Rejection('That list is closed.');
      if (p.product_id) await need(r.get('products', p.product_id), 'That product no longer exists.');
      const ex = await r.get('list_items', p.id);
      if (ex?.status === 'bought') throw new Rejection('That item was already bought.');
      const siblings = ex ? [] : await r.where('list_items', 'list_id', p.list_id);
      const fields = {
        list_id: p.list_id,
        product_id: p.product_id,
        name: p.name,
        quantity: p.quantity,
        unit: p.unit,
        priority: p.priority,
        status: p.status,
        expected_price_cents: p.expected_price_cents,
        actual_price_cents: p.actual_price_cents,
        source: p.source,
      };
      return [m('list_items', ex ? bump(ex, { ...fields, deleted_at: null }, now) : { id: p.id, ...fields, purchase_item_id: null, sort_order: siblings.length, ...fresh(now) })];
    }

    case 'list_item.delete': {
      const it = await need(r.get('list_items', op.payload.id), 'That item no longer exists.');
      if (it.status === 'bought') throw new Rejection('Bought items stay in the shop’s history.');
      return [m('list_items', bump(it, { deleted_at: now }, now))];
    }

    case 'checkout': {
      const p = op.payload;
      if ((await r.get('purchases', p.purchase_id)) || (await r.get('transactions', p.txn_id))) throw new Rejection('This shop was already recorded.');
      await liveAccount(r, p.account_id);
      if (p.store_id) await need(r.get('stores', p.store_id), 'That store no longer exists.');
      if (p.list_id) await need(r.get('shopping_lists', p.list_id), 'That list no longer exists.');
      const out: Mutation[] = [];

      // Attribution: one expense, lines grouped by category (items + any adjustment).
      const byCat = new Map<string, number>();
      for (const it of p.items) {
        const c = await liveCategory(r, it.category_id);
        if (c.kind !== 'expense') throw new Rejection(`“${c.name}” is not a spending category.`);
        byCat.set(it.category_id, (byCat.get(it.category_id) ?? 0) + it.line_total_cents);
        if (it.product_id) await need(r.get('products', it.product_id), 'A product in this shop no longer exists.');
      }
      if (p.adjustment_cents !== 0) {
        const cat = p.adjustment_category_id ?? [...byCat.entries()].sort((a, b) => b[1] - a[1])[0]![0];
        byCat.set(cat, (byCat.get(cat) ?? 0) + p.adjustment_cents);
      }
      const lines: LineIn[] = [...byCat.entries()]
        .filter(([, cents]) => cents !== 0)
        .map(([category_id, amount_cents], i) => {
          if (amount_cents < 0) throw new Rejection('A discount is larger than the items it applies to.');
          return { id: `${p.txn_id}-l${i}`.slice(0, 64), category_id, person_id: null, amount_cents };
        });

      const merchant = await merchantMutation(r, p.merchant, lines, p.account_id, p.date, now);
      if (merchant.mutation) out.push(merchant.mutation);
      const txn: TransactionRow = {
        id: p.txn_id,
        account_id: p.account_id,
        date: p.date,
        kind: 'expense',
        amount_cents: -p.total_cents,
        merchant_id: merchant.id,
        description: p.merchant ? null : 'Shopping',
        transfer_group_id: null,
        refund_of_id: null,
        source: 'checkout',
        op_id: op.op_id,
        ...fresh(now),
      };
      const lineRowsOut = lineRows(txn, lines, null, now).lines;
      engineCheck(txn, lineRowsOut);
      out.push(m('transactions', txn), ...lineRowsOut.map((x) => m('transaction_lines', x)));
      out.push(m('purchases', { id: p.purchase_id, transaction_id: txn.id, list_id: p.list_id, store_id: p.store_id, date: p.date, total_cents: p.total_cents, ...fresh(now) }));

      for (const it of p.items) {
        out.push(
          m('purchase_items', {
            id: it.id,
            purchase_id: p.purchase_id,
            product_id: it.product_id,
            name: it.name,
            quantity: it.quantity,
            unit: it.unit,
            line_total_cents: it.line_total_cents,
            category_id: it.category_id,
            ...fresh(now),
          }),
        );
        if (it.product_id && it.price_observation_id && it.line_total_cents > 0) {
          out.push(
            m('price_observations', {
              id: it.price_observation_id,
              product_id: it.product_id,
              store_id: p.store_id,
              price_cents: it.line_total_cents,
              quantity: it.quantity,
              unit: it.unit,
              observed_on: p.date,
              source: 'checkout',
              ...fresh(now),
            }),
          );
        }
        if (it.stock) {
          if (!it.product_id) throw new Rejection(`“${it.name}” needs to be a product to go in the pantry.`);
          if (it.stock.location_id) await need(r.get('locations', it.stock.location_id), 'That storage place no longer exists.');
          out.push(
            m('inventory_lots', {
              id: it.stock.lot_id,
              product_id: it.product_id,
              location_id: it.stock.location_id,
              quantity: it.quantity,
              initial_quantity: it.quantity,
              unit: it.unit,
              purchase_item_id: it.id,
              purchased_on: p.date,
              expires_on: it.stock.expires_on,
              cost_cents: it.line_total_cents,
              status: 'active',
              ...fresh(now),
            }),
            m('inventory_movements', { id: it.stock.movement_id, lot_id: it.stock.lot_id, product_id: it.product_id, delta: it.quantity, reason: 'purchase', occurred_on: p.date, ...fresh(now) }),
          );
        }
        if (it.list_item_id) {
          const li = await need(r.get('list_items', it.list_item_id), 'A list item no longer exists.');
          if (li.status === 'bought') throw new Rejection(`“${li.name}” was already bought.`);
          out.push(m('list_items', bump(li, { status: 'bought', actual_price_cents: it.line_total_cents, purchase_item_id: it.id }, now)));
        }
      }
      return out;
    }

    case 'inventory.add': {
      const p = op.payload;
      if (await r.get('inventory_lots', p.lot_id)) throw new Rejection('This was already added.');
      await need(r.get('products', p.product_id), 'That product no longer exists.');
      if (p.location_id) await need(r.get('locations', p.location_id), 'That storage place no longer exists.');
      return [
        m('inventory_lots', {
          id: p.lot_id,
          product_id: p.product_id,
          location_id: p.location_id,
          quantity: p.quantity,
          initial_quantity: p.quantity,
          unit: p.unit,
          purchase_item_id: null,
          purchased_on: p.purchased_on,
          expires_on: p.expires_on,
          cost_cents: p.cost_cents,
          status: 'active',
          ...fresh(now),
        }),
        m('inventory_movements', { id: p.movement_id, lot_id: p.lot_id, product_id: p.product_id, delta: p.quantity, reason: 'purchase', occurred_on: p.purchased_on, ...fresh(now) }),
      ];
    }

    case 'inventory.consume': {
      const p = op.payload;
      const out: Mutation[] = [];
      const seen = new Set<string>();
      for (const a of p.allocations) {
        if (seen.has(a.lot_id)) throw new Rejection('Each lot can appear once.');
        seen.add(a.lot_id);
        if (await r.get('inventory_movements', a.movement_id)) throw new Rejection('This was already recorded.');
        const lot = await need(r.get('inventory_lots', a.lot_id), 'That item is no longer in the pantry.');
        if (lot.product_id !== p.product_id) throw new Rejection('That lot belongs to another product.');
        if (lot.status !== 'active' || a.quantity > lot.quantity + 0.0005) throw new Rejection('There isn’t that much left.');
        const left = Math.max(0, Math.round((lot.quantity - a.quantity) * 1000) / 1000);
        const status = left > 0 ? 'active' : p.reason === 'discard' || p.reason === 'expire' ? 'discarded' : 'depleted';
        out.push(
          m('inventory_lots', bump(lot, { quantity: left, status }, now)),
          m('inventory_movements', { id: a.movement_id, lot_id: lot.id, product_id: lot.product_id, delta: -a.quantity, reason: p.reason, occurred_on: p.date, ...fresh(now) }),
        );
      }
      return out;
    }

    case 'inventory.adjust': {
      const p = op.payload;
      const lot = await need(r.get('inventory_lots', p.lot_id), 'That item is no longer in the pantry.');
      if (p.location_id) await need(r.get('locations', p.location_id), 'That storage place no longer exists.');
      const delta = Math.round((p.quantity - lot.quantity) * 1000) / 1000;
      const out: Mutation[] = [
        m('inventory_lots', bump(lot, { quantity: p.quantity, ...(p.unit ? { unit: p.unit } : {}), expires_on: p.expires_on, location_id: p.location_id, status: p.quantity > 0 ? 'active' : 'depleted' }, now)),
      ];
      if (delta !== 0) out.push(m('inventory_movements', { id: p.movement_id, lot_id: lot.id, product_id: lot.product_id, delta, reason: 'adjust', occurred_on: p.date, ...fresh(now) }));
      return out;
    }

    case 'product.stock': {
      const p = op.payload;
      const prod = await need(r.get('products', p.id), 'That product no longer exists.');
      if (p.default_location_id) await need(r.get('locations', p.default_location_id), 'That storage place no longer exists.');
      return [m('products', bump(prod, { low_stock_threshold: p.low_stock_threshold, default_location_id: p.default_location_id }, now))];
    }

    case 'document.create': {
      const p = op.payload;
      if (await r.get('documents', p.id)) throw new Rejection('This document was already added.');
      const same = (await r.where('documents', 'sha256', p.sha256)).find((d) => !d.deleted_at);
      if (same) throw new Rejection('This exact image is already filed.');
      return [
        m('documents', {
          ...p,
          status: 'uploaded',
          merchant_text: null,
          doc_date: null,
          total_cents: null,
          gst_cents: null,
          extraction_json: null,
          file_uploaded: 0,
          ...fresh(now),
        }),
      ];
    }

    case 'document.review': {
      const p = op.payload;
      const d = await need(r.get('documents', p.id), 'That document no longer exists.');
      const { id: _id, ...fields } = p;
      return [m('documents', bump(d, { ...fields, status: d.status === 'linked' ? 'linked' : 'reviewed' }, now))];
    }

    case 'document.link': {
      const p = op.payload;
      const d = await need(r.get('documents', p.id), 'That document no longer exists.');
      if (p.target_type === 'transaction') {
        const t = await need(r.get('transactions', p.target_id), 'That transaction no longer exists.');
        if (!['expense', 'income', 'refund', 'settlement_paid'].includes(t.kind)) throw new Rejection('Documents attach to expenses, income or refunds.');
      } else if (p.target_type === 'purchase') {
        await need(r.get('purchases', p.target_id), 'That shop no longer exists.');
      } else {
        // Occurrence targets are "<schedule id>:<due date>" (the computed occurrence key).
        const cut = p.target_id.lastIndexOf(':');
        const s = await need(r.get('schedules', p.target_id.slice(0, cut)), 'That bill no longer exists.');
        if (cut < 1 || !isOccurrence(s, p.target_id.slice(cut + 1))) throw new Rejection('That date is not one of this bill’s due dates.');
      }
      const lid = `dl-${p.id}-${p.target_id}`.slice(0, 64);
      const ex = await r.get('document_links', lid);
      if (ex && !ex.deleted_at) return [];
      return [
        m('document_links', ex ? bump(ex, { deleted_at: null }, now) : { id: lid, document_id: d.id, target_type: p.target_type, target_id: p.target_id, ...fresh(now) }),
        m('documents', bump(d, { status: 'linked' }, now)),
      ];
    }

    case 'document.archive': {
      const d = await need(r.get('documents', op.payload.id), 'That document no longer exists.');
      return [m('documents', bump(d, { status: 'archived' }, now))];
    }

    case 'alias.set': {
      const p = op.payload;
      await need(r.get('products', p.product_id), 'That product no longer exists.');
      const text = p.alias_text.toUpperCase().replace(/\s+/g, ' ').trim();
      const id = `a-${text.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`.slice(0, 64);
      const ex = await r.get('product_aliases', id);
      return [m('product_aliases', ex ? bump(ex, { product_id: p.product_id, alias_text: text, deleted_at: null }, now) : { id, alias_text: text, product_id: p.product_id, ...fresh(now) })];
    }

    case 'product.ingredient': {
      const p = op.payload;
      const prod = await need(r.get('products', p.id), 'That product no longer exists.');
      if (p.ingredient_id && !INGREDIENT_BY_ID.has(p.ingredient_id)) throw new Rejection('Unknown ingredient.');
      return [m('products', bump(prod, { ingredient_id: p.ingredient_id }, now))];
    }

    case 'recipe.upsert': {
      const p = op.payload;
      for (const l of p.ingredients) if (!INGREDIENT_BY_ID.has(l.ingredient_id)) throw new Rejection(`Unknown ingredient “${l.ingredient_id}”.`);
      const ex = await r.get('user_recipes', p.id);
      const fields = {
        title: p.title,
        summary: p.summary,
        servings: p.servings,
        minutes: p.minutes,
        difficulty: p.difficulty,
        ingredients_json: JSON.stringify(p.ingredients),
        steps_json: JSON.stringify(p.steps),
      };
      return [m('user_recipes', ex ? bump(ex, { ...fields, deleted_at: p.deleted ? now : null }, now) : { id: p.id, ...fields, ...fresh(now), deleted_at: p.deleted ? now : null })];
    }

    case 'recipe.favourite': {
      const p = op.payload;
      const ex = await r.get('recipe_favourites', p.recipe_id);
      if (ex) return [m('recipe_favourites', bump(ex, { deleted_at: p.favourite ? null : now }, now))];
      return p.favourite ? [m('recipe_favourites', { id: p.recipe_id, ...fresh(now) })] : [];
    }

    case 'account.update': {
      const p = op.payload;
      const a = await need(r.get('accounts', p.id), 'That account no longer exists.');
      const changes: Partial<AccountRow> = {};
      if (p.name !== undefined) changes.name = p.name;
      if (p.is_spendable !== undefined) changes.is_spendable = p.is_spendable ? 1 : 0;
      if (p.archived !== undefined) changes.archived_at = p.archived ? now : null;
      return [m('accounts', bump(a, changes, now))];
    }
  }
}
