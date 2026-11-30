import { describe, expect, it } from 'vitest';
import { safeToSpend } from './dashboard.ts';
import { affordability, categoryWeekly, comparePeriods, monthlyTrend, projectBalance, reimbursementSummary, weeklySurvival } from './insights.ts';
import type { LLine, LTxn, Ledger } from './ledger.ts';
import { occurrences, type LSchedule } from './obligations.ts';

const TODAY = '2026-12-15';
let n = 0;
const exp = (date: string, cents: number, cat: string): [LTxn, LLine] => {
  const id = `t${++n}`;
  return [{ id, account_id: 'bank', date, kind: 'expense', amount_cents: -cents }, { id: `l${n}`, transaction_id: id, category_id: cat, person_id: null, amount_cents: cents }];
};
function ledger(): Ledger {
  const rows = [exp('2026-11-03', 5000, 'groceries'), exp('2026-11-20', 2000, 'eating-out'), exp('2026-12-02', 6000, 'groceries'), exp('2026-12-10', 1500, 'eating-out'), exp('2026-12-14', 2800, 'groceries')];
  return {
    txns: [{ id: 'ob', account_id: 'bank', date: '2026-11-01', kind: 'opening_balance', amount_cents: 200000 }, ...rows.map((r) => r[0]), { id: 'inc', account_id: 'bank', date: '2026-11-27', kind: 'income', amount_cents: 115000 }],
    lines: [...rows.map((r) => r[1]), { id: 'li', transaction_id: 'inc', category_id: 'salary', person_id: null, amount_cents: 115000 }],
    ious: [{ id: 'a', person_id: 'alex', direction: 'owed_to_me', amount_cents: 2000, date: '2026-11-20', category_id: null }],
    settlements: [],
  };
}
const schedules: LSchedule[] = [
  { id: 'rent', name: 'Rent', kind: 'expense', amount_cents: 29000, amount_is_estimate: 0, category_id: 'rent', account_id: 'bank', frequency: 'weekly', anchor_date: '2026-12-18', active: 1 },
  { id: 'pay', name: 'Pay', kind: 'income', amount_cents: 115000, amount_is_estimate: 0, category_id: 'salary', account_id: 'bank', frequency: 'fortnightly', anchor_date: '2026-12-24', active: 1 },
];

