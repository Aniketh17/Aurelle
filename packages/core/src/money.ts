/**
 * Money primitives. All amounts are integer cents (D-001). Never use floats for money.
 */

/** An integer number of cents. Positive or negative. */
export type Cents = number;

/** Largest absolute amount accepted anywhere in AURELLE: $10,000,000.00. */
export const MAX_ABS_CENTS = 1_000_000_000;

export function isCents(value: unknown): value is Cents {
  return typeof value === 'number' && Number.isSafeInteger(value) && Math.abs(value) <= MAX_ABS_CENTS;
}

export function assertCents(value: unknown, label = 'amount'): asserts value is Cents {
  if (!isCents(value)) {
    throw new RangeError(`${label} must be an integer number of cents within ±${MAX_ABS_CENTS}`);
  }
}

/**
 * Parse user input such as "12", "12.5", "$1,284.60", "-3.20" or "(4.00)" into cents.
 * Returns null for anything ambiguous: more than two decimal places, stray characters, empty input.
 */
export function parseMoney(input: string): Cents | null {
  let s = input.trim();
  if (s === '') return null;

  let negative = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  if (s.startsWith('-') || s.startsWith('−')) {
    negative = !negative;
    s = s.slice(1).trim();
  }
  s = s.replace(/^(NZ)?\$/i, '').trim();
  // Thousands separators are only valid in groups of three.
  if (s.includes(',')) {
    if (!/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) return null;
    s = s.replace(/,/g, '');
  }
  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(s);
  if (!match) return null;
  const [, whole = '', fraction = ''] = match;
  if (whole === '' && fraction === '') return null;

  const cents = Number(whole || '0') * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents > MAX_ABS_CENTS) return null;
  return negative && cents !== 0 ? -cents : cents;
}

export interface MoneyParts {
  sign: '' | '-' | '+';
  symbol: string;
  /** Whole units with group separators, e.g. "1,284". */
  whole: string;
  /** Always two digits, e.g. "60". */
  fraction: string;
}

export interface FormatOptions {
  currency?: string;
  locale?: string;
  /** "auto": minus only; "always": explicit + for positive; "never": absolute value. */
  signDisplay?: 'auto' | 'always' | 'never';
}

/** Split cents into display parts so the UI can typeset the symbol and cents separately. */
export function moneyParts(cents: Cents, options: FormatOptions = {}): MoneyParts {
  assertCents(cents);
  const { currency = 'NZD', locale = 'en-NZ', signDisplay = 'auto' } = options;
  const abs = Math.abs(cents);
  const whole = Math.trunc(abs / 100);
  const fraction = String(abs % 100).padStart(2, '0');
  const symbol = currencySymbol(currency, locale);
  let sign: MoneyParts['sign'] = '';
  if (signDisplay !== 'never') {
    if (cents < 0) sign = '-';
    else if (cents > 0 && signDisplay === 'always') sign = '+';
  }
  return { sign, symbol, whole: new Intl.NumberFormat(locale).format(whole), fraction };
}

/** "$1,284.60", "-$3.20" (or "−$3.20" with typographic minus when `typographic` is set). */
export function formatMoney(cents: Cents, options: FormatOptions & { typographic?: boolean } = {}): string {
  const p = moneyParts(cents, options);
  const sign = p.sign === '-' && options.typographic ? '−' : p.sign;
  return `${sign}${p.symbol}${p.whole}.${p.fraction}`;
}

function currencySymbol(currency: string, locale: string): string {
  const part = new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' })
    .formatToParts(0)
    .find((x) => x.type === 'currency');
  return part?.value ?? currency;
}

/**
 * Split `total` cents into `parts` near-equal integer shares that sum exactly to `total`.
 * Remainder cents go to the earliest shares (index 0 = "mine", rule §3.9).
 */
export function splitEvenly(total: Cents, parts: number): Cents[] {
  assertCents(total, 'total');
  if (!Number.isInteger(parts) || parts < 1) throw new RangeError('parts must be a positive integer');
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const base = Math.floor(abs / parts);
  const remainder = abs - base * parts;
  return Array.from({ length: parts }, (_, i) => sign * (base + (i < remainder ? 1 : 0)) || 0);
}

export function sumCents(values: readonly Cents[]): Cents {
  let total = 0;
  for (const v of values) {
    assertCents(v);
    total += v;
  }
  return total;
}
