import { describe, expect, it } from 'vitest';
import { formatMoney, isCents, moneyParts, parseMoney, splitEvenly, sumCents } from './money.ts';

describe('parseMoney', () => {
  it.each([
    ['12', 1200],
    ['12.5', 1250],
    ['12.50', 1250],
    ['.5', 50],
    ['0.05', 5],
    ['$1,284.60', 128460],
    ['NZ$20', 2000],
    ['-3.20', -320],
    ['(4.00)', -400],
    ['  7  ', 700],
    ['1,000,000', 100000000],
    ['0', 0],
    ['-0', 0],
  ])('parses %s → %i cents', (input, expected) => {
    expect(parseMoney(input)).toBe(expected);
  });

  it.each(['', ' ', 'abc', '1.234', '12.3.4', '1,23', '12,34.00', '$', '.', '1e3', '--4', '100000000.01'])(
    'rejects %j',
    (input) => {
      expect(parseMoney(input)).toBeNull();
    },
  );
});

describe('formatMoney / moneyParts', () => {
  it('formats NZD in en-NZ', () => {
    expect(formatMoney(128460)).toBe('$1,284.60');
    expect(formatMoney(5)).toBe('$0.05');
    expect(formatMoney(0)).toBe('$0.00');
    expect(formatMoney(-320)).toBe('-$3.20');
    expect(formatMoney(-320, { typographic: true })).toBe('−$3.20');
    expect(formatMoney(2000, { signDisplay: 'always' })).toBe('+$20.00');
    expect(formatMoney(-2000, { signDisplay: 'never' })).toBe('$20.00');
  });

  it('exposes typographic parts', () => {
    expect(moneyParts(52901)).toEqual({ sign: '', symbol: '$', whole: '529', fraction: '01' });
    expect(moneyParts(-123456789)).toEqual({ sign: '-', symbol: '$', whole: '1,234,567', fraction: '89' });
  });

  it('refuses non-integer money', () => {
    expect(() => formatMoney(12.5)).toThrow(RangeError);
    expect(isCents(0.1 + 0.2)).toBe(false);
  });
});

describe('splitEvenly', () => {
  it('splits the brief example $60 three ways', () => {
    expect(splitEvenly(6000, 3)).toEqual([2000, 2000, 2000]);
  });

  it('gives remainder cents to the first share (mine)', () => {
    expect(splitEvenly(1000, 3)).toEqual([334, 333, 333]);
    expect(splitEvenly(1001, 3)).toEqual([334, 334, 333]);
  });

  it('always sums exactly to the total, including negatives', () => {
    for (const total of [1, 99, 1000, 12345, -1000, -7]) {
      for (const parts of [1, 2, 3, 4, 7]) {
        expect(sumCents(splitEvenly(total, parts))).toBe(total);
      }
    }
  });

  it('rejects invalid part counts', () => {
    expect(() => splitEvenly(100, 0)).toThrow();
    expect(() => splitEvenly(100, 1.5)).toThrow();
  });
});
