import { describe, expect, it } from 'vitest';
import { OnboardingPayload } from '@aurelle/contracts';
import { buildPayload, newCost, newDraft, newIncome, suggestedPeriod, validateStep, type Draft } from './draft.ts';

function filled(): Draft {
  const d = newDraft('2026-12-01');
  d.name = ' Ari ';
  d.accounts[0]!.balance = '1,284.60';
  d.accounts.push({ key: 'k2', name: 'Cash', type: 'cash', balance: '40', spendable: true });
  d.incomeMode = 'regular';
  d.incomes = [{ ...newIncome(), amount: '1150', next: '2026-12-10' }];
  const rent = newCost('rent');
  rent.amount = '290';
  rent.next = '2026-12-04';
  const power = newCost('electricity');
  power.amount = '140';
  power.next = '2026-12-12';
  d.costs = [rent, power];
  d.budgets = { groceries: '220', transport: '', 'eating-out': '80.00' };
  d.buffer = '300';
  d.stores = ['Pak’nSave', 'Pak’nSave', ' '];
  return d;
}

describe('buildPayload', () => {
  it('produces a payload the server will accept', () => {
    const p = buildPayload(filled());
    expect(OnboardingPayload.safeParse(p).success).toBe(true);
  });

  it('converts typed amounts to exact cents', () => {
    const p = buildPayload(filled());
    expect(p.accounts.map((a) => a.opening_balance_cents)).toEqual([128460, 4000]);
    expect(p.schedules.find((s) => s.name === 'Rent')!.amount_cents).toBe(29000);
    expect(p.preferences.emergency_buffer_cents).toBe(30000);
  });

  it('never invents values for skipped or empty answers', () => {
    const p = buildPayload(filled());
    expect(p.budgets.map((b) => b.category_id).sort()).toEqual(['eating-out', 'groceries']); // empty transport skipped
    const bare = newDraft('2026-12-01');
    bare.accounts[0]!.balance = '0';
    const q = buildPayload(bare);
    expect(q.schedules).toEqual([]);
    expect(q.budgets).toEqual([]);
    expect(q.preferences.emergency_buffer_cents).toBe(0);
    expect(q.profile.display_name).toBeNull();
    expect(OnboardingPayload.safeParse(q).success).toBe(true);
  });

  it('keeps electricity as an estimate and links bills to the main account', () => {
    const p = buildPayload(filled());
    const power = p.schedules.find((s) => s.name === 'Electricity')!;
    expect(power.amount_is_estimate).toBe(true);
    expect(power.category_id).toBe('electricity');
    expect(p.schedules.every((s) => s.account_id === p.accounts[0]!.id)).toBe(true);
  });

  it('drops income schedules when income is irregular', () => {
    const d = filled();
    d.incomeMode = 'irregular';
    expect(buildPayload(d).schedules.some((s) => s.kind === 'income')).toBe(false);
  });

  it('aligns the budget period with the pay cycle', () => {
    const d = filled();
    expect(suggestedPeriod(d)).toBe('fortnightly');
    const p = buildPayload(d);
    expect(p.budget_period).toBe('fortnightly');
    expect(p.period_anchor_date).toBe('2026-12-10');
  });

  it('de-duplicates stores and ignores blanks', () => {
    expect(buildPayload(filled()).shopping.stores.map((s) => s.name)).toEqual(['Pak’nSave']);
  });
});

describe('validateStep', () => {
  it('requires a balance (0 allowed, negative allowed for overdrawn)', () => {
    const d = newDraft('2026-12-01');
    expect(validateStep(d, 1)['account.0.balance']).toBeTruthy();
    d.accounts[0]!.balance = '0';
    expect(validateStep(d, 1)).toEqual({});
    d.accounts[0]!.balance = '-45.20';
    expect(validateStep(d, 1)).toEqual({});
    d.accounts[0]!.balance = '12.345';
    expect(validateStep(d, 1)['account.0.balance']).toBeTruthy();
  });

  it('requires amount and next date for each bill', () => {
    const d = newDraft('2026-12-01');
    d.costs = [newCost('rent')];
    const e = validateStep(d, 3);
    expect(e['cost.0.amount']).toBeTruthy();
    expect(e['cost.0.next']).toBeTruthy();
  });

  it('lets budgets be left empty', () => {
    const d = newDraft('2026-12-01');
    d.budgets = { groceries: '' };
    expect(validateStep(d, 4)).toEqual({});
    d.budgets = { groceries: 'lots' };
    expect(validateStep(d, 4)['budget.groceries']).toBeTruthy();
  });
});
