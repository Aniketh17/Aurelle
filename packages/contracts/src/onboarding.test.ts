import { describe, expect, it } from 'vitest';
import { OnboardingPayload, onboardingRows } from './onboarding.ts';
import { samplePayload } from './testing.ts';

describe('OnboardingPayload validation', () => {
  it('accepts the sample person', () => {
    expect(OnboardingPayload.safeParse(samplePayload()).success).toBe(true);
  });

  it('accepts the essentials-only path (balance, nothing else)', () => {
    const p = samplePayload({ schedules: [], budgets: [], shopping: { stores: [], frequency: null } });
    p.accounts = p.accounts.slice(0, 1);
    expect(OnboardingPayload.safeParse(p).success).toBe(true);
  });

  it('allows an overdrawn opening balance', () => {
    const p = samplePayload();
    p.accounts[0]!.opening_balance_cents = -4520;
    expect(OnboardingPayload.safeParse(p).success).toBe(true);
  });

  it('requires at least one account', () => {
    expect(OnboardingPayload.safeParse(samplePayload({ accounts: [] })).success).toBe(false);
  });

  it('rejects non-integer money, zero bills and unknown categories', () => {
    const a = samplePayload();
    a.accounts[0]!.opening_balance_cents = 100.5;
    expect(OnboardingPayload.safeParse(a).success).toBe(false);

    const b = samplePayload();
    b.schedules[0]!.amount_cents = 0;
    expect(OnboardingPayload.safeParse(b).success).toBe(false);

    const c = samplePayload();
    c.schedules[0]!.category_id = 'lottery';
    expect(OnboardingPayload.safeParse(c).success).toBe(false);
  });

  it('rejects schedules pointing at accounts that do not exist', () => {
    const p = samplePayload();
    p.schedules[0]!.account_id = '01937a2b-0000-7000-8000-ffffffffffff';
    expect(OnboardingPayload.safeParse(p).success).toBe(false);
  });

  it('rejects duplicate budgets for one category and duplicate ids', () => {
    const p = samplePayload();
    p.budgets.push({ ...p.budgets[0]!, id: '01937a2b-0000-7000-8000-eeeeeeeeeeee' });
    expect(OnboardingPayload.safeParse(p).success).toBe(false);

    const q = samplePayload();
    q.budgets[1]!.id = q.budgets[0]!.id;
    expect(OnboardingPayload.safeParse(q).success).toBe(false);
  });

  it('rejects impossible dates', () => {
    const p = samplePayload();
    p.accounts[0]!.opening_date = '2026-02-30';
    expect(OnboardingPayload.safeParse(p).success).toBe(false);
  });
});

describe('onboardingRows', () => {
  const now = '2026-12-01T08:00:00.000Z';
  const p = samplePayload();
  const rows = onboardingRows(p, 'op-1', now);

  it('creates one opening-balance transaction per account, for the stated amount and date', () => {
    expect(rows.transactions).toHaveLength(2);
    for (const [i, t] of rows.transactions.entries()) {
      expect(t.kind).toBe('opening_balance');
      expect(t.amount_cents).toBe(p.accounts[i]!.opening_balance_cents);
      expect(t.date).toBe('2026-12-01');
      expect(t.account_id).toBe(p.accounts[i]!.id);
      expect(t.source).toBe('onboarding');
    }
  });

  it('never creates transactions for schedules (bills are not paid yet)', () => {
    expect(rows.transactions.every((t) => t.kind === 'opening_balance')).toBe(true);
    expect(rows.schedules).toHaveLength(p.schedules.length);
  });

  it('marks estimated bills and maps booleans to flags', () => {
    const elec = rows.schedules.find((s) => s.name === 'Electricity')!;
    expect(elec.amount_is_estimate).toBe(1);
    expect(rows.schedules.find((s) => s.name === 'Rent')!.amount_is_estimate).toBe(0);
    expect(rows.accounts.every((a) => a.is_spendable === 1)).toBe(true);
    expect(rows.settings.warnings_enabled).toBe(1);
  });

  it('treats a bill on the 31st as end-of-month', () => {
    const q = samplePayload();
    q.schedules[1]!.anchor_date = '2026-12-31';
    q.schedules[1]!.frequency = 'monthly';
    expect(onboardingRows(q, 'x', now).schedules[1]!.month_day_rule).toBe('last_day');
    expect(rows.schedules[1]!.month_day_rule).toBe('same_day');
  });

  it('dates budgets from the period anchor and stamps onboarding completion', () => {
    expect(rows.budgets.every((b) => b.effective_from === '2026-11-26' && b.period_type === 'fortnightly')).toBe(true);
  });

  it('budgets apply to the current period even when the anchor (payday) is in the future', () => {
    const q = samplePayload({ period_anchor_date: '2026-12-10' });
    expect(onboardingRows(q, 'x', now).budgets[0]!.effective_from).toBe('2026-11-26');
    expect(rows.settings.onboarding_completed_at).toBe(now);
    expect(rows.settings.emergency_buffer_cents).toBe(30000);
  });
});
