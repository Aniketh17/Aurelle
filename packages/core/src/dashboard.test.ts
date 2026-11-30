import { describe, expect, it } from 'vitest';
import { monthOf, periodSummary, safeToSpend, weeklySpending, type SafeToSpendInput } from './dashboard.ts';
import type { LIou, LLine, LTxn, Ledger } from './ledger.ts';
import { occurrences, type LSchedule } from './obligations.ts';
import type { LBudget } from './periods.ts';

/**
 * The design-brief person (docs/05_CLAUDE_DESIGN_BRIEF.md), on Tue 1 Dec 2026:
 * Everyday $1,284.60 + Cash $40, buffer $300, pay $1,150 fortnightly on Thu 10 Dec,
 * rent $290 weekly (Fri 4 Dec), Spotify $18.99 (Tue 8 Dec), electricity ≈$140 (Sat 12 Dec),
 * groceries $96.40/$220 and transport $22/$60 spent, owes Sam $25.
 * Expected: safe to spend $529.01, ≈$58.78/day over 9 days.
 */
const TODAY = '2026-12-01';
const sched = (id: string, name: string, kind: 'expense' | 'income', cents: number, frequency: LSchedule['frequency'], anchor: string, category: string, estimate = 0): LSchedule => ({
  id,
  name,
  kind,
  amount_cents: cents,
  amount_is_estimate: estimate as 0 | 1,
  category_id: category,
  account_id: 'bank',
  frequency,
  anchor_date: anchor,
  active: 1,
});
const schedules = [
  sched('pay', 'Salary', 'income', 115000, 'fortnightly', '2026-12-10', 'salary'),
  sched('rent', 'Rent', 'expense', 29000, 'weekly', '2026-12-04', 'rent'),
  sched('spotify', 'Spotify', 'expense', 1899, 'monthly', '2026-12-08', 'subscriptions'),
  sched('power', 'Electricity', 'expense', 14000, 'monthly', '2026-12-12', 'electricity', 1),
];

function briefLedger(): Ledger {
  const txns: LTxn[] = [
    { id: 'ob1', account_id: 'bank', date: '2026-11-26', kind: 'opening_balance', amount_cents: 128460 + 9640 + 2200 },
    { id: 'ob2', account_id: 'cash', date: '2026-11-26', kind: 'opening_balance', amount_cents: 4000 },
    { id: 'g', account_id: 'bank', date: '2026-11-28', kind: 'expense', amount_cents: -9640 },
    { id: 't', account_id: 'bank', date: '2026-11-29', kind: 'expense', amount_cents: -2200 },
  ];
  const lines: LLine[] = [
    { id: 'l1', transaction_id: 'g', category_id: 'groceries', person_id: null, amount_cents: 9640 },
    { id: 'l2', transaction_id: 't', category_id: 'transport', person_id: null, amount_cents: 2200 },
  ];
  const ious: LIou[] = [{ id: 'sam', person_id: 'sam', direction: 'i_owe', amount_cents: 2500, date: '2026-11-30', category_id: 'eating-out' }];
  return { txns, lines, ious, settlements: [] };
}

const budgets: LBudget[] = [
  { id: 'b1', category_id: 'groceries', period_type: 'fortnightly', amount_cents: 22000, effective_from: '2026-11-26' },
  { id: 'b2', category_id: 'transport', period_type: 'fortnightly', amount_cents: 6000, effective_from: '2026-11-26' },
  { id: 'b3', category_id: 'eating-out', period_type: 'fortnightly', amount_cents: 8000, effective_from: '2026-11-26' },
];

function input(overrides: Partial<SafeToSpendInput> = {}): SafeToSpendInput {
  return {
    ledger: briefLedger(),
    spendableAccounts: new Set(['bank', 'cash']),
    today: TODAY,
    bufferCents: 30000,
    occurrences: occurrences(schedules, [], '2026-10-01', '2027-02-01', TODAY),
    budgets,
    period: { type: 'fortnightly', anchor: '2026-11-26' },
    essentialCategories: new Set(['groceries', 'transport', 'rent', 'electricity']),
    planned: [],
    ...overrides,
  };
}

