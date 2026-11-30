import { daysBetween, type CalendarDate } from './dates.ts';
import type { Cents } from './money.ts';
import { occurrencesBetween, type Recurrence } from './recurrence.ts';

/**
 * Scheduled obligations & expected income (D-004). Occurrences are computed, never stored;
 * only those the user acted on have a state row. Nothing here creates transactions.
 */
export interface LSchedule extends Recurrence {
  id: string;
  name: string;
  kind: 'expense' | 'income';
  amount_cents: Cents;
  amount_is_estimate: 0 | 1 | boolean;
  category_id: string | null;
  account_id: string | null;
  active: 0 | 1 | boolean;
  deleted_at?: string | null;
}

export interface LOccurrenceState {
  id: string;
  schedule_id: string;
  due_date: CalendarDate;
  /** pending: no decision yet, but may carry a known amount (e.g. from a bill). */
  status: 'pending' | 'paid' | 'skipped';
  expected_amount_cents: Cents | null;
  transaction_id: string | null;
  deleted_at?: string | null;
}

export type OccurrenceStatus = 'upcoming' | 'due' | 'overdue' | 'paid' | 'skipped';

export interface Occurrence {
  key: string;
  schedule_id: string;
  name: string;
  kind: 'expense' | 'income';
  due_date: CalendarDate;
  amount_cents: Cents;
  estimate: boolean;
  category_id: string | null;
  account_id: string | null;
  status: OccurrenceStatus;
  transaction_id: string | null;
}

export function occurrences(
  schedules: readonly LSchedule[],
  states: readonly LOccurrenceState[],
  from: CalendarDate,
  to: CalendarDate,
  today: CalendarDate,
): Occurrence[] {
  const stateOf = new Map(states.filter((s) => !s.deleted_at).map((s) => [`${s.schedule_id}:${s.due_date}`, s]));
  const out: Occurrence[] = [];
  for (const s of schedules) {
    if (s.deleted_at || !s.active) continue;
    for (const d of occurrencesBetween(s, from, to)) {
      const key = `${s.id}:${d}`;
      const st = stateOf.get(key);
      const status: OccurrenceStatus =
        st && st.status !== 'pending' ? st.status : d < today ? 'overdue' : d === today ? 'due' : 'upcoming';
      const override = st?.expected_amount_cents ?? null;
      out.push({
        key,
        schedule_id: s.id,
        name: s.name,
        kind: s.kind,
        due_date: d,
        amount_cents: override ?? s.amount_cents,
        estimate: override === null && !!s.amount_is_estimate,
        category_id: s.category_id,
        account_id: s.account_id,
        status,
        transaction_id: st?.transaction_id ?? null,
      });
    }
  }
  return out.sort((a, b) => a.due_date.localeCompare(b.due_date) || a.name.localeCompare(b.name));
}

/** Unpaid expense occurrences with due_date ≤ until (includes overdue) — what safe-to-spend must reserve. */
export function unpaidObligations(occ: readonly Occurrence[], until: CalendarDate): Occurrence[] {
  return occ.filter((o) => o.kind === 'expense' && (o.status === 'upcoming' || o.status === 'due' || o.status === 'overdue') && o.due_date <= until);
}

/**
 * Is a newly recorded expense probably this bill? Same category, within 5 days, amount within
 * 10% (35% for estimated bills). Returns the closest unpaid candidate, or null. The UI asks
 * before linking — nothing is linked silently.
 */
export function matchOccurrence(
  expense: { category_id: string | null; amount_cents: Cents; date: CalendarDate; kind?: 'expense' | 'income' },
  occ: readonly Occurrence[],
): Occurrence | null {
  let best: Occurrence | null = null;
  let bestScore = Infinity;
  const kind = expense.kind ?? 'expense';
  for (const o of occ) {
    if (o.kind !== kind || o.status === 'paid' || o.status === 'skipped') continue;
    if (!expense.category_id || o.category_id !== expense.category_id) continue;
    const dd = Math.abs(daysBetween(o.due_date, expense.date));
    if (dd > 5) continue;
    const tol = o.estimate ? 0.35 : 0.1;
    const diff = Math.abs(expense.amount_cents - o.amount_cents) / o.amount_cents;
    if (diff > tol) continue;
    const score = dd + diff * 10;
    if (score < bestScore) {
      best = o;
      bestScore = score;
    }
  }
  return best;
}
