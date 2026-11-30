import { parseMoney, uuidv7, type CalendarDate } from '@aurelle/core';
import type { AccountType, BudgetPeriod, DateFormat, Frequency, OnboardingPayload, ShoppingFrequency } from '@aurelle/contracts';

/**
 * The onboarding form as the user fills it in. Amounts stay as typed text until submission so
 * nothing is invented or rounded behind the user's back (brief §5: "never invent values").
 */
export interface Draft {
  step: number;
  name: string;
  timezone: string;
  dateFormat: DateFormat;

  asOf: CalendarDate;
  accounts: DraftAccount[];

  incomeMode: 'regular' | 'irregular' | 'none' | null;
  incomes: DraftIncome[];

  costs: DraftCost[];

  period: BudgetPeriod | null;
  budgets: Record<string, string>;

  buffer: string;
  warnings: boolean;
  threshold: number;

  pantry: 'empty' | 'later' | null;
  stores: string[];
  shoppingFrequency: ShoppingFrequency | null;
}

export interface DraftAccount {
  key: string;
  name: string;
  type: AccountType;
  balance: string;
  spendable: boolean;
}

export interface DraftIncome {
  key: string;
  name: string;
  amount: string;
  frequency: Frequency;
  next: CalendarDate | '';
}

export type CostPreset = 'rent' | 'electricity' | 'internet' | 'phone' | 'transport' | 'subscriptions' | 'insurance' | 'other';

export interface DraftCost {
  key: string;
  preset: CostPreset;
  name: string;
  amount: string;
  estimate: boolean;
  frequency: Frequency;
  next: CalendarDate | '';
}

export const COST_PRESETS: Record<CostPreset, { label: string; category: string; frequency: Frequency; estimate: boolean; icon: string }> = {
  rent: { label: 'Rent', category: 'rent', frequency: 'weekly', estimate: false, icon: 'Home' },
  electricity: { label: 'Electricity', category: 'electricity', frequency: 'monthly', estimate: true, icon: 'Zap' },
  internet: { label: 'Internet', category: 'internet', frequency: 'monthly', estimate: false, icon: 'Wifi' },
  phone: { label: 'Phone', category: 'phone', frequency: 'monthly', estimate: false, icon: 'Smartphone' },
  transport: { label: 'Transport pass', category: 'transport', frequency: 'monthly', estimate: false, icon: 'Bus' },
  subscriptions: { label: 'Subscription', category: 'subscriptions', frequency: 'monthly', estimate: false, icon: 'Repeat' },
  insurance: { label: 'Insurance', category: 'insurance', frequency: 'monthly', estimate: false, icon: 'ShieldCheck' },
  other: { label: 'Other', category: 'other', frequency: 'monthly', estimate: false, icon: 'CircleDashed' },
};

/** Everyday (variable) categories offered for budgets — brief §5 step 5. */
export const BUDGET_CATEGORIES = ['groceries', 'transport', 'eating-out', 'shopping', 'entertainment', 'other'] as const;

export const STORE_SUGGESTIONS = ['Pak’nSave', 'Woolworths', 'New World', 'FreshChoice'] as const;

export const STEPS = ['You', 'Balance', 'Income', 'Bills', 'Budgets', 'Buffer', 'Pantry', 'Shopping', 'Review'] as const;
/** Steps 0 and 1 are essential; everything after can be skipped (brief §5). */
export const ESSENTIAL_STEPS = 2;

export function newDraft(today: CalendarDate): Draft {
  return {
    step: 0,
    name: '',
    timezone: 'Pacific/Auckland',
    dateFormat: 'DD/MM/YYYY',
    asOf: today,
    accounts: [{ key: uuidv7(), name: 'Everyday', type: 'bank', balance: '', spendable: true }],
    incomeMode: null,
    incomes: [],
    costs: [],
    period: null,
    budgets: {},
    buffer: '',
    warnings: true,
    threshold: 80,
    pantry: null,
    stores: [],
    shoppingFrequency: null,
  };
}

export function newIncome(): DraftIncome {
  return { key: uuidv7(), name: 'Pay', amount: '', frequency: 'fortnightly', next: '' };
}

export function newCost(preset: CostPreset): DraftCost {
  const p = COST_PRESETS[preset];
  return { key: uuidv7(), preset, name: preset === 'subscriptions' || preset === 'other' ? '' : p.label, amount: '', estimate: p.estimate, frequency: p.frequency, next: '' };
}

/** The budget period that best fits: the pay cycle if there is one, otherwise fortnightly. */
export function suggestedPeriod(d: Draft): BudgetPeriod {
  const f = d.incomeMode === 'regular' ? d.incomes.find((i) => i.frequency !== 'yearly')?.frequency : undefined;
  return f === 'weekly' || f === 'fortnightly' || f === 'monthly' ? f : 'fortnightly';
}

/** Period anchor: the next payday when budgeting matches the pay cycle, otherwise the balance date. */
export function periodAnchor(d: Draft, period: BudgetPeriod): CalendarDate {
  const match = d.incomeMode === 'regular' ? d.incomes.find((i) => i.frequency === period && i.next) : undefined;
  return (match?.next || d.asOf) as CalendarDate;
}

