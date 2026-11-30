import { describe, expect, it } from 'vitest';
import { expiringSoon, fefo, lotsConsistent, lowStock, planConsumption, stockOf, wasteCost, type LLot, type LMovement } from './inventory.ts';

const lot = (id: string, qty: number, unit: LLot['unit'], expires: string | null, extra: Partial<LLot> = {}): LLot => ({
  id,
  product_id: 'milk',
  location_id: 'fridge',
  quantity: qty,
  initial_quantity: qty,
  unit,
  purchased_on: '2026-12-01',
  expires_on: expires,
  cost_cents: null,
  status: 'active',
  ...extra,
});

describe('inventory', () => {
  const lots = [lot('a', 2, 'l', '2026-12-09'), lot('b', 1, 'l', '2026-12-04'), lot('c', 500, 'ml', null)];

  it('sums stock across lots and units of the same dimension', () => {
    expect(stockOf(lots, 'milk', 'l')).toBe(3.5);
    expect(stockOf(lots, 'milk', 'ml')).toBe(3500);
  });

  it('orders first-expiring-first-out, undated last', () => {
    expect(fefo(lots).map((l) => l.id)).toEqual(['b', 'a', 'c']);
  });

  it('plans consumption across lots, converting units, earliest expiry first', () => {
    expect(planConsumption(lots, 'milk', 1250, 'ml')).toEqual([
      { lot_id: 'b', quantity: 1 },
      { lot_id: 'a', quantity: 0.25 },
    ]);
  });

  it('refuses to consume more than exists, and ignores other dimensions', () => {
    expect(planConsumption(lots, 'milk', 4, 'l')).toBeNull();
    expect(planConsumption(lots, 'milk', 1, 'kg')).toBeNull();
    expect(planConsumption(lots, 'milk', 0, 'l')).toEqual([]);
  });

  it('finds expiring items (including already expired)', () => {
    const xs = [...lots, lot('old', 1, 'l', '2026-11-28')];
    expect(expiringSoon(xs, '2026-12-02', 3).map((l) => l.id)).toEqual(['old', 'b']);
  });

  it('detects low stock against the product threshold', () => {
    expect(lowStock([{ id: 'milk', unit: 'l', low_stock_threshold: 4 }], lots)).toEqual([{ product_id: 'milk', stock: 3.5, threshold: 4 }]);
    expect(lowStock([{ id: 'milk', unit: 'l', low_stock_threshold: 1 }], lots)).toEqual([]);
    expect(lowStock([{ id: 'milk', unit: 'l', low_stock_threshold: null }], lots)).toEqual([]);
  });

  it('computes waste cost pro-rata and checks lot consistency', () => {
    const l = lot('w', 1, 'kg', null, { cost_cents: 800, quantity: 0.25 });
    const moves: LMovement[] = [
      { id: 'm1', lot_id: 'w', delta: -0.5, reason: 'cook', occurred_on: '2026-12-02' },
      { id: 'm2', lot_id: 'w', delta: -0.25, reason: 'discard', occurred_on: '2026-12-05' },
    ];
    expect(wasteCost([l], moves, '2026-12-01', '2026-12-31')).toBe(200);
    expect(lotsConsistent([l], moves)).toEqual([]);
    expect(lotsConsistent([{ ...l, quantity: 0.3 }], moves)).toEqual(['w']);
  });
});
