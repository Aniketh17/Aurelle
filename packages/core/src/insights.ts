/**
 * Insights (Phase 9). Every function returns its figures WITH their provenance: which records
 * were used and which assumptions were made, so the UI can always answer "how is this
 * calculated?" (gate: insights traceable to records or explicit assumptions).
 */
import { addDays, daysBetween, formatCalendarDate, type CalendarDate } from './dates.ts';
import { balance, live, peopleBalances, spendingByCategory, totalIncome, type LIou, type LSettlement, type Ledger } from './ledger.ts';
import { iouOutstanding } from './ledger.ts';
import type { Cents } from './money.ts';
import type { Occurrence } from './obligations.ts';
import { periodContaining, type Period } from './periods.ts';
import type { PlannedExpense, SafeToSpend } from './dashboard.ts';

export interface Traced<T> {
  value: T;
  /** Plain-language description of the records used. */
  sources: string[];
  assumptions: string[];
}

/** '1 expense', '2 expenses', '3 entries'; pass the plural explicitly for phrases. */
const fmtCount = (n: number, one: string, many?: string) => `${n} ${n === 1 ? one : (many ?? (one.endsWith('y') ? `${one.slice(0, -1)}ies` : `${one}s`))}`;
const d = (x: CalendarDate) => formatCalendarDate(x);

function spendingRecordCount(l: Ledger, from: CalendarDate, to: CalendarDate) {
  const txns = live(l.txns).filter((t) => (t.kind === 'expense' || t.kind === 'refund') && t.date >= from && t.date <= to).length;
  const ious = live(l.ious).filter((i) => i.direction === 'i_owe' && i.date >= from && i.date <= to).length;
  return { txns, ious };
}

/* ------------------------------------------------------------------ */
/* Period comparison                                                   */
/* ------------------------------------------------------------------ */

export interface CategoryDelta {
  category_id: string;
  current: Cents;
  previous: Cents;
  delta: Cents;
}

export function comparePeriods(l: Ledger, current: Period, previous: Period): Traced<{ current: Cents; previous: Cents; byCategory: CategoryDelta[] }> {
  const cur = spendingByCategory(l, current.start, current.end);
  const prev = spendingByCategory(l, previous.start, previous.end);
  const ids = new Set([...cur.keys(), ...prev.keys()]);
  const byCategory = [...ids]
    .map((id) => ({ category_id: id, current: cur.get(id) ?? 0, previous: prev.get(id) ?? 0, delta: (cur.get(id) ?? 0) - (prev.get(id) ?? 0) }))
    .filter((x) => x.current || x.previous)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const sum = (m: Map<string, Cents>) => [...m.values()].reduce((s, v) => s + v, 0);
  const a = spendingRecordCount(l, current.start, current.end);
  const b = spendingRecordCount(l, previous.start, previous.end);
  return {
    value: { current: sum(cur), previous: sum(prev), byCategory },
    sources: [
      `This period ${d(current.start)} – ${d(current.end)}: ${fmtCount(a.txns, 'expense or refund', 'expenses and refunds')}, ${fmtCount(a.ious, 'share someone else paid', 'shares someone else paid')}`,
      `Previous period ${d(previous.start)} – ${d(previous.end)}: ${fmtCount(b.txns, 'expense or refund', 'expenses and refunds')}, ${fmtCount(b.ious, 'share someone else paid', 'shares someone else paid')}`,
    ],
    assumptions: ['Spending counts your share only; transfers, repayments and balance adjustments are excluded.', 'The current period may not be over yet.'],
  };
}

/* ------------------------------------------------------------------ */
/* Monthly trend                                                       */
/* ------------------------------------------------------------------ */

