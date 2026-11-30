/**
 * Dashboard figures (Phase 4): safe-to-spend with its breakdown (01_PRODUCT_REQUIREMENTS §3.8),
 * period summaries and weekly spending. Pure and traceable — every number lists its parts.
 */
import { addDays, daysBetween, type CalendarDate } from './dates.ts';
import { balance, live, peopleBalances, spendingByCategory, totalIncome, type Ledger } from './ledger.ts';
import type { Cents } from './money.ts';
import { unpaidObligations, type Occurrence } from './obligations.ts';
import { budgetStatus, periodContaining, type LBudget, type Period, type PeriodType } from './periods.ts';

export interface PlannedExpense {
  id: string;
  name: string;
  amount_cents: Cents;
  date: CalendarDate;
  status: 'planned' | 'done' | 'cancelled';
  deleted_at?: string | null;
}

export interface SafeToSpendInput {
  ledger: Ledger;
  spendableAccounts: ReadonlySet<string>;
  today: CalendarDate;
  bufferCents: Cents;
  /** Computed occurrences covering at least [today − 60d, today + 60d]. */
  occurrences: readonly Occurrence[];
  budgets: readonly LBudget[];
  period: { type: PeriodType; anchor: CalendarDate | null };
  /** Category ids whose group is "essential" (their unspent budget is reserved). */
  essentialCategories: ReadonlySet<string>;
  planned: readonly PlannedExpense[];
  /** Reserve money I owe people (default true). */
  reserveIOwe?: boolean;
}

export interface SafeToSpendLine {
  kind: 'available' | 'buffer' | 'obligation' | 'planned' | 'budget' | 'i_owe';
  label: string;
  /** Signed contribution: available is +, everything else −. */
  cents: Cents;
  date?: CalendarDate;
  ref?: string;
}

export interface SafeToSpend {
  /** Can be negative ("over-committed"). */
  cents: Cents;
  /** Last day covered (inclusive): the day before the next expected income, or the period end. */
  horizonEnd: CalendarDate;
  /** The next expected income that ends the horizon, if any. */
  nextIncome: Occurrence | null;
  days: number;
  perDay: Cents;
  lines: SafeToSpendLine[];
  /** Plain-language assumptions shown under the breakdown. */
  assumptions: string[];
}

/**
 * Safe to spend until the next payday (conservative by design):
 *   spendable balance − buffer − unpaid bills due by then (incl. overdue) − planned purchases
 *   − unspent budgets of essential categories − money I owe.
 * Expected income and money owed to me are never counted.
 */
export function safeToSpend(i: SafeToSpendInput): SafeToSpend {
  const period = periodContaining(i.today, i.period.type, i.period.anchor);
  const nextIncome =
    i.occurrences
      .filter((o) => o.kind === 'income' && o.status !== 'paid' && o.status !== 'skipped' && o.due_date > i.today)
      .sort((a, b) => a.due_date.localeCompare(b.due_date))[0] ?? null;
  const horizonEnd = nextIncome ? addDays(nextIncome.due_date, -1) : period.end;
  const days = Math.max(1, daysBetween(i.today, horizonEnd) + 1);

  const lines: SafeToSpendLine[] = [];
  const available = balance(i.ledger.txns, i.spendableAccounts, i.today);
  lines.push({ kind: 'available', label: 'Available balance', cents: available });
  if (i.bufferCents > 0) lines.push({ kind: 'buffer', label: 'Emergency buffer', cents: -i.bufferCents });

  for (const o of unpaidObligations(i.occurrences, horizonEnd)) {
    lines.push({ kind: 'obligation', label: o.name, cents: -o.amount_cents, date: o.due_date, ref: o.key });
  }
  for (const p of i.planned) {
    if (p.deleted_at || p.status !== 'planned' || p.date > horizonEnd) continue;
    lines.push({ kind: 'planned', label: p.name, cents: -p.amount_cents, date: p.date, ref: p.id });
  }

  // Unspent essential budgets in the current period (only if the period overlaps the horizon).
  if (period.end >= i.today) {
    const spending = spendingByCategory(i.ledger, period.start, period.end);
    for (const s of budgetStatus(i.budgets, period, spending)) {
      if (!s.category_id || !i.essentialCategories.has(s.category_id) || s.remaining <= 0) continue;
      lines.push({ kind: 'budget', label: s.category_id, cents: -s.remaining, ref: s.category_id });
    }
  }

  if (i.reserveIOwe !== false) {
    for (const p of peopleBalances(i.ledger.ious, i.ledger.settlements).values()) {
      if (p.iOwe > 0) lines.push({ kind: 'i_owe', label: p.person_id, cents: -p.iOwe, ref: p.person_id });
    }
  }

  const cents = lines.reduce((s, l) => s + l.cents, 0);
  const assumptions = [
    nextIncome ? `Covers today until the day before your next expected pay (${nextIncome.name}).` : 'No expected pay is scheduled, so this covers the rest of the current budget period.',
    'Expected income is not counted until it arrives.',
    'Money friends owe you is not counted until they pay.',
    'Bills use their scheduled or estimated amounts.',
  ];
  return { cents, horizonEnd, nextIncome, days, perDay: cents > 0 ? Math.floor(cents / days) : 0, lines, assumptions };
}

/* ------------------------------------------------------------------ */
/* Summaries                                                           */
/* ------------------------------------------------------------------ */

export interface PeriodSummary {
  period: Period;
  spent: Cents;
  income: Cents;
  byCategory: { category_id: string; cents: Cents }[];
}

export function periodSummary(l: Ledger, period: Period): PeriodSummary {
  const by = spendingByCategory(l, period.start, period.end);
  const byCategory = [...by.entries()]
    .filter(([, c]) => c !== 0)
    .map(([category_id, cents]) => ({ category_id, cents }))
    .sort((a, b) => b.cents - a.cents);
  return { period, spent: byCategory.reduce((s, x) => s + x.cents, 0), income: totalIncome(l, period.start, period.end), byCategory };
}

/** Spending per week (Monday-start) for the last `weeks` weeks including the current one. */
export function weeklySpending(l: Ledger, today: CalendarDate, weeks = 8): { start: CalendarDate; end: CalendarDate; cents: Cents }[] {
  const current = periodContaining(today, 'weekly', null);
  const out: { start: CalendarDate; end: CalendarDate; cents: Cents }[] = [];
  for (let k = weeks - 1; k >= 0; k--) {
    const start = addDays(current.start, -7 * k);
    const end = addDays(start, 6);
    let cents = 0;
    for (const v of spendingByCategory(l, start, end).values()) cents += v;
    out.push({ start, end, cents });
  }
  return out;
}

/** Calendar month [first, last] containing `date`. */
export function monthOf(date: CalendarDate): Period {
  return periodContaining(date, 'monthly', null);
}

/** Most recent live transactions, newest first. */
export function recentTransactions<T extends { date: string; created_at?: string; deleted_at?: string | null }>(txns: readonly T[], n = 5): T[] {
  return live(txns)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || (b.created_at ?? '').localeCompare(a.created_at ?? ''))
    .slice(0, n);
}
