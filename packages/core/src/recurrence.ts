import { addDays, daysBetween, daysInMonth, isCalendarDate, type CalendarDate } from './dates.ts';

/**
 * Recurrence for schedules (D-004). Pure date arithmetic on calendar dates — no time zones,
 * no DST. A schedule's anchor_date is its first expected occurrence.
 */
export interface Recurrence {
  frequency: 'weekly' | 'fortnightly' | 'monthly' | 'yearly';
  interval_count?: number;
  anchor_date: CalendarDate;
  /** same_day: the anchor's day, clamped to short months. last_day: always the month's last day. */
  month_day_rule?: 'same_day' | 'last_day';
  end_date?: CalendarDate | null;
}

function parts(d: CalendarDate): [number, number, number] {
  return d.split('-').map(Number) as [number, number, number];
}

function fmt(y: number, m: number, d: number): CalendarDate {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** The n-th occurrence (n = 0 is the anchor). */
export function nthOccurrence(r: Recurrence, n: number): CalendarDate {
  const k = r.interval_count ?? 1;
  switch (r.frequency) {
    case 'weekly':
      return addDays(r.anchor_date, 7 * k * n);
    case 'fortnightly':
      return addDays(r.anchor_date, 14 * k * n);
    case 'monthly':
    case 'yearly': {
      const [y, m, d] = parts(r.anchor_date);
      const months = (r.frequency === 'monthly' ? 1 : 12) * k * n;
      const total = (m - 1) + months;
      const yy = y + Math.floor(total / 12);
      const mm = (((total % 12) + 12) % 12) + 1;
      const dim = daysInMonth(yy, mm);
      const day = r.month_day_rule === 'last_day' ? dim : Math.min(d, dim);
      return fmt(yy, mm, day);
    }
  }
}

/** All occurrences with from ≤ date ≤ to (inclusive), in order. */
export function occurrencesBetween(r: Recurrence, from: CalendarDate, to: CalendarDate): CalendarDate[] {
  if (!isCalendarDate(from) || !isCalendarDate(to)) throw new RangeError('invalid range');
  const out: CalendarDate[] = [];
  if (to < r.anchor_date) return out;
  // Jump close to `from` for fixed-length periods; monthly/yearly step from an estimate.
  let n = 0;
  const step = r.frequency === 'weekly' ? 7 : r.frequency === 'fortnightly' ? 14 : r.frequency === 'monthly' ? 28 : 365;
  if (from > r.anchor_date) n = Math.max(0, Math.floor(daysBetween(r.anchor_date, from) / (step * (r.interval_count ?? 1))) - 1);
  for (let guard = 0; guard < 10_000; guard++, n++) {
    const d = nthOccurrence(r, n);
    if (r.end_date && d > r.end_date) break;
    if (d > to) break;
    if (d >= from) out.push(d);
  }
  return out;
}

/** First occurrence on or after `date`, or null if the schedule has ended. */
export function nextOccurrence(r: Recurrence, date: CalendarDate): CalendarDate | null {
  const horizon = addDays(date, 400 * (r.interval_count ?? 1) + 400);
  return occurrencesBetween(r, date, horizon)[0] ?? null;
}
