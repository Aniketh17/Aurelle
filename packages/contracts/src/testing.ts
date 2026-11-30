/**
 * Test fixtures shared by every package's tests. Import from "@aurelle/contracts/testing" —
 * never from app code.
 */
import type { OnboardingPayload } from './onboarding.ts';

let n = 0;
/** Deterministic, valid UUIDv7-shaped ids for fixtures. */
export function fixtureId(): string {
  n += 1;
  const hex = n.toString(16).padStart(12, '0');
  return `01937a2b-0000-7000-8000-${hex}`;
}

/** The sample person from docs/05_CLAUDE_DESIGN_BRIEF.md, as a complete onboarding payload. */
export function samplePayload(overrides: Partial<OnboardingPayload> = {}): OnboardingPayload {
  const everyday = fixtureId();
  const cash = fixtureId();
  return {
    profile: {
      display_name: 'Ari',
      country: 'NZ',
      currency: 'NZD',
      timezone: 'Pacific/Auckland',
      date_format: 'DD/MM/YYYY',
    },
    accounts: [
      {
        id: everyday,
        name: 'Everyday',
        type: 'bank',
        is_spendable: true,
        opening_balance_cents: 128460,
        opening_date: '2026-12-01',
        opening_txn_id: fixtureId(),
      },
      {
        id: cash,
        name: 'Cash',
        type: 'cash',
        is_spendable: true,
        opening_balance_cents: 4000,
        opening_date: '2026-12-01',
        opening_txn_id: fixtureId(),
      },
    ],
    schedules: [
      { id: fixtureId(), name: 'Salary', kind: 'income', amount_cents: 115000, amount_is_estimate: false, category_id: 'salary', account_id: everyday, frequency: 'fortnightly', anchor_date: '2026-12-10' },
      { id: fixtureId(), name: 'Rent', kind: 'expense', amount_cents: 29000, amount_is_estimate: false, category_id: 'rent', account_id: everyday, frequency: 'weekly', anchor_date: '2026-12-04' },
      { id: fixtureId(), name: 'Electricity', kind: 'expense', amount_cents: 14000, amount_is_estimate: true, category_id: 'electricity', account_id: everyday, frequency: 'monthly', anchor_date: '2026-12-12' },
      { id: fixtureId(), name: 'Internet', kind: 'expense', amount_cents: 7500, amount_is_estimate: false, category_id: 'internet', account_id: everyday, frequency: 'monthly', anchor_date: '2026-12-15' },
      { id: fixtureId(), name: 'Phone', kind: 'expense', amount_cents: 3500, amount_is_estimate: false, category_id: 'phone', account_id: everyday, frequency: 'monthly', anchor_date: '2026-12-20' },
      { id: fixtureId(), name: 'Spotify', kind: 'expense', amount_cents: 1899, amount_is_estimate: false, category_id: 'subscriptions', account_id: everyday, frequency: 'monthly', anchor_date: '2026-12-08' },
    ],
    budget_period: 'fortnightly',
    period_anchor_date: '2026-11-26',
    budgets: [
      { id: fixtureId(), category_id: 'groceries', amount_cents: 22000 },
      { id: fixtureId(), category_id: 'transport', amount_cents: 6000 },
      { id: fixtureId(), category_id: 'eating-out', amount_cents: 8000 },
      { id: fixtureId(), category_id: 'shopping', amount_cents: 6000 },
      { id: fixtureId(), category_id: 'entertainment', amount_cents: 4000 },
    ],
    preferences: { emergency_buffer_cents: 30000, warnings_enabled: true, warning_threshold_pct: 80 },
    shopping: { stores: [{ id: fixtureId(), name: 'Pak’nSave' }], frequency: 'weekly' },
    ...overrides,
  };
}

export { MemoryStore } from './memory-reader.ts';
