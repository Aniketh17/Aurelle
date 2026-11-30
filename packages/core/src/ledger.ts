/**
 * The financial engine (01_PRODUCT_REQUIREMENTS §3). Pure functions over plain records:
 * no I/O, no clocks, no floats. Every figure the UI shows comes from here.
 *
 *  - A transaction is a CASH MOVEMENT on one account (signed cents).
 *  - Lines ATTRIBUTE an expense/refund/income: to my categories, or to a person (they owe me).
 *  - IOUs record debts; an `i_owe` IOU is my expense recognition with no cash movement.
 *  - Settlements link repayments (or nothing, for netting) to IOUs.
 */
import type { CalendarDate } from './dates.ts';
import type { Cents } from './money.ts';

export type TxnKind =
  | 'opening_balance'
  | 'income'
  | 'expense'
  | 'refund'
  | 'reimbursement_received'
  | 'settlement_paid'
  | 'transfer'
  | 'adjustment';

export interface LTxn {
  id: string;
  account_id: string;
  date: CalendarDate;
  kind: TxnKind;
  amount_cents: Cents;
  refund_of_id?: string | null;
  deleted_at?: string | null;
}

export interface LLine {
  id: string;
  transaction_id: string;
  category_id: string | null;
  person_id: string | null;
  amount_cents: Cents;
  deleted_at?: string | null;
}

export interface LIou {
  id: string;
  person_id: string;
  direction: 'owed_to_me' | 'i_owe';
  amount_cents: Cents;
  date: CalendarDate;
  /** For i_owe: the category of my share (expense recognition). */
  category_id: string | null;
  origin_line_id?: string | null;
  written_off_on?: CalendarDate | null;
  write_off_category_id?: string | null;
  deleted_at?: string | null;
}

export interface LSettlement {
  id: string;
  iou_id: string;
  transaction_id: string | null;
  amount_cents: Cents;
  date: CalendarDate;
  deleted_at?: string | null;
}

export const live = <T extends { deleted_at?: string | null }>(xs: readonly T[]): T[] => xs.filter((x) => !x.deleted_at);

const inRange = (d: CalendarDate, from: CalendarDate, to: CalendarDate) => d >= from && d <= to;

/* ------------------------------------------------------------------ */
/* Invariants                                                          */
/* ------------------------------------------------------------------ */

/** Sign each kind must carry. `any` kinds may be ± but never zero. */
export const KIND_SIGN: Record<TxnKind, '+' | '-' | 'any'> = {
  opening_balance: 'any',
  income: '+',
  expense: '-',
  refund: '+',
  reimbursement_received: '+',
  settlement_paid: '-',
  transfer: 'any',
  adjustment: 'any',
};

/** Returns a human-readable problem, or null if the transaction and its lines are consistent. */
export function checkTransaction(t: LTxn, lines: readonly LLine[]): string | null {
  const sign = KIND_SIGN[t.kind];
  if (!Number.isSafeInteger(t.amount_cents)) return 'Amount must be whole cents.';
  if (sign === '+' && t.amount_cents <= 0) return `${t.kind} must be a positive amount.`;
  if (sign === '-' && t.amount_cents >= 0) return `${t.kind} must be a negative amount.`;
  if ((t.kind === 'transfer' || t.kind === 'adjustment') && t.amount_cents === 0) return 'Amount cannot be zero.';

  const own = lines.filter((l) => l.transaction_id === t.id && !l.deleted_at);
  for (const l of own) {
    if (!Number.isSafeInteger(l.amount_cents) || l.amount_cents <= 0) return 'Each line must be a positive amount.';
    if ((l.category_id === null) === (l.person_id === null)) return 'Each line is either yours (a category) or a person’s share.';
  }
  const total = own.reduce((s, l) => s + l.amount_cents, 0);
  switch (t.kind) {
    case 'expense':
      if (own.length === 0) return 'An expense needs at least one line.';
      // Paying entirely for others is allowed (my share is then zero).
      if (total !== -t.amount_cents) return 'Shares must add up to the amount paid.';
      return null;
    case 'refund':
    case 'income':
      if (own.length === 0) return `A ${t.kind} needs a category.`;
      if (own.some((l) => l.person_id)) return `A ${t.kind} cannot be split with people.`;
      if (total !== t.amount_cents) return 'Lines must add up to the amount.';
      return null;
    default:
      if (own.length) return `A ${t.kind} has no category lines.`;
      return null;
  }
}

/* ------------------------------------------------------------------ */
/* Balances                                                            */
/* ------------------------------------------------------------------ */

/** Σ actual transactions on the given accounts up to and including `asOf` (§3.1). */
export function balance(txns: readonly LTxn[], accountIds: ReadonlySet<string> | null, asOf: CalendarDate): Cents {
  let sum = 0;
  for (const t of txns) {
    if (t.deleted_at || t.date > asOf) continue;
    if (accountIds && !accountIds.has(t.account_id)) continue;
    sum += t.amount_cents;
  }
  return sum;
}

/* ------------------------------------------------------------------ */
/* IOUs                                                                */
/* ------------------------------------------------------------------ */

export function iouOutstanding(iou: LIou, settlements: readonly LSettlement[]): Cents {
  if (iou.deleted_at || iou.written_off_on) return 0;
  const paid = settlements.filter((s) => s.iou_id === iou.id && !s.deleted_at).reduce((a, s) => a + s.amount_cents, 0);
  return Math.max(0, iou.amount_cents - paid);
}

