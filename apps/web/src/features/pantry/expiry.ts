import { daysBetween, formatCalendarDate } from '@aurelle/core';

/** Human label for a lot's expiry date, with an urgency tone. */
export function expiryLabel(expires: string | null, today: string): { text: string; tone: 'critical' | 'attention' | 'muted' } | null {
  if (!expires) return null;
  const n = daysBetween(today, expires);
  if (n < 0) return { text: `Expired ${formatCalendarDate(expires)}`, tone: 'critical' };
  if (n === 0) return { text: 'Expires today', tone: 'critical' };
  if (n === 1) return { text: 'Expires tomorrow', tone: 'attention' };
  if (n <= 3) return { text: `Expires in ${n} days`, tone: 'attention' };
  return { text: `Use by ${formatCalendarDate(expires)}`, tone: 'muted' };
}