/* ------------------------------------------------------------------ */
/* Validation (per step) — returns field errors keyed by a stable path  */
/* ------------------------------------------------------------------ */

export type Errors = Record<string, string>;

const isAmount = (s: string, allowNegative = false) => {
  const c = parseMoney(s);
  return c !== null && (allowNegative || c >= 0);
};

export function validateStep(d: Draft, step: number): Errors {
  const e: Errors = {};
  switch (STEPS[step]) {
    case 'You':
      if (d.name.trim().length > 60) e.name = 'Keep it under 60 characters.';
      break;
    case 'Balance':
      if (!d.asOf) e.asOf = 'Choose the date this balance is from.';
      d.accounts.forEach((a, i) => {
        if (!a.name.trim()) e[`account.${i}.name`] = 'Give this account a name.';
        if (a.balance.trim() === '') e[`account.${i}.balance`] = 'Enter the balance — 0 is fine.';
        else if (!isAmount(a.balance, true)) e[`account.${i}.balance`] = 'Use a number like 1284.60.';
      });
      break;
    case 'Income':
      if (d.incomeMode === 'regular')
        d.incomes.forEach((inc, i) => {
          if (!inc.name.trim()) e[`income.${i}.name`] = 'Name this income.';
          if (!isAmount(inc.amount) || parseMoney(inc.amount) === 0) e[`income.${i}.amount`] = 'Enter the amount you receive.';
          if (!inc.next) e[`income.${i}.next`] = 'When is the next one?';
        });
      break;
    case 'Bills':
      d.costs.forEach((c, i) => {
        if (!c.name.trim()) e[`cost.${i}.name`] = 'Name this bill.';
        if (!isAmount(c.amount) || parseMoney(c.amount) === 0) e[`cost.${i}.amount`] = c.estimate ? 'Enter your best estimate.' : 'Enter the amount.';
        if (!c.next) e[`cost.${i}.next`] = 'When is it next due?';
      });
      break;
    case 'Budgets':
      for (const [cat, v] of Object.entries(d.budgets))
        if (v.trim() !== '' && (!isAmount(v) || parseMoney(v) === 0)) e[`budget.${cat}`] = 'Use an amount, or leave it empty.';
      break;
    case 'Buffer':
      if (d.buffer.trim() !== '' && !isAmount(d.buffer)) e.buffer = 'Use an amount, or leave it empty.';
      break;
  }
  return e;
}

/* ------------------------------------------------------------------ */
/* Draft → payload                                                     */
/* ------------------------------------------------------------------ */

/**
 * Build the onboarding.complete payload. Skipped sections contribute nothing — no invented
 * values. Assumes every step validated.
 */
export function buildPayload(d: Draft): OnboardingPayload {
  const money = (s: string) => parseMoney(s) ?? 0;
  const accounts = d.accounts.map((a) => ({
    id: uuidv7(),
    name: a.name.trim(),
    type: a.type,
    is_spendable: a.spendable,
    opening_balance_cents: money(a.balance),
    opening_date: d.asOf,
    opening_txn_id: uuidv7(),
  }));
  const main = accounts[0]!.id;
  const period = d.period ?? suggestedPeriod(d);

  const incomes =
    d.incomeMode === 'regular'
      ? d.incomes.map((i) => ({
          id: uuidv7(),
          name: i.name.trim(),
          kind: 'income' as const,
          amount_cents: money(i.amount),
          amount_is_estimate: false,
          category_id: 'salary',
          account_id: main,
          frequency: i.frequency,
          anchor_date: i.next as CalendarDate,
        }))
      : [];

  const costs = d.costs.map((c) => ({
    id: uuidv7(),
    name: c.name.trim(),
    kind: 'expense' as const,
    amount_cents: money(c.amount),
    amount_is_estimate: c.estimate,
    category_id: COST_PRESETS[c.preset].category,
    account_id: main,
    frequency: c.frequency,
    anchor_date: c.next as CalendarDate,
  }));

  const budgets = Object.entries(d.budgets)
    .filter(([, v]) => v.trim() !== '' && money(v) > 0)
    .map(([category_id, v]) => ({ id: uuidv7(), category_id, amount_cents: money(v) }));

  return {
    profile: {
      display_name: d.name.trim() || null,
      country: 'NZ',
      currency: 'NZD',
      timezone: d.timezone,
      date_format: d.dateFormat,
    },
    accounts,
    schedules: [...incomes, ...costs],
    budget_period: period,
    period_anchor_date: periodAnchor(d, period),
    budgets,
    preferences: {
      emergency_buffer_cents: d.buffer.trim() === '' ? 0 : money(d.buffer),
      warnings_enabled: d.warnings,
      warning_threshold_pct: d.threshold,
    },
    shopping: {
      stores: [...new Set(d.stores.map((s) => s.trim()).filter(Boolean))].map((name) => ({ id: uuidv7(), name })),
      frequency: d.shoppingFrequency,
    },
  };
}
