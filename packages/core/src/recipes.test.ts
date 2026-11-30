import { describe, expect, it } from 'vitest';
import { INGREDIENT_BY_ID, ingredientForProduct } from './ingredients.ts';
import { BUILT_IN_RECIPES, matchRecipe, pantryByIngredient, parseLine, suggestRecipes, toIngredientBase, type StockEntry } from './recipes.ts';

const TODAY = '2026-12-01';
const byId = (id: string) => BUILT_IN_RECIPES.find((r) => r.id === id)!;

describe('seed data integrity', () => {
  it('every recipe line refers to a known ingredient and parses', () => {
    for (const r of BUILT_IN_RECIPES) {
      for (const l of r.lines) expect(INGREDIENT_BY_ID.has(l.ingredient_id), `${r.id}: ${l.ingredient_id}`).toBe(true);
      expect(r.steps.length).toBeGreaterThan(0);
    }
    expect(BUILT_IN_RECIPES.length).toBeGreaterThanOrEqual(30);
  });

  it('is vegetarian (no meat or fish ingredients exist at all)', () => {
    const banned = /chicken|beef|pork|lamb|bacon|ham|fish|tuna|salmon|prawn|shrimp|mince|sausage|anchov|gelatin/i;
    for (const r of BUILT_IN_RECIPES) for (const l of r.lines) expect(banned.test(l.ingredient_id)).toBe(false);
  });

  it('parses quantities, "to taste" and optional lines', () => {
    expect(parseLine('rice 300 g')).toEqual({ ingredient_id: 'rice', qty: 300, unit: 'g', optional: false });
    expect(parseLine('salt ~')).toEqual({ ingredient_id: 'salt', qty: null, unit: null, optional: false });
    expect(parseLine('feta? 50 g')).toEqual({ ingredient_id: 'feta', qty: 50, unit: 'g', optional: true });
  });
});

describe('products → ingredients', () => {
  it('maps product names deterministically, preferring the longest match', () => {
    expect(ingredientForProduct('Anchor Blue Milk 2L')?.id).toBe('milk');
    expect(ingredientForProduct('Oat milk 1L')?.id).toBe('oat-milk');
    expect(ingredientForProduct('Free Range Eggs 12pk')?.id).toBe('egg');
    expect(ingredientForProduct('Baby Spinach 120g')?.id).toBe('spinach');
    expect(ingredientForProduct('Kūmara gold')?.id).toBe('kumara');
    expect(ingredientForProduct('Dish soap')).toBeNull();
  });

  it('converts counts and grams using ingredient weights', () => {
    expect(toIngredientBase(INGREDIENT_BY_ID.get('egg')!, 110, 'g')).toBe(2); // egg is counted
    expect(toIngredientBase(INGREDIENT_BY_ID.get('onion')!, 1, 'kg')).toBeCloseTo(6.667, 2);
    expect(toIngredientBase(INGREDIENT_BY_ID.get('milk')!, 1, 'kg')).toBeNull(); // no density: refuse
  });
});

describe('matching reflects what you have (Phase 8 gate)', () => {
  const stock: StockEntry[] = [
    { ingredient_id: 'rice', qty: 1.4, unit: 'kg', expires_on: null },
    { ingredient_id: 'egg', qty: 8, unit: 'each', expires_on: '2026-12-20' },
    { ingredient_id: 'peas', qty: 500, unit: 'g', expires_on: null },
    { ingredient_id: 'spring-onion', qty: 6, unit: 'each', expires_on: '2026-12-03' },
    { ingredient_id: 'garlic', qty: 3, unit: 'each', expires_on: null },
    { ingredient_id: 'spinach', qty: 120, unit: 'g', expires_on: '2026-12-02' },
    { ingredient_id: 'butter', qty: 250, unit: 'g', expires_on: null },
  ];
  const pantry = pantryByIngredient(stock);

  it('egg fried rice: everything available (staples assumed), uses expiring spring onions', () => {
    const m = matchRecipe(byId('egg-fried-rice'), pantry, { today: TODAY });
    expect(m.canMake).toBe(true);
    expect(m.missingCount).toBe(0);
    expect(m.lines.find((l) => l.ingredient.id === 'soy-sauce')!.status).toBe('staple');
    expect(m.usesExpiring).toContain('spring-onion');
  });

  it('spinach & feta omelette: exactly feta is missing, with an estimated cost', () => {
    const m = matchRecipe(byId('spinach-feta-omelette'), pantry, { today: TODAY });
    expect(m.lines.filter((l) => l.status === 'missing').map((l) => l.ingredient.id)).toEqual(['feta']);
    expect(m.missingCount).toBe(1);
    expect(m.missingCents).toBe(450);
    expect(m.usesExpiring).toContain('spinach');
  });

  it('partial quantities are reported as partial, not available', () => {
    const little = pantryByIngredient([{ ingredient_id: 'rice', qty: 100, unit: 'g', expires_on: null }]);
    const m = matchRecipe(byId('egg-fried-rice'), little, { today: TODAY });
    expect(m.lines.find((l) => l.ingredient.id === 'rice')!.status).toBe('partial');
    expect(m.canMake).toBe(false);
  });

  it('optional ingredients never block a recipe', () => {
    const m = matchRecipe(byId('pesto-pasta'), pantryByIngredient([
      { ingredient_id: 'pasta', qty: 500, unit: 'g', expires_on: null },
      { ingredient_id: 'pesto', qty: 190, unit: 'g', expires_on: null },
      { ingredient_id: 'peas', qty: 500, unit: 'g', expires_on: null },
    ]), { today: TODAY });
    expect(m.canMake).toBe(true);
    expect(m.lines.filter((l) => l.status === 'optional-missing').map((l) => l.ingredient.id).sort()).toEqual(['lemon', 'parmesan']);
  });

  it('ranks makeable first, then fewest missing, then expiring use; your prices override estimates', () => {
    const ranked = suggestRecipes(BUILT_IN_RECIPES, pantry, { today: TODAY });
    expect(ranked[0]!.canMake).toBe(true);
    const firstNotMakeable = ranked.findIndex((r) => !r.canMake);
    expect(ranked.slice(0, firstNotMakeable).every((r) => r.canMake)).toBe(true);
    expect(ranked[firstNotMakeable]!.missingCount).toBeLessThanOrEqual(ranked.at(-1)!.missingCount);
    const mine = matchRecipe(byId('spinach-feta-omelette'), pantry, { today: TODAY, priceOf: (id) => (id === 'feta' ? 399 : undefined) });
    expect(mine.missingCents).toBe(399);
  });
});
