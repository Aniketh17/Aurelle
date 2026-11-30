import { addDays, daysBetween, type CalendarDate } from './dates.ts';
import type { Cents } from './money.ts';
import { nthOccurrence } from './recurrence.ts';

export type PeriodType = 'weekly' | 'fortnightly' | 'monthly';

export interface Period {
  start: CalendarDate;
  /** inclusive */
  end: CalendarDate;
}

/**
 * The budget period containing `date`. Periods repeat from `anchor` (e.g. payday) in both
 * directions. Without an anchor: weeks start Monday 5 Jan 2026, months on the 1st.
 */
export function periodContaining(date: CalendarDate, type: PeriodType, anchor?: CalendarDate | null): Period {
  if (type === 'weekly' || type === 'fortnightly') {
    const len = type === 'weekly' ? 7 : 14;
    const a = anchor ?? '2026-01-05';
    const k = Math.floor(daysBetween(a, date) / len);
    const start = addDays(a, k * len);
    return { start, end: addDays(start, len - 1) };
  }
  const a = anchor ?? '2026-01-01';
  const r = { frequency: 'monthly' as const, anchor_date: a };
  // Estimate the month offset, then correct by stepping.
  const [ay, am] = a.split('-').map(Number) as [number, number];
  const [dy, dm] = date.split('-').map(Number) as [number, number];
  let n = (dy - ay) * 12 + (dm - am);
  while (nthOccurrence(r, n) > date) n--;
  while (nthOccurrence(r, n + 1) <= date) n++;
  return { start: nthOccurrence(r, n), end: addDays(nthOccurrence(r, n + 1), -1) };
}

export function nextPeriod(p: Period, type: PeriodType, anchor?: CalendarDate | null): Period {
  return periodContaining(addDays(p.end, 1), type, anchor);
}

export function daysLeft(p: Period, today: CalendarDate): number {
  return Math.max(0, daysBetween(today, p.end) + 1);
}

/* ------------------------------------------------------------------ */
/* Budgets (§3.7)                                                      */
/* ------------------------------------------------------------------ */

export interface LBudget {
  id: string;
  category_id: string | null;
  period_type: PeriodType;
  amount_cents: Cents;
  effective_from: CalendarDate;
  deleted_at?: string | null;
}

/** The budget version in force for each category during a period (latest effective_from ≤ period end). */
export function budgetsInForce(budgets: readonly LBudget[], period: Period): Map<string | null, LBudget> {
  const out = new Map<string | null, LBudget>();
  for (const b of budgets) {
    if (b.deleted_at || b.effective_from > period.end) continue;
    const cur = out.get(b.category_id);
    if (!cur || b.effective_from > cur.effective_from || (b.effective_from === cur.effective_from && b.id > cur.id)) out.set(b.category_id, b);
  }
  // A zero amount is how a budget is removed going forward.
  for (const [k, b] of out) if (b.amount_cents <= 0) out.delete(k);
  return out;
}

export interface BudgetStatus {
  category_id: string | null;
  budget: Cents;
  spent: Cents;
  remaining: Cents;
  /** 0..∞ fraction used */
  used: number;
  state: 'ok' | 'warn' | 'over';
}

export function budgetStatus(
  budgets: readonly LBudget[],
  period: Period,
  spending: ReadonlyMap<string, Cents>,
  warnAtPct = 80,
): BudgetStatus[] {
  const out: BudgetStatus[] = [];
  const totalSpent = [...spending.values()].reduce((a, b) => a + b, 0);
  for (const b of budgetsInForce(budgets, period).values()) {
    const spent = b.category_id === null ? totalSpent : (spending.get(b.category_id) ?? 0);
    const used = spent / b.amount_cents;
    out.push({
      category_id: b.category_id,
      budget: b.amount_cents,
      spent,
      remaining: b.amount_cents - spent,
      used,
      state: spent > b.amount_cents ? 'over' : used * 100 >= warnAtPct ? 'warn' : 'ok',
    });
  }
  return out;
}
