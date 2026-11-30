import { useMemo } from 'react';
import {
  addDays,
  balance,
  budgetStatus,
  daysLeft,
  live,
  monthOf,
  occurrences,
  peopleBalances,
  periodContaining,
  periodSummary,
  safeToSpend,
  todayIn,
  weeklySpending,
  type BudgetStatus,
  type Occurrence,
  type Period,
  type PeriodSummary,
  type SafeToSpend,
} from '@aurelle/core';
import type { SettingsRow } from '@aurelle/contracts';
import type { LedgerData } from './ledger.ts';

export interface Dashboard {
  today: string;
  available: number;
  sts: SafeToSpend;
  period: Period;
  daysLeft: number;
  summary: PeriodSummary;
  budgets: BudgetStatus[];
  /** Σ of category budgets in force (excludes an overall budget). */
  budgetTotal: number;
  occ: Occurrence[];
  weekly: { start: string; end: string; cents: number }[];
  month: PeriodSummary;
  owedToMe: number;
  iOwe: number;
}

/** Every dashboard figure, computed by the core engine from the local ledger. */
export function computeDashboard(L: LedgerData, settings: SettingsRow): Dashboard {
  const today = todayIn(settings.timezone);
  const period = periodContaining(today, settings.budget_period, settings.period_anchor_date);
  const occ = occurrences(L.schedules, L.states, addDays(today, -60), addDays(today, 62), today);
  const essential = new Set(live(L.categories).filter((c) => c.grp === 'essential').map((c) => c.id));
  const sts = safeToSpend({
    ledger: L,
    spendableAccounts: L.spendable,
    today,
    bufferCents: settings.emergency_buffer_cents,
    occurrences: occ,
    budgets: L.budgets,
    period: { type: settings.budget_period, anchor: settings.period_anchor_date },
    essentialCategories: essential,
    planned: L.planned,
  });
  const summary = periodSummary(L, period);
  const spending = new Map(summary.byCategory.map((x) => [x.category_id, x.cents]));
  const budgets = budgetStatus(L.budgets, period, spending, settings.warning_threshold_pct);
  const people = [...peopleBalances(L.ious, L.settlements).values()];
  return {
    today,
    available: balance(L.txns, L.spendable, today),
    sts,
    period,
    daysLeft: daysLeft(period, today),
    summary,
    budgets,
    budgetTotal: budgets.filter((b) => b.category_id).reduce((s, b) => s + b.budget, 0),
    occ,
    weekly: weeklySpending(L, today, 8),
    month: periodSummary(L, monthOf(today)),
    owedToMe: people.reduce((s, p) => s + p.owedToMe, 0),
    iOwe: people.reduce((s, p) => s + p.iOwe, 0),
  };
}

export function useDashboard(L: LedgerData | undefined, settings: SettingsRow): Dashboard | undefined {
  return useMemo(() => (L ? computeDashboard(L, settings) : undefined), [L, settings]);
}