export function monthlyTrend(l: Ledger, today: CalendarDate, months = 6): Traced<{ month: Period; spent: Cents; income: Cents }[]> {
  const out: { month: Period; spent: Cents; income: Cents }[] = [];
  let m = periodContaining(today, 'monthly', null);
  for (let k = 0; k < months; k++) {
    let spent = 0;
    for (const v of spendingByCategory(l, m.start, m.end).values()) spent += v;
    out.unshift({ month: m, spent, income: totalIncome(l, m.start, m.end) });
    m = periodContaining(addDays(m.start, -1), 'monthly', null);
  }
  const first = out[0]!.month.start;
  const n = spendingRecordCount(l, first, today);
  return {
    value: out,
    sources: [`${fmtCount(n.txns, 'expense or refund', 'expenses and refunds')} and ${fmtCount(live(l.txns).filter((t) => t.kind === 'income' && t.date >= first).length, 'income entry')} since ${d(first)}`],
    assumptions: ['Months are calendar months. The current month is still in progress.'],
  };
}

/* ------------------------------------------------------------------ */
/* Groceries                                                           */
/* ------------------------------------------------------------------ */

export function categoryWeekly(l: Ledger, categoryId: string, today: CalendarDate, weeks = 8): Traced<{ weeks: { start: CalendarDate; cents: Cents }[]; average: Cents }> {
  const cur = periodContaining(today, 'weekly', null);
  const out: { start: CalendarDate; cents: Cents }[] = [];
  for (let k = weeks - 1; k >= 0; k--) {
    const start = addDays(cur.start, -7 * k);
    out.push({ start, cents: spendingByCategory(l, start, addDays(start, 6)).get(categoryId) ?? 0 });
  }
  const complete = out.slice(0, -1);
  const average = complete.length ? Math.round(complete.reduce((s, w) => s + w.cents, 0) / complete.length) : 0;
  return {
    value: { weeks: out, average },
    sources: [`Your “${categoryId}” spending, week by week (Mon–Sun), last ${weeks} weeks`],
    assumptions: ['The average excludes the current, unfinished week.'],
  };
}

/* ------------------------------------------------------------------ */
/* Balance projection                                                  */
/* ------------------------------------------------------------------ */

export interface ProjectionPoint {
  date: CalendarDate;
  balance: Cents;
  kind: 'actual' | 'forecast';
}

/**
 * Day-by-day balance from today to `until`: scheduled bills out, expected income in, planned
 * purchases out, and an everyday-spending allowance per day (your recent average, unless given).
 * Today's figure is actual; every later point is a forecast.
 */
