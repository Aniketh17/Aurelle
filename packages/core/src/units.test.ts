import { describe, expect, it } from 'vitest';
import { convert, formatQty, parseQuantity, toBase, unitPrice } from './units.ts';

describe('units', () => {
  it('converts within a dimension and refuses across', () => {
    expect(convert(1.5, 'kg', 'g')).toBe(1500);
    expect(convert(750, 'ml', 'l')).toBe(0.75);
    expect(() => convert(1, 'kg', 'l')).toThrow();
    expect(() => convert(1, 'each', 'g')).toThrow();
  });

  it('avoids float noise', () => {
    expect(toBase(0.1 + 0.2, 'kg')).toBe(300);
    expect(convert(0.3, 'l', 'ml')).toBe(300);
  });

  it('formats friendly quantities', () => {
    expect(formatQty(1400, 'g')).toBe('1.4 kg');
    expect(formatQty(120, 'g')).toBe('120 g');
    expect(formatQty(2, 'l')).toBe('2 L');
    expect(formatQty(0.5, 'l')).toBe('500 ml');
    expect(formatQty(8, 'each')).toBe('×8');
  });

  it('parses pack sizes as printed', () => {
    expect(parseQuantity('2L')).toEqual({ qty: 2, unit: 'l' });
    expect(parseQuantity('Anchor Blue Milk 2 litre')).toEqual({ qty: 2, unit: 'l' });
    expect(parseQuantity('1,5 kg')).toEqual({ qty: 1.5, unit: 'kg' });
    expect(parseQuantity('500g')).toEqual({ qty: 500, unit: 'g' });
    expect(parseQuantity('6 x 330ml')).toEqual({ qty: 1980, unit: 'ml' });
    expect(parseQuantity('12 pack')).toEqual({ qty: 12, unit: 'each' });
    expect(parseQuantity('750 mL')).toEqual({ qty: 750, unit: 'ml' });
    expect(parseQuantity('big bag')).toBeNull();
    expect(parseQuantity(null)).toBeNull();
  });

  it('computes comparable unit prices', () => {
    expect(unitPrice(450, 2, 'l')).toEqual({ cents: 225, per: 'L' });
    expect(unitPrice(399, 500, 'g')).toEqual({ cents: 798, per: 'kg' });
    expect(unitPrice(600, 12, 'each')).toEqual({ cents: 50, per: 'each' });
    expect(unitPrice(100, 0, 'g')).toBeNull();
  });
});
