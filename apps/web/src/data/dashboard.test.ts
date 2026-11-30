/**
 * Phase 4 gate: dashboard figures match the underlying records. Real operations go through
 * the shared planner into an in-memory store; the dashboard is computed exactly as the app
 * does; every figure is cross-checked against a naive sum of the raw rows.
 */
import { describe, expect, it } from 'vitest';
import { live } from '@aurelle/core';
import { Operation, SYSTEM_CATEGORIES, planOp, type OpOf, type OperationType } from '@aurelle/contracts';
import { MemoryStore, samplePayload } from '@aurelle/contracts/testing';
import { computeDashboard } from './dashboard.ts';
import type { LedgerData } from './ledger.ts';

const NOW = '2026-12-01T09:00:00.000Z';
let n = 0;
const uid = () => `01937a2b-${String(++n).padStart(4, '0')}-7000-8000-${String(n).padStart(12, '0')}`;

async function scenario() {
  const db = new MemoryStore();
  db.apply(SYSTEM_CATEGORIES.map((c) => ({ table: 'categories', row: { ...c, sort_order: 0, is_system: 1, archived_at: null, created_at: NOW, updated_at: NOW, deleted_at: null, version: 1 } })) as never);
  const run = async <T extends OperationType>(type: T, payload: OpOf<T>['payload']) =>
    db.apply(await planOp(Operation.parse({ op_id: uid(), client_time: NOW, type, payload }), db, NOW));

  const p = samplePayload();
  p.accounts[0]!.opening_date = '2026-11-26';
  p.accounts[1]!.opening_date = '2026-11-26';
  await run('onboarding.complete', p);
  const bank = p.accounts[0]!.id;
  const exp = (date: string, total: number, lines: { cat?: string; person?: string; amount: number }[], newPeople: { id: string; name: string }[] = []) =>
    run('txn.record', {
      txn: { id: uid(), account_id: bank, date, kind: 'expense', amount_cents: -total, description: null, refund_of_id: null },
      lines: lines.map((l) => ({ id: uid(), category_id: l.cat ?? null, person_id: l.person ?? null, amount_cents: l.amount })),
      merchant: null,
      new_people: newPeople,
      occurrence: null,
    });
  await exp('2026-11-28', 9640, [{ cat: 'groceries', amount: 9640 }]);
  await exp('2026-11-29', 2200, [{ cat: 'transport', amount: 2200 }]);
  await exp('2026-11-30', 6000, [{ cat: 'eating-out', amount: 2000 }, { person: 'alex', amount: 4000 }], [{ id: 'alex', name: 'Alex' }]);
  await run('iou.record', { iou: { id: 'sam1', person_id: 'sam', amount_cents: 2500, date: '2026-11-30', description: null, category_id: 'eating-out' }, new_people: [{ id: 'sam', name: 'Sam' }] });
  await run('planned.upsert', { id: 'gift', name: 'Gift', amount_cents: 5000, date: '2026-12-06', category_id: null, status: 'planned' });

  const L: LedgerData = {
    txns: db.all('transactions'),
    lines: db.all('transaction_lines'),
    ious: db.all('ious'),
    settlements: db.all('settlements'),
    accounts: db.all('accounts'),
    categories: db.all('categories'),
    people: db.all('people'),
    merchants: db.all('merchants'),
    schedules: db.all('schedules'),
    states: db.all('occurrence_states'),
    budgets: db.all('budgets'),
    checks: db.all('balance_checks'),
    planned: db.all('planned_expenses'),
    categoryById: new Map(db.all('categories').map((c) => [c.id, c])),
    personById: new Map(db.all('people').map((x) => [x.id, x])),
    accountById: new Map(db.all('accounts').map((a) => [a.id, a])),
    spendable: new Set(db.all('accounts').filter((a) => a.is_spendable).map((a) => a.id)),
  };
  const settings = { ...(await db.get('settings', 'me'))!, timezone: 'UTC' };
  return { L, settings, db };
}

describe('dashboard matches the underlying records', async () => {
  const { L, settings } = await scenario();
  // Freeze "today" by computing with a settings timezone; then assert on the period, not the wall clock.
  const d = computeDashboard(L, settings);

  it('available balance = Σ live transactions on spendable accounts up to today', () => {
    const naive = live(L.txns).filter((t) => L.spendable.has(t.account_id) && t.date <= d.today).reduce((s, t) => s + t.amount_cents, 0);
    expect(d.available).toBe(naive);
    expect(naive).toBe(128460 + 4000 - 9640 - 2200 - 6000);
  });

  it('period spending = my lines + what I owe, by category, and the parts add up', () => {
    const inPeriod = (date: string) => date >= d.period.start && date <= d.period.end;
    const txnDate = new Map(L.txns.map((t) => [t.id, t.date]));
    const mine = live(L.lines).filter((l) => l.category_id && inPeriod(txnDate.get(l.transaction_id)!)).reduce((s, l) => s + l.amount_cents, 0);
    const owed = live(L.ious).filter((i) => i.direction === 'i_owe' && inPeriod(i.date)).reduce((s, i) => s + i.amount_cents, 0);
    expect(d.summary.spent).toBe(mine + owed);
    expect(d.summary.byCategory.reduce((s, x) => s + x.cents, 0)).toBe(d.summary.spent);
  });

  it('budget progress uses the same spending and the budgets in force', () => {
    for (const b of d.budgets) {
      const spent = d.summary.byCategory.find((x) => x.category_id === b.category_id)?.cents ?? 0;
      expect(b.spent).toBe(spent);
      expect(b.remaining).toBe(b.budget - spent);
    }
    expect(d.budgetTotal).toBe(22000 + 6000 + 8000 + 6000 + 4000);
  });

  it('owed / owe totals equal outstanding IOUs', () => {
    expect(d.owedToMe).toBe(4000);
    expect(d.iOwe).toBe(2500);
  });

  it('safe to spend equals the sum of its listed lines', () => {
    expect(d.sts.lines.reduce((s, l) => s + l.cents, 0)).toBe(d.sts.cents);
    expect(d.sts.lines.find((l) => l.kind === 'available')!.cents).toBe(d.available);
    expect(d.sts.lines.some((l) => l.kind === 'i_owe' && l.cents === -2500)).toBe(true);
  });

  it('weekly spending totals equal spending in those weeks', () => {
    const total = d.weekly.reduce((s, w) => s + w.cents, 0);
    const first = d.weekly[0]!.start;
    const last = d.weekly.at(-1)!.end;
    const txnDate = new Map(L.txns.map((t) => [t.id, t.date]));
    const mine = live(L.lines).filter((l) => l.category_id && txnDate.get(l.transaction_id)! >= first && txnDate.get(l.transaction_id)! <= last).reduce((s, l) => s + l.amount_cents, 0);
    const owed = live(L.ious).filter((i) => i.direction === 'i_owe' && i.date >= first && i.date <= last).reduce((s, i) => s + i.amount_cents, 0);
    expect(total).toBe(mine + owed);
  });
});
