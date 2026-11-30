import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, formatCalendarDate, isCalendarDate, partOfDay, todayIn, weekday } from './dates.ts';

describe('calendar dates', () => {
  it('validates real dates only', () => {
    expect(isCalendarDate('2026-12-01')).toBe(true);
    expect(isCalendarDate('2028-02-29')).toBe(true);
    expect(isCalendarDate('2026-02-29')).toBe(false);
    expect(isCalendarDate('2026-13-01')).toBe(false);
    expect(isCalendarDate('2026-1-01')).toBe(false);
    expect(isCalendarDate(20261201)).toBe(false);
  });

  it('adds days across month, year and leap boundaries', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('is unaffected by NZ daylight saving changes', () => {
    // NZDT ends 5 Apr 2026 and begins 27 Sep 2026.
    expect(addDays('2026-04-04', 1)).toBe('2026-04-05');
    expect(addDays('2026-09-26', 2)).toBe('2026-09-28');
    expect(daysBetween('2026-09-01', '2026-10-01')).toBe(30);
  });

  it('knows the weekday', () => {
    expect(weekday('2026-12-01')).toBe(2); // Tuesday
    expect(weekday('2026-11-30')).toBe(1); // Monday
  });

  it('computes today in Auckland, not UTC', () => {
    // 11:30 UTC on 30 Nov = 00:30 NZDT on 1 Dec.
    const now = new Date('2026-11-30T11:30:00Z');
    expect(todayIn('Pacific/Auckland', now)).toBe('2026-12-01');
    expect(todayIn('UTC', now)).toBe('2026-11-30');
  });

  it('formats in en-NZ style', () => {
    expect(formatCalendarDate('2026-12-01')).toBe('Tue 1 Dec');
    expect(formatCalendarDate('2026-12-01', 'long')).toBe('Tuesday 1 December 2026');
  });

  it('derives part of day in the given zone', () => {
    expect(partOfDay('Pacific/Auckland', new Date('2026-11-30T20:00:00Z'))).toBe('morning'); // 09:00 NZDT
    expect(partOfDay('Pacific/Auckland', new Date('2026-12-01T02:00:00Z'))).toBe('afternoon'); // 15:00
    expect(partOfDay('Pacific/Auckland', new Date('2026-12-01T07:00:00Z'))).toBe('evening'); // 20:00
  });
});
