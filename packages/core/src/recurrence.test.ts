import { describe, expect, it } from 'vitest';
import { nextOccurrence, nthOccurrence, occurrencesBetween, type Recurrence } from './recurrence.ts';

describe('recurrence', () => {
  it('weekly rent on Fridays', () => {
    const rent: Recurrence = { frequency: 'weekly', anchor_date: '2026-12-04' };
    expect(occurrencesBetween(rent, '2026-12-01', '2026-12-31')).toEqual(['2026-12-04', '2026-12-11', '2026-12-18', '2026-12-25']);
  });

  it('fortnightly pay crosses the year boundary', () => {
    const pay: Recurrence = { frequency: 'fortnightly', anchor_date: '2026-12-10' };
    expect(occurrencesBetween(pay, '2026-12-01', '2027-01-31')).toEqual(['2026-12-10', '2026-12-24', '2027-01-07', '2027-01-21']);
  });

  it('monthly on the 31st clamps short months (same_day) without drifting', () => {
    const r: Recurrence = { frequency: 'monthly', anchor_date: '2027-01-31' };
    expect([0, 1, 2, 3].map((n) => nthOccurrence(r, n))).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  });

  it('last_day rule always lands on month end', () => {
    const r: Recurrence = { frequency: 'monthly', anchor_date: '2027-04-30', month_day_rule: 'last_day' };
    expect([0, 1, 2].map((n) => nthOccurrence(r, n))).toEqual(['2027-04-30', '2027-05-31', '2027-06-30']);
  });

  it('monthly on the 29th handles February in leap and common years', () => {
    const r: Recurrence = { frequency: 'monthly', anchor_date: '2027-01-29' };
    expect(nthOccurrence(r, 1)).toBe('2027-02-28');
    const leap: Recurrence = { frequency: 'monthly', anchor_date: '2028-01-29' };
    expect(nthOccurrence(leap, 1)).toBe('2028-02-29');
    expect(nthOccurrence(r, 2)).toBe('2027-03-29');
  });

  it('yearly on 29 Feb falls back to 28 Feb in common years', () => {
    const r: Recurrence = { frequency: 'yearly', anchor_date: '2028-02-29' };
    expect([0, 1, 4].map((n) => nthOccurrence(r, n))).toEqual(['2028-02-29', '2029-02-28', '2032-02-29']);
  });

  it('never produces occurrences before the anchor', () => {
    const r: Recurrence = { frequency: 'weekly', anchor_date: '2026-12-04' };
    expect(occurrencesBetween(r, '2026-11-01', '2026-12-03')).toEqual([]);
    expect(nextOccurrence(r, '2026-11-01')).toBe('2026-12-04');
  });

  it('finds the next occurrence far in the future efficiently', () => {
    const r: Recurrence = { frequency: 'weekly', anchor_date: '2026-12-04' };
    expect(nextOccurrence(r, '2030-06-01')).toBe('2030-06-07');
    expect(nextOccurrence(r, '2026-12-04')).toBe('2026-12-04');
  });

  it('respects end dates and intervals', () => {
    const r: Recurrence = { frequency: 'monthly', anchor_date: '2026-12-15', interval_count: 3, end_date: '2027-07-01' };
    expect(occurrencesBetween(r, '2026-01-01', '2028-01-01')).toEqual(['2026-12-15', '2027-03-15', '2027-06-15']);
    expect(nextOccurrence(r, '2027-06-16')).toBeNull();
  });
});