describe('safeToSpend — the design-brief person', () => {
  const s = safeToSpend(input());

  it('is $529.01', () => {
    expect(s.cents).toBe(52901);
  });

  it('covers 9 days to the day before payday, ≈ $58.78/day', () => {
    expect(s.horizonEnd).toBe('2026-12-09');
    expect(s.nextIncome?.name).toBe('Salary');
    expect(s.days).toBe(9);
    expect(s.perDay).toBe(5877); // floored: never overstates
  });

  it('itemises every part of the calculation, and they add up', () => {
    const by = (k: string) => s.lines.filter((l) => l.kind === k);
    expect(by('available')[0]!.cents).toBe(132460);
    expect(by('buffer')[0]!.cents).toBe(-30000);
    expect(by('obligation').map((l) => [l.label, l.cents])).toEqual([
      ['Rent', -29000],
      ['Spotify', -1899],
    ]);
    expect(by('budget').map((l) => [l.label, l.cents])).toEqual([
      ['groceries', -12360],
      ['transport', -3800],
    ]); // eating-out is lifestyle: not reserved
    expect(by('i_owe')[0]!.cents).toBe(-2500);
    expect(s.lines.reduce((a, l) => a + l.cents, 0)).toBe(s.cents);
  });

  it('never counts expected income or money owed to me', () => {
    const l = briefLedger();
    l.ious = [...l.ious, { id: 'alex', person_id: 'alex', direction: 'owed_to_me', amount_cents: 2000, date: '2026-11-30', category_id: null }];
    expect(safeToSpend(input({ ledger: l })).cents).toBe(52901);
  });
});

describe('safeToSpend — behaviour', () => {
  it('reserves overdue bills, and paid bills drop out', () => {
    const occ = occurrences(schedules, [], '2026-10-01', '2027-02-01', '2026-12-05'); // rent 4 Dec now overdue
    const s = safeToSpend(input({ today: '2026-12-05', occurrences: occ }));
    expect(s.lines.find((l) => l.label === 'Rent' && l.date === '2026-12-04')).toBeTruthy();
    const paid = occurrences(schedules, [{ id: 'x', schedule_id: 'rent', due_date: '2026-12-04', status: 'paid', expected_amount_cents: null, transaction_id: 't' }], '2026-10-01', '2027-02-01', '2026-12-05');
    expect(safeToSpend(input({ today: '2026-12-05', occurrences: paid })).lines.some((l) => l.label === 'Rent')).toBe(false);
  });

  it('subtracts planned purchases within the horizon only', () => {
    const s = safeToSpend(input({ planned: [{ id: 'p1', name: 'Gift', amount_cents: 5000, date: '2026-12-06', status: 'planned' }, { id: 'p2', name: 'Later', amount_cents: 9999, date: '2026-12-20', status: 'planned' }] }));
    expect(s.cents).toBe(52901 - 5000);
  });

  it('can be negative (over-committed) and then the daily figure is zero', () => {
    const s = safeToSpend(input({ bufferCents: 200000 }));
    expect(s.cents).toBeLessThan(0);
    expect(s.perDay).toBe(0);
  });

  it('without scheduled pay, covers the rest of the budget period', () => {
    const occ = occurrences(schedules.filter((x) => x.kind !== 'income'), [], '2026-10-01', '2027-02-01', TODAY);
    const s = safeToSpend(input({ occurrences: occ }));
    expect(s.nextIncome).toBeNull();
    expect(s.horizonEnd).toBe('2026-12-09');
    expect(s.assumptions[0]).toMatch(/No expected pay/);
  });

  it('the money I owe can be excluded', () => {
    expect(safeToSpend(input({ reserveIOwe: false })).cents).toBe(52901 + 2500);
  });
});

describe('summaries match the underlying records', () => {
  it('period summary totals equal the sum of categories', () => {
    const p = periodSummary(briefLedger(), { start: '2026-11-26', end: '2026-12-09' });
    expect(p.spent).toBe(9640 + 2200 + 2500);
    expect(p.byCategory.map((x) => x.category_id)).toEqual(['groceries', 'eating-out', 'transport']);
    expect(p.byCategory.reduce((s, x) => s + x.cents, 0)).toBe(p.spent);
  });

  it('weekly spending buckets Monday-to-Sunday and sums to the total', () => {
    const w = weeklySpending(briefLedger(), TODAY, 2);
    expect(w.map((x) => x.start)).toEqual(['2026-11-23', '2026-11-30']);
    expect(w[0]!.cents).toBe(9640 + 2200); // 28 & 29 Nov
    expect(w[1]!.cents).toBe(2500); // 30 Nov
  });

  it('month boundaries', () => {
    expect(monthOf('2026-12-15')).toEqual({ start: '2026-12-01', end: '2026-12-31' });
  });
});