/** Outstanding before any write-off (what a write-off converts into my expense). */
function iouUnpaid(iou: LIou, settlements: readonly LSettlement[]): Cents {
  const paid = settlements.filter((s) => s.iou_id === iou.id && !s.deleted_at).reduce((a, s) => a + s.amount_cents, 0);
  return Math.max(0, iou.amount_cents - paid);
}

export interface PersonBalance {
  person_id: string;
  owedToMe: Cents;
  iOwe: Cents;
  /** positive: they owe me; negative: I owe them */
  net: Cents;
}

export function peopleBalances(ious: readonly LIou[], settlements: readonly LSettlement[]): Map<string, PersonBalance> {
  const out = new Map<string, PersonBalance>();
  for (const iou of live(ious)) {
    const o = iouOutstanding(iou, settlements);
    const p = out.get(iou.person_id) ?? { person_id: iou.person_id, owedToMe: 0, iOwe: 0, net: 0 };
    if (iou.direction === 'owed_to_me') p.owedToMe += o;
    else p.iOwe += o;
    p.net = p.owedToMe - p.iOwe;
    out.set(iou.person_id, p);
  }
  return out;
}

/**
 * Allocate a repayment across a person's outstanding IOUs in one direction, oldest first.
 * Returns null if the payment exceeds what is outstanding (over-payment is refused in v1).
 */
export function allocateSettlement(
  ious: readonly LIou[],
  settlements: readonly LSettlement[],
  person_id: string,
  direction: LIou['direction'],
  amount: Cents,
): { iou_id: string; amount_cents: Cents }[] | null {
  if (amount <= 0) return null;
  const open = live(ious)
    .filter((i) => i.person_id === person_id && i.direction === direction)
    .map((i) => ({ iou: i, left: iouOutstanding(i, settlements) }))
    .filter((x) => x.left > 0)
    .sort((a, b) => a.iou.date.localeCompare(b.iou.date) || a.iou.id.localeCompare(b.iou.id));
  const total = open.reduce((s, x) => s + x.left, 0);
  if (amount > total) return null;
  const out: { iou_id: string; amount_cents: Cents }[] = [];
  let rest = amount;
  for (const x of open) {
    if (rest === 0) break;
    const take = Math.min(rest, x.left);
    out.push({ iou_id: x.iou.id, amount_cents: take });
    rest -= take;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Spending & income (§3.5)                                            */
/* ------------------------------------------------------------------ */

export interface Ledger {
  txns: readonly LTxn[];
  lines: readonly LLine[];
  ious: readonly LIou[];
  settlements: readonly LSettlement[];
}

/**
 * My spending by category in [from, to]:
 *   + my lines of expenses   + i_owe IOUs (someone paid for me)
 *   + written-off amounts    − refund lines
 * Transfers, settlements, reimbursements, opening balances and adjustments never count.
 */
export function spendingByCategory(l: Ledger, from: CalendarDate, to: CalendarDate): Map<string, Cents> {
  const out = new Map<string, Cents>();
  const add = (cat: string | null | undefined, c: Cents) => {
    const k = cat ?? 'other';
    out.set(k, (out.get(k) ?? 0) + c);
  };
  const byId = new Map(live(l.txns).map((t) => [t.id, t]));
  for (const line of live(l.lines)) {
    const t = byId.get(line.transaction_id);
    if (!t || !inRange(t.date, from, to) || line.category_id === null) continue;
    if (t.kind === 'expense') add(line.category_id, line.amount_cents);
    else if (t.kind === 'refund') add(line.category_id, -line.amount_cents);
  }
  for (const iou of live(l.ious)) {
    if (iou.direction === 'i_owe' && inRange(iou.date, from, to)) add(iou.category_id, iou.amount_cents);
    if (iou.direction === 'owed_to_me' && iou.written_off_on && inRange(iou.written_off_on, from, to)) {
      add(iou.write_off_category_id, iouUnpaid(iou, l.settlements));
    }
  }
  return out;
}

export function totalSpending(l: Ledger, from: CalendarDate, to: CalendarDate): Cents {
  let s = 0;
  for (const v of spendingByCategory(l, from, to).values()) s += v;
  return s;
}

export function incomeByCategory(l: Ledger, from: CalendarDate, to: CalendarDate): Map<string, Cents> {
  const out = new Map<string, Cents>();
  const byId = new Map(live(l.txns).map((t) => [t.id, t]));
  for (const line of live(l.lines)) {
    const t = byId.get(line.transaction_id);
    if (!t || t.kind !== 'income' || !inRange(t.date, from, to)) continue;
    const k = line.category_id ?? 'other-income';
    out.set(k, (out.get(k) ?? 0) + line.amount_cents);
  }
  return out;
}

export function totalIncome(l: Ledger, from: CalendarDate, to: CalendarDate): Cents {
  return live(l.txns)
    .filter((t) => t.kind === 'income' && inRange(t.date, from, to))
    .reduce((s, t) => s + t.amount_cents, 0);
}

/** Reconciliation adjustments in range — reported separately, never as spending or income. */
export function adjustmentsTotal(l: Ledger, from: CalendarDate, to: CalendarDate): Cents {
  return live(l.txns)
    .filter((t) => t.kind === 'adjustment' && inRange(t.date, from, to))
    .reduce((s, t) => s + t.amount_cents, 0);
}

/** "Your share" of one expense — what it adds to spending. */
export function myShare(t: LTxn, lines: readonly LLine[]): Cents {
  return live(lines)
    .filter((l) => l.transaction_id === t.id && l.category_id !== null)
    .reduce((s, l) => s + l.amount_cents, 0);
}