export function projectBalance(
  l: Ledger,
  opts: {
    spendable: ReadonlySet<string>;
    today: CalendarDate;
    until: CalendarDate;
    occurrences: readonly Occurrence[];
    planned: readonly PlannedExpense[];
    /** Everyday (unscheduled) spending per day; default = average of the last 28 days excluding scheduled payments. */
    dailyEveryday?: Cents;
  },
): Traced<{ points: ProjectionPoint[]; end: Cents; lowest: ProjectionPoint; dailyEveryday: Cents }> {
  const start = balance(l.txns, opts.spendable, opts.today);
  let daily = opts.dailyEveryday;
  if (daily === undefined) {
    const from = addDays(opts.today, -28);
    const scheduledTxns = new Set(opts.occurrences.filter((o) => o.transaction_id).map((o) => o.transaction_id));
    let everyday = 0;
    for (const t of live(l.txns)) {
      if (t.kind !== 'expense' || t.date < from || t.date > opts.today || scheduledTxns.has(t.id) || !opts.spendable.has(t.account_id)) continue;
      everyday += -t.amount_cents;
    }
    daily = Math.round(everyday / 28);
  }
  const points: ProjectionPoint[] = [{ date: opts.today, balance: start, kind: 'actual' }];
  let bal = start;
  const bills = opts.occurrences.filter((o) => o.status !== 'paid' && o.status !== 'skipped');
  let billCount = 0;
  let incomeCount = 0;
  for (let d = addDays(opts.today, 1); d <= opts.until; d = addDays(d, 1)) {
    for (const o of bills) {
      if (o.due_date !== d) continue;
      if (o.kind === 'income') {
        bal += o.amount_cents;
        incomeCount++;
      } else {
        bal -= o.amount_cents;
        billCount++;
      }
    }
    for (const p of opts.planned) if (!p.deleted_at && p.status === 'planned' && p.date === d) bal -= p.amount_cents;
    bal -= daily;
    points.push({ date: d, balance: bal, kind: 'forecast' });
  }
  // Overdue bills are assumed paid tomorrow.
  const overdue = bills.filter((o) => o.kind === 'expense' && o.due_date <= opts.today);
  if (overdue.length && points.length > 1) {
    const extra = overdue.reduce((s, o) => s + o.amount_cents, 0);
    for (let k = 1; k < points.length; k++) points[k]!.balance -= extra;
  }
  const lowest = points.reduce((a, b) => (b.balance < a.balance ? b : a));
  return {
    value: { points, end: points.at(-1)!.balance, lowest, dailyEveryday: daily },
    sources: [
      `Actual balance today on your spending accounts`,
      `${fmtCount(billCount + overdue.length, 'scheduled bill')} and ${fmtCount(incomeCount, 'expected pay day')} up to ${d(opts.until)}`,
      `${fmtCount(opts.planned.filter((p) => !p.deleted_at && p.status === 'planned' && p.date > opts.today && p.date <= opts.until).length, 'planned purchase')}`,
    ],
    assumptions: [
      `Everyday spending continues at about ${(daily / 100).toFixed(2)} a day (${opts.dailyEveryday === undefined ? 'your last 28 days, excluding scheduled bills' : 'given'}).`,
      'Bills are paid on their due dates at their scheduled or estimated amounts; overdue bills are paid now.',
      'Expected income arrives on time and in full — this is a forecast, not money you have.',
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Affordability                                                       */
/* ------------------------------------------------------------------ */

export type AffordVerdict = 'comfortable' | 'tight' | 'not-now';

export function affordability(amount: Cents, sts: SafeToSpend): Traced<{ verdict: AffordVerdict; leftAfter: Cents; perDayAfter: Cents }> {
  const leftAfter = sts.cents - amount;
  const perDayAfter = leftAfter > 0 ? Math.floor(leftAfter / sts.days) : 0;
  const verdict: AffordVerdict = amount <= 0 ? 'comfortable' : leftAfter < 0 ? 'not-now' : amount <= sts.cents / 2 ? 'comfortable' : 'tight';
  return {
    value: { verdict, leftAfter, perDayAfter },
    sources: [`Safe to spend until ${d(sts.horizonEnd)} (see its breakdown on Today)`],
    assumptions: ['Comfortable = it uses no more than half of what’s safe to spend; tight = it fits but leaves less than half; not now = it would dip into bills, budgets or your buffer.', ...sts.assumptions],
  };
}

/** Weekly allowance until payday: safe-to-spend spread across the remaining weeks. */
export function weeklySurvival(sts: SafeToSpend): Traced<Cents> {
  const weeks = Math.max(1, sts.days / 7);
  return {
    value: sts.cents > 0 ? Math.floor(sts.cents / weeks) : 0,
    sources: [`Safe to spend until ${d(sts.horizonEnd)}`],
    assumptions: [`Spread evenly over ${sts.days} days (${weeks.toFixed(1)} weeks).`],
  };
}

/* ------------------------------------------------------------------ */
/* Reimbursements                                                      */
/* ------------------------------------------------------------------ */

export function reimbursementSummary(ious: readonly LIou[], settlements: readonly LSettlement[], today: CalendarDate): Traced<{ owedToMe: Cents; iOwe: Cents; oldestOwedDays: number | null; people: number }> {
  const pb = [...peopleBalances(ious, settlements).values()];
  const open = live(ious).filter((i) => i.direction === 'owed_to_me' && iouOutstanding(i, settlements) > 0);
  const oldest = open.map((i) => i.date).sort()[0];
  return {
    value: {
      owedToMe: pb.reduce((s, p) => s + p.owedToMe, 0),
      iOwe: pb.reduce((s, p) => s + p.iOwe, 0),
      oldestOwedDays: oldest ? daysBetween(oldest, today) : null,
      people: pb.filter((p) => p.net !== 0).length,
    },
    sources: [`${fmtCount(live(ious).length, 'shared cost')} and ${fmtCount(live(settlements).length, 'repayment')}`],
    assumptions: ['Repayments are matched to the oldest shares first.'],
  };
}
