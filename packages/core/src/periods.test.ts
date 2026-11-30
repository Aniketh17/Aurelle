import { describe, expect, it } from 'vitest';
import { budgetStatus, budgetsInForce, daysLeft, nextPeriod, periodContaining, type LBudget } from './periods.ts';
import { matchOccurrence, occurrences, unpaidObligations, type LOccurrenceState, type LSchedule } from './obligations.ts';

describe('periodContaining', () => {
  it('fortnightly periods anchored on payday, in both directions', () => {
    expect(periodContaining('2026-12-01', 'fortnightly', '2026-11-26')).toEqual({ start: '2026-11-26', end: '2026-12-09' });
    expect(periodContaining('2026-12-10', 'fortnightly', '2026-11-26')).toEqual({ start: '2026-12-10', end: '2026-12-23' });
    expect(periodContaining('2026-11-20', 'fortnightly', '2026-11-26')).toEqual({ start: '2026-11-12', end: '2026-11-25' });
  });

  it('weekly periods default to Mondays', () => {
    expect(periodContaining('2026-12-03', 'weekly')).toEqual({ start: '2026-11-30', end: '2026-12-06' });
  });

  it('monthly periods follow the anchor day and clamp short months', () => {
    expect(periodContaining('2026-12-20', 'monthly')).toEqual({ start: '2026-12-01', end: '2026-12-31' });
    expect(periodContaining('2027-02-10', 'monthly', '2027-01-31')).toEqual({ start: '2027-01-31', end: '2027-02-27' });
    expect(periodContaining('2027-02-28', 'monthly', '2027-01-31')).toEqual({ start: '2027-02-28', end: '2027-03-30' });
    expect(periodContaining('2026-12-14', 'monthly', '2027-01-15')).toEqual({ start: '2026-11-15', end: '2026-12-14' });
  });

  it('chains periods without gaps and counts days left', () => {
    const p = periodContaining('2026-12-01', 'fortnightly', '2026-11-26');
    expect(nextPeriod(p, 'fortnightly', '2026-11-26').start).toBe('2026-12-10');
    expect(daysLeft(p, '2026-12-01')).toBe(9);
    expect(daysLeft(p, '2026-12-09')).toBe(1);
  });
});

describe('budgets', () => {
  const period = { start: '2026-11-26', end: '2026-12-09' };
  const b = (id: string, cat: string | null, amount: number, from = '2026-11-26'): LBudget => ({
    id,
    category_id: cat,
    period_type: 'fortnightly',
    amount_cents: amount,
    effective_from: from,
  });

  it('uses the version in force; later versions do not rewrite history', () => {
    const versions = [b('1', 'groceries', 22000, '2026-11-01'), b('2', 'groceries', 25000, '2026-12-10')];
    expect(budgetsInForce(versions, period).get('groceries')!.amount_cents).toBe(22000);
    expect(budgetsInForce(versions, { start: '2026-12-10', end: '2026-12-23' }).get('groceries')!.amount_cents).toBe(25000);
  });

  it('a zero version removes the budget from then on', () => {
    expect(budgetsInForce([b('1', 'groceries', 22000, '2026-11-01'), b('2', 'groceries', 0, '2026-11-26')], period).size).toBe(0);
  });

  it('reports remaining, usage and warning states (the design-brief numbers)', () => {
    const spending = new Map([
      ['groceries', 9640],
      ['eating-out', 6600],
      ['shopping', 6100],
    ]);
    const s = budgetStatus([b('g', 'groceries', 22000), b('e', 'eating-out', 8000), b('s', 'shopping', 6000), b('all', null, 46000)], period, spending, 80);
    const by = new Map(s.map((x) => [x.category_id, x]));
    expect(by.get('groceries')).toMatchObject({ remaining: 12360, state: 'ok' });
    expect(by.get('eating-out')).toMatchObject({ remaining: 1400, state: 'warn' });
    expect(by.get('shopping')).toMatchObject({ remaining: -100, state: 'over' });
    expect(by.get(null)).toMatchObject({ spent: 22340, remaining: 23660 });
  });
});

describe('obligations', () => {
  const rent: LSchedule = {
    id: 'rent',
    name: 'Rent',
    kind: 'expense',
    amount_cents: 29000,
    amount_is_estimate: 0,
    category_id: 'rent',
    account_id: 'bank',
    frequency: 'weekly',
    anchor_date: '2026-11-27',
    active: 1,
  };
  const power: LSchedule = { ...rent, id: 'power', name: 'Electricity', amount_cents: 14000, amount_is_estimate: 1, category_id: 'electricity', frequency: 'monthly', anchor_date: '2026-12-12' };
  const pay: LSchedule = { ...rent, id: 'pay', name: 'Pay', kind: 'income', amount_cents: 115000, category_id: 'salary', frequency: 'fortnightly', anchor_date: '2026-12-10' };

  it('derives status from the date and from acted-on states only', () => {
    const states: LOccurrenceState[] = [{ id: 'x', schedule_id: 'rent', due_date: '2026-11-27', status: 'paid', expected_amount_cents: null, transaction_id: 't1' }];
    const occ = occurrences([rent], states, '2026-11-20', '2026-12-11', '2026-12-04');
    expect(occ.map((o) => [o.due_date, o.status])).toEqual([
      ['2026-11-27', 'paid'],
      ['2026-12-04', 'due'],
      ['2026-12-11', 'upcoming'],
    ]);
    expect(occ[0]!.transaction_id).toBe('t1');
  });

  it('marks missed payments overdue and a known bill amount replaces the estimate', () => {
    const states: LOccurrenceState[] = [{ id: 'y', schedule_id: 'power', due_date: '2026-12-12', status: 'skipped', expected_amount_cents: 15230, transaction_id: null }];
    const occ = occurrences([rent, power], states, '2026-11-27', '2026-12-31', '2026-12-05');
    expect(occ.find((o) => o.due_date === '2026-11-27')!.status).toBe('overdue');
    const p = occ.find((o) => o.schedule_id === 'power')!;
    expect(p).toMatchObject({ amount_cents: 15230, estimate: false, status: 'skipped' });
  });

  it('unpaid obligations include overdue and due items up to the horizon, excluding income', () => {
    const occ = occurrences([rent, pay], [], '2026-11-27', '2026-12-31', '2026-12-01');
    expect(unpaidObligations(occ, '2026-12-09').map((o) => o.due_date)).toEqual(['2026-11-27', '2026-12-04']);
  });

  it('matches a recorded expense to the right bill — and never a paid one', () => {
    const occ = occurrences([rent, power], [], '2026-12-01', '2026-12-31', '2026-12-01');
    expect(matchOccurrence({ category_id: 'rent', amount_cents: 29000, date: '2026-12-03' }, occ)!.due_date).toBe('2026-12-04');
    expect(matchOccurrence({ category_id: 'rent', amount_cents: 35000, date: '2026-12-04' }, occ)).toBeNull(); // >10%
    expect(matchOccurrence({ category_id: 'electricity', amount_cents: 17500, date: '2026-12-12' }, occ)!.schedule_id).toBe('power'); // estimate tolerance
    expect(matchOccurrence({ category_id: 'groceries', amount_cents: 29000, date: '2026-12-04' }, occ)).toBeNull();
    const paid = occurrences([rent], [{ id: 'z', schedule_id: 'rent', due_date: '2026-12-04', status: 'paid', expected_amount_cents: null, transaction_id: 't' }], '2026-12-01', '2026-12-08', '2026-12-04');
    expect(matchOccurrence({ category_id: 'rent', amount_cents: 29000, date: '2026-12-04' }, paid)).toBeNull();
  });
});
