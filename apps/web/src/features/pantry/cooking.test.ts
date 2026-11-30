import { describe, expect, it } from 'vitest';
import { BUILT_IN_RECIPES, matchRecipe, pantryByIngredient } from '@aurelle/core';
import type { RowOf } from '@aurelle/contracts';
import { planCookDeductions, stockEntries } from './cooking.ts';

const std = { created_at: '', updated_at: '', deleted_at: null, version: 1 };
const product = (id: string, name: string, unit: RowOf<'products'>['unit']): RowOf<'products'> => ({
  id, name, brand: null, barcode: null, product_category: 'food', expense_category_id: 'groceries', unit, pack_qty: null, pack_unit: null,
  low_stock_threshold: null, default_location_id: null, external_source: null, ingredient_id: null, ...std,
});
const lot = (id: string, product_id: string, qty: number, unit: RowOf<'inventory_lots'>['unit'], expires: string | null): RowOf<'inventory_lots'> => ({
  id, product_id, location_id: null, quantity: qty, initial_quantity: qty, unit, purchase_item_id: null, purchased_on: '2026-11-30', expires_on: expires, cost_cents: null, status: 'active', ...std,
});

describe('cooking deductions', () => {
  const products = new Map([
    ['eggs', product('eggs', 'Free Range Eggs', 'each')],
    ['spin', product('spin', 'Baby Spinach 120g', 'g')],
    ['fetaP', product('fetaP', 'Greek feta', 'g')],
  ]);
  const lots = [lot('e1', 'eggs', 4, 'each', '2026-12-20'), lot('e2', 'eggs', 12, 'each', '2026-12-10'), lot('s1', 'spin', 120, 'g', '2026-12-02'), lot('f1', 'fetaP', 200, 'g', null)];
  const recipe = BUILT_IN_RECIPES.find((r) => r.id === 'spinach-feta-omelette')!;
  const match = matchRecipe(recipe, pantryByIngredient(stockEntries(lots, products)), { today: '2026-12-01' });

  it('reports exactly what is missing from this pantry (butter)', () => {
    expect(match.canMake).toBe(false);
    expect(match.lines.filter((l) => l.status === 'missing').map((l) => l.ingredient.id)).toEqual(['butter']);
  });

  it('takes the needed amounts, earliest-expiring lot first; skips staples', () => {
    const d = planCookDeductions(match, lots, products);
    const by = new Map(d.map((x) => [x.ingredient_id, x.allocations]));
    expect(by.get('egg')).toEqual([{ lot_id: 'e2', quantity: 3 }]); // e2 expires first
    expect(by.get('spinach')).toEqual([{ lot_id: 's1', quantity: 60 }]);
    expect(by.get('feta')).toEqual([{ lot_id: 'f1', quantity: 50 }]);
    expect(by.has('salt')).toBe(false);
    expect(by.has('butter')).toBe(false); // not in this pantry: nothing to take
  });

  it('never takes more than is there', () => {
    const fewEggs = [lot('e9', 'eggs', 2, 'each', null)];
    const m = matchRecipe(recipe, pantryByIngredient(stockEntries(fewEggs, products)), { today: '2026-12-01' });
    expect(planCookDeductions(m, fewEggs, products).find((x) => x.ingredient_id === 'egg')!.allocations).toEqual([{ lot_id: 'e9', quantity: 2 }]);
  });
});