describe('insights are traceable', () => {
  it('period comparison: totals equal the sum of category deltas, with sources', () => {
    const c = comparePeriods(ledger(), { start: '2026-12-01', end: '2026-12-31' }, { start: '2026-11-01', end: '2026-11-30' });
    expect(c.value.current).toBe(6000 + 1500 + 2800);
    expect(c.value.previous).toBe(7000);
    expect(c.value.byCategory.reduce((s, x) => s + x.delta, 0)).toBe(c.value.current - c.value.previous);
    expect(c.sources[0]).toMatch(/3 expenses and refunds, 0 shares someone else paid/);
    expect(c.sources[0]).toMatch(/Tue 1 Dec – Thu 31 Dec/);
    expect(c.assumptions.length).toBeGreaterThan(0);
  });

  it('monthly trend', () => {
    const t = monthlyTrend(ledger(), TODAY, 2);
    expect(t.value.map((m) => [m.month.start, m.spent, m.income])).toEqual([
      ['2026-11-01', 7000, 115000],
      ['2026-12-01', 10300, 0],
    ]);
  });

  it('grocery weeks and average (excluding the unfinished week)', () => {
    const g = categoryWeekly(ledger(), 'groceries', TODAY, 3);
    expect(g.value.weeks.map((w) => [w.start, w.cents])).toEqual([
      ['2026-11-30', 6000],
      ['2026-12-07', 0],
      ['2026-12-14', 2800], // Mon 14 Dec is in the current week
    ]);
    expect(g.value.average).toBe(3000);
  });

  it('projection: actual today, then forecast with bills, pay and a stated daily allowance', () => {
    const occ = occurrences(schedules, [], '2026-11-01', '2027-01-31', TODAY);
    const p = projectBalance(ledger(), { spendable: new Set(['bank']), today: TODAY, until: '2026-12-31', occurrences: occ, planned: [], dailyEveryday: 1000 });
    const start = 200000 - 5000 - 2000 - 6000 - 1500 - 2800 + 115000;
    expect(p.value.points[0]).toEqual({ date: TODAY, balance: start, kind: 'actual' });
    // 16 days × $10 everyday, rent ×2 (18th, 25th), pay ×1 (24th)
    expect(p.value.end).toBe(start - 16 * 1000 - 2 * 29000 + 115000);
    expect(p.value.points.slice(1).every((x) => x.kind === 'forecast')).toBe(true);
    expect(p.value.lowest.date).toBe('2026-12-23');
    expect(p.sources[1]).toMatch(/2 scheduled bills and 1 expected pay day/);
    expect(p.assumptions[0]).toMatch(/10\.00 a day \(given\)/);
  });

  it('affordability verdicts and weekly survival come from safe-to-spend', () => {
    const occ = occurrences(schedules, [], '2026-11-01', '2027-01-31', TODAY);
    const sts = safeToSpend({
      ledger: ledger(), spendableAccounts: new Set(['bank']), today: TODAY, bufferCents: 0, occurrences: occ, budgets: [],
      period: { type: 'monthly', anchor: null }, essentialCategories: new Set(), planned: [],
    });
    expect(affordability(1000, sts).value.verdict).toBe('comfortable');
    expect(affordability(Math.floor(sts.cents * 0.8), sts).value.verdict).toBe('tight');
    expect(affordability(sts.cents + 1, sts).value.verdict).toBe('not-now');
    expect(weeklySurvival(sts).value).toBe(Math.floor(sts.cents / (sts.days / 7)));
  });

  it('every insight carries its sources and assumptions (Phase 9 gate)', () => {
    const occ = occurrences(schedules, [], '2026-11-01', '2027-01-31', TODAY);
    const sts = safeToSpend({ ledger: ledger(), spendableAccounts: new Set(['bank']), today: TODAY, bufferCents: 0, occurrences: occ, budgets: [], period: { type: 'monthly', anchor: null }, essentialCategories: new Set(), planned: [] });
    const all = [
      comparePeriods(ledger(), { start: '2026-12-01', end: '2026-12-31' }, { start: '2026-11-01', end: '2026-11-30' }),
      monthlyTrend(ledger(), TODAY),
      categoryWeekly(ledger(), 'groceries', TODAY),
      projectBalance(ledger(), { spendable: new Set(['bank']), today: TODAY, until: '2026-12-31', occurrences: occ, planned: [] }),
      affordability(5000, sts),
      weeklySurvival(sts),
      reimbursementSummary(ledger().ious, [], TODAY),
    ];
    for (const t of all) {
      expect(t.sources.length).toBeGreaterThan(0);
      expect(t.assumptions.length).toBeGreaterThan(0);
      expect(t.sources.every((s) => s.trim().length > 0)).toBe(true);
    }
  });

  it('the default everyday allowance is your real recent average (excluding scheduled bills)', () => {
    const p = projectBalance(ledger(), { spendable: new Set(['bank']), today: TODAY, until: '2026-12-20', occurrences: [], planned: [] });
    // last 28 days (17 Nov – 15 Dec): 2000 + 6000 + 1500 + 2800 = 12300 → 439/day
    expect(p.value.dailyEveryday).toBe(Math.round(12300 / 28));
    expect(p.assumptions[0]).toMatch(/last 28 days/);
  });

  it('reimbursements: who owes, and for how long', () => {
    const r = reimbursementSummary(ledger().ious, [], TODAY);
    expect(r.value).toEqual({ owedToMe: 2000, iOwe: 0, oldestOwedDays: 25, people: 1 });
  });
});
