/**
 * Canonical ingredients (D-013): the bridge between products ("Anchor Blue Milk 2L") and
 * recipes ("milk"). Prices are rough NZ supermarket estimates per pack, used only for
 * labelled "≈ missing cost" figures until AURELLE has your own price history.
 */
import type { Unit } from './units.ts';

export interface Ingredient {
  id: string;
  name: string;
  synonyms: string[];
  dimension: 'mass' | 'volume' | 'count';
  /** For converting counts ↔ grams (e.g. 1 egg ≈ 55 g). */
  gramsPerEach?: number;
  /** Assumed always available (salt, oil, water…) unless you track it (R12). */
  staple?: boolean;
  pack: { qty: number; unit: Unit; cents: number };
}

const i = (id: string, name: string, dimension: Ingredient['dimension'], pack: Ingredient['pack'], extra: Partial<Ingredient> = {}): Ingredient => ({ id, name, synonyms: [], dimension, pack, ...extra });

export const INGREDIENTS: readonly Ingredient[] = [
  // Pantry staples
  i('salt', 'Salt', 'mass', { qty: 500, unit: 'g', cents: 150 }, { staple: true }),
  i('pepper', 'Black pepper', 'mass', { qty: 50, unit: 'g', cents: 350 }, { staple: true, synonyms: ['pepper'] }),
  i('oil', 'Cooking oil', 'volume', { qty: 1, unit: 'l', cents: 600 }, { staple: true, synonyms: ['vegetable oil', 'canola oil', 'rice bran oil', 'olive oil', 'oil'] }),
  i('water', 'Water', 'volume', { qty: 1, unit: 'l', cents: 0 }, { staple: true }),
  i('sugar', 'Sugar', 'mass', { qty: 1, unit: 'kg', cents: 250 }, { staple: true }),
  i('flour', 'Flour', 'mass', { qty: 1.5, unit: 'kg', cents: 350 }, { staple: true, synonyms: ['plain flour', 'standard flour'] }),
  i('soy-sauce', 'Soy sauce', 'volume', { qty: 250, unit: 'ml', cents: 350 }, { staple: true, synonyms: ['soy'] }),
  i('cumin', 'Ground cumin', 'mass', { qty: 50, unit: 'g', cents: 300 }, { staple: true, synonyms: ['cumin'] }),
  i('curry-powder', 'Curry powder', 'mass', { qty: 50, unit: 'g', cents: 300 }, { staple: true, synonyms: ['garam masala'] }),
  i('chilli-flakes', 'Chilli flakes', 'mass', { qty: 30, unit: 'g', cents: 300 }, { staple: true, synonyms: ['chili flakes'] }),
  i('paprika', 'Paprika', 'mass', { qty: 50, unit: 'g', cents: 300 }, { staple: true }),
  i('stock', 'Vegetable stock', 'volume', { qty: 1, unit: 'l', cents: 350 }, { staple: true, synonyms: ['vegetable stock', 'stock cubes', 'stock powder'] }),
  i('vinegar', 'Vinegar', 'volume', { qty: 500, unit: 'ml', cents: 250 }, { staple: true }),
  i('mixed-herbs', 'Dried herbs', 'mass', { qty: 20, unit: 'g', cents: 300 }, { staple: true, synonyms: ['oregano', 'mixed herbs', 'italian herbs'] }),
  // Grains, pasta, bread
  i('rice', 'Rice', 'mass', { qty: 1, unit: 'kg', cents: 350 }, { synonyms: ['jasmine rice', 'basmati rice', 'long grain rice'] }),
  i('pasta', 'Pasta', 'mass', { qty: 500, unit: 'g', cents: 200 }, { synonyms: ['spaghetti', 'penne', 'fusilli', 'macaroni'] }),
  i('noodles', 'Noodles', 'mass', { qty: 400, unit: 'g', cents: 300 }, { synonyms: ['egg noodles', 'udon', 'rice noodles', 'ramen'] }),
  i('oats', 'Rolled oats', 'mass', { qty: 1, unit: 'kg', cents: 400 }, { synonyms: ['oats', 'porridge oats'] }),
  i('bread', 'Bread', 'count', { qty: 1, unit: 'each', cents: 300 }, { synonyms: ['loaf', 'toast'] }),
  i('tortillas', 'Tortillas', 'count', { qty: 8, unit: 'each', cents: 450 }, { synonyms: ['wraps', 'tortilla'] }),
  i('couscous', 'Couscous', 'mass', { qty: 500, unit: 'g', cents: 350 }),
  i('quinoa', 'Quinoa', 'mass', { qty: 500, unit: 'g', cents: 600 }),
  // Dairy & eggs
  i('egg', 'Eggs', 'count', { qty: 12, unit: 'each', cents: 950 }, { synonyms: ['eggs', 'free range eggs'], gramsPerEach: 55 }),
  i('milk', 'Milk', 'volume', { qty: 2, unit: 'l', cents: 450 }, { synonyms: ['blue milk', 'lite milk', 'whole milk'] }),
  i('oat-milk', 'Oat milk', 'volume', { qty: 1, unit: 'l', cents: 400 }),
  i('butter', 'Butter', 'mass', { qty: 500, unit: 'g', cents: 700 }),
  i('cheese', 'Cheese', 'mass', { qty: 500, unit: 'g', cents: 900 }, { synonyms: ['cheddar', 'tasty cheese', 'mild cheese', 'colby'] }),
  i('feta', 'Feta', 'mass', { qty: 200, unit: 'g', cents: 450 }),
  i('paneer', 'Paneer', 'mass', { qty: 200, unit: 'g', cents: 699 }),
  i('parmesan', 'Parmesan', 'mass', { qty: 100, unit: 'g', cents: 600 }),
  i('yoghurt', 'Yoghurt', 'mass', { qty: 1, unit: 'kg', cents: 600 }, { synonyms: ['yogurt', 'greek yoghurt', 'natural yoghurt'] }),
  i('cream', 'Cream', 'volume', { qty: 300, unit: 'ml', cents: 350 }, { synonyms: ['sour cream'] }),
  // Protein & legumes
  i('tofu', 'Tofu', 'mass', { qty: 300, unit: 'g', cents: 380 }, { synonyms: ['firm tofu'] }),
  i('chickpeas', 'Chickpeas', 'mass', { qty: 400, unit: 'g', cents: 179 }, { synonyms: ['garbanzo'] }),
  i('lentils', 'Lentils', 'mass', { qty: 500, unit: 'g', cents: 350 }, { synonyms: ['red lentils', 'brown lentils'] }),
  i('black-beans', 'Black beans', 'mass', { qty: 400, unit: 'g', cents: 199 }, { synonyms: ['kidney beans', 'beans'] }),
  i('baked-beans', 'Baked beans', 'mass', { qty: 420, unit: 'g', cents: 199 }),
  i('peanut-butter', 'Peanut butter', 'mass', { qty: 375, unit: 'g', cents: 450 }),
  // Vegetables & fruit
  i('onion', 'Onion', 'count', { qty: 3, unit: 'each', cents: 250 }, { synonyms: ['onions', 'brown onion', 'red onion'], gramsPerEach: 150 }),
  i('garlic', 'Garlic', 'count', { qty: 3, unit: 'each', cents: 250 }, { synonyms: ['garlic cloves'], gramsPerEach: 5 }),
  i('ginger', 'Ginger', 'mass', { qty: 100, unit: 'g', cents: 250 }),
  i('spring-onion', 'Spring onions', 'count', { qty: 6, unit: 'each', cents: 250 }, { synonyms: ['scallion', 'scallions', 'green onion', 'spring onion'], gramsPerEach: 15 }),
  i('tomato', 'Tomatoes', 'count', { qty: 4, unit: 'each', cents: 400 }, { synonyms: ['tomato', 'tomatoes'], gramsPerEach: 120 }),
  i('canned-tomatoes', 'Canned tomatoes', 'mass', { qty: 400, unit: 'g', cents: 150 }, { synonyms: ['chopped tomatoes', 'tinned tomatoes', 'crushed tomatoes'] }),
  i('tomato-paste', 'Tomato paste', 'mass', { qty: 140, unit: 'g', cents: 150 }),
  i('potato', 'Potatoes', 'mass', { qty: 2, unit: 'kg', cents: 500 }, { synonyms: ['potato', 'potatoes', 'agria'] }),
  i('kumara', 'Kūmara', 'mass', { qty: 1, unit: 'kg', cents: 500 }, { synonyms: ['kumara', 'sweet potato'] }),
  i('carrot', 'Carrots', 'mass', { qty: 1, unit: 'kg', cents: 250 }, { synonyms: ['carrot', 'carrots'] }),
  i('pumpkin', 'Pumpkin', 'mass', { qty: 1, unit: 'kg', cents: 400 }, { synonyms: ['butternut'] }),
  i('spinach', 'Spinach', 'mass', { qty: 120, unit: 'g', cents: 299 }, { synonyms: ['baby spinach', 'silverbeet'] }),
  i('broccoli', 'Broccoli', 'count', { qty: 1, unit: 'each', cents: 299 }, { gramsPerEach: 350 }),
  i('capsicum', 'Capsicum', 'count', { qty: 1, unit: 'each', cents: 250 }, { synonyms: ['bell pepper', 'red capsicum'], gramsPerEach: 160 }),
  i('mushroom', 'Mushrooms', 'mass', { qty: 250, unit: 'g', cents: 450 }, { synonyms: ['mushroom', 'mushrooms', 'button mushrooms'] }),
  i('zucchini', 'Courgette', 'count', { qty: 1, unit: 'each', cents: 200 }, { synonyms: ['zucchini', 'courgettes'], gramsPerEach: 200 }),
  i('cabbage', 'Cabbage', 'count', { qty: 1, unit: 'each', cents: 350 }, { gramsPerEach: 900 }),
  i('peas', 'Frozen peas', 'mass', { qty: 1, unit: 'kg', cents: 350 }, { synonyms: ['peas', 'frozen peas', 'mixed vegetables', 'frozen veg'] }),
  i('corn', 'Corn', 'mass', { qty: 400, unit: 'g', cents: 199 }, { synonyms: ['sweetcorn', 'corn kernels'] }),
  i('lettuce', 'Lettuce', 'count', { qty: 1, unit: 'each', cents: 300 }, { synonyms: ['salad leaves', 'mesclun', 'cos'] }),
  i('cucumber', 'Cucumber', 'count', { qty: 1, unit: 'each', cents: 250 }, { gramsPerEach: 300 }),
  i('avocado', 'Avocado', 'count', { qty: 1, unit: 'each', cents: 200 }, { synonyms: ['avocados'] }),
  i('lemon', 'Lemon', 'count', { qty: 1, unit: 'each', cents: 80 }, { synonyms: ['lemons', 'lime'] }),
  i('banana', 'Bananas', 'count', { qty: 6, unit: 'each', cents: 350 }, { synonyms: ['banana'], gramsPerEach: 120 }),
  i('apple', 'Apples', 'count', { qty: 6, unit: 'each', cents: 400 }, { synonyms: ['apple'] }),
  i('coriander', 'Coriander', 'count', { qty: 1, unit: 'each', cents: 300 }, { synonyms: ['cilantro'] }),
  i('basil', 'Basil', 'count', { qty: 1, unit: 'each', cents: 300 }),
  i('coconut-milk', 'Coconut milk', 'volume', { qty: 400, unit: 'ml', cents: 220 }, { synonyms: ['coconut cream'] }),
  i('curry-paste', 'Curry paste', 'mass', { qty: 200, unit: 'g', cents: 450 }, { synonyms: ['red curry paste', 'green curry paste', 'tikka paste'] }),
  i('pesto', 'Pesto', 'mass', { qty: 190, unit: 'g', cents: 500 }),
  i('salsa', 'Salsa', 'mass', { qty: 300, unit: 'g', cents: 400 }),
  i('honey', 'Honey', 'mass', { qty: 500, unit: 'g', cents: 900 }),
  i('frozen-berries', 'Frozen berries', 'mass', { qty: 500, unit: 'g', cents: 600 }, { synonyms: ['berries', 'blueberries'] }),
];

export const INGREDIENT_BY_ID = new Map(INGREDIENTS.map((x) => [x.id, x]));

const norm = (s: string) => ` ${s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()} `;

/**
 * Which ingredient is this product? Deterministic: the longest ingredient name or synonym that
 * appears as whole words in the product name ("Oat milk 1L" → oat milk, not milk). null if none.
 */
export function ingredientForProduct(productName: string): Ingredient | null {
  const hay = norm(productName);
  let best: { ing: Ingredient; len: number } | null = null;
  for (const ing of INGREDIENTS) {
    for (const term of [ing.name, ing.id.replace(/-/g, ' '), ...ing.synonyms]) {
      const t = norm(term).trim();
      if (t.length < 3) continue;
      const hit = hay.includes(` ${t} `) || hay.includes(` ${t}s `);
      if (hit && (!best || t.length > best.len)) best = { ing, len: t.length };
    }
  }
  return best?.ing ?? null;
}
