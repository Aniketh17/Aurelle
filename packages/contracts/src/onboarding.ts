import { z } from 'zod';
import { periodContaining } from '@aurelle/core';
import { SYSTEM_CATEGORY_IDS } from './categories.ts';
import {
  AccountType,
  BudgetPeriod,
  CalendarDate,
  Cents,
  DateFormat,
  Frequency,
  Id,
  NonNegativeCents,
  PositiveCents,
  ShoppingFrequency,
} from './primitives.ts';
import type { AccountRow, BudgetRow, ScheduleRow, SettingsRow, StoreRow, TransactionRow } from './rows.ts';

const name = z.string().trim().min(1).max(60);

/**
 * Everything onboarding collects (brief §5). Submitted once as a single operation so the
 * baseline is created atomically: accounts + opening balances, schedules, budgets, preferences.
 */
export const OnboardingPayload = z
  .object({
    profile: z.object({
      display_name: name.nullable(),
      country: z.string().length(2),
      currency: z.literal('NZD'), // D-017: single currency in v1
      timezone: z.string().min(1).max(64),
      date_format: DateFormat,
    }),
    accounts: z
      .array(
        z.object({
          id: Id,
          name,
          type: AccountType,
          is_spendable: z.boolean(),
          /** The real balance on `opening_date` — becomes an `opening_balance` transaction. May be negative (overdrawn). */
          opening_balance_cents: Cents,
          opening_date: CalendarDate,
          opening_txn_id: Id,
        }),
      )
      .min(1)
      .max(10),
    schedules: z
      .array(
        z.object({
          id: Id,
          name,
          kind: z.enum(['expense', 'income']),
          amount_cents: PositiveCents,
          amount_is_estimate: z.boolean(),
          category_id: Id.nullable(),
          account_id: Id.nullable(),
          frequency: Frequency,
          /** Next expected date. Never treated as paid (brief §5 rules). */
          anchor_date: CalendarDate,
        }),
      )
      .max(50),
    budget_period: BudgetPeriod,
    period_anchor_date: CalendarDate,
    budgets: z.array(z.object({ id: Id, category_id: Id, amount_cents: PositiveCents })).max(30),
    preferences: z.object({
      emergency_buffer_cents: NonNegativeCents,
      warnings_enabled: z.boolean(),
      warning_threshold_pct: z.number().int().min(50).max(100),
    }),
    shopping: z.object({
      stores: z.array(z.object({ id: Id, name })).max(12),
      frequency: ShoppingFrequency.nullable(),
    }),
  })
  .strict()
  .superRefine((p, ctx) => {
    const accountIds = new Set(p.accounts.map((a) => a.id));
    if (accountIds.size !== p.accounts.length) ctx.addIssue({ code: 'custom', message: 'duplicate account id' });
    const all = [
      ...p.accounts.flatMap((a) => [a.id, a.opening_txn_id]),
      ...p.schedules.map((s) => s.id),
      ...p.budgets.map((b) => b.id),
      ...p.shopping.stores.map((s) => s.id),
    ];
    if (new Set(all).size !== all.length) ctx.addIssue({ code: 'custom', message: 'ids must be unique' });
    for (const s of p.schedules) {
      if (s.account_id && !accountIds.has(s.account_id))
        ctx.addIssue({ code: 'custom', message: `schedule ${s.name}: unknown account` });
      if (s.category_id && !SYSTEM_CATEGORY_IDS.has(s.category_id))
        ctx.addIssue({ code: 'custom', message: `schedule ${s.name}: unknown category` });
    }
    const budgetCats = p.budgets.map((b) => b.category_id);
    if (new Set(budgetCats).size !== budgetCats.length) ctx.addIssue({ code: 'custom', message: 'one budget per category' });
    for (const b of p.budgets)
      if (!SYSTEM_CATEGORY_IDS.has(b.category_id)) ctx.addIssue({ code: 'custom', message: 'unknown budget category' });
  });
export type OnboardingPayload = z.infer<typeof OnboardingPayload>;

export interface OnboardingRows {
  settings: Omit<SettingsRow, 'id' | 'theme' | 'created_at' | 'version' | 'deleted_at'>;
  accounts: AccountRow[];
  transactions: TransactionRow[];
  schedules: ScheduleRow[];
  budgets: BudgetRow[];
  stores: StoreRow[];
}

/**
 * Pure mapping from the onboarding payload to database rows. Used by BOTH the client (local
 * apply) and the server (D1 insert), so the two can never disagree.
 */
export function onboardingRows(p: OnboardingPayload, opId: string, now: string): OnboardingRows {
  const std = { created_at: now, updated_at: now, deleted_at: null, version: 1 };
  // Budgets apply from the start of the period that contains the balance date — i.e. right away.
  const asOf = p.accounts.map((a) => a.opening_date).sort()[0]!;
  const budgetsFrom = periodContaining(asOf, p.budget_period, p.period_anchor_date).start;
  return {
    settings: {
      display_name: p.profile.display_name,
      country: p.profile.country,
      currency: p.profile.currency,
      timezone: p.profile.timezone,
      date_format: p.profile.date_format,
      budget_period: p.budget_period,
      period_anchor_date: p.period_anchor_date,
      emergency_buffer_cents: p.preferences.emergency_buffer_cents,
      warnings_enabled: p.preferences.warnings_enabled ? 1 : 0,
      warning_threshold_pct: p.preferences.warning_threshold_pct,
      balance_check_interval_days: 7,
      shopping_frequency: p.shopping.frequency,
      onboarding_completed_at: now,
      updated_at: now,
    },
    accounts: p.accounts.map((a, i) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      currency: p.profile.currency,
      is_spendable: a.is_spendable ? 1 : 0,
      sort_order: i,
      archived_at: null,
      ...std,
    })),
    transactions: p.accounts.map((a) => ({
      id: a.opening_txn_id,
      account_id: a.id,
      date: a.opening_date,
      kind: 'opening_balance' as const,
      amount_cents: a.opening_balance_cents,
      merchant_id: null,
      description: 'Opening balance',
      transfer_group_id: null,
      refund_of_id: null,
      source: 'onboarding' as const,
      op_id: opId,
      ...std,
    })),
    schedules: p.schedules.map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.kind,
      amount_cents: s.amount_cents,
      amount_is_estimate: s.amount_is_estimate ? 1 : 0,
      category_id: s.category_id,
      account_id: s.account_id,
      frequency: s.frequency,
      interval_count: 1,
      anchor_date: s.anchor_date,
      // A bill on the 31st means "end of month"; other days clamp to month end when short (recurrence engine).
      month_day_rule: s.anchor_date.endsWith('-31') ? ('last_day' as const) : ('same_day' as const),
      end_date: null,
      active: 1 as const,
      ...std,
    })),
    budgets: p.budgets.map((b) => ({
      id: b.id,
      category_id: b.category_id,
      period_type: p.budget_period,
      amount_cents: b.amount_cents,
      effective_from: budgetsFrom,
      ...std,
    })),
    stores: p.shopping.stores.map((s, i) => ({ id: s.id, name: s.name, is_preferred: 1 as const, sort_order: i, ...std })),
  };
}
