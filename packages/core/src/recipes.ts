/**
 * Recipe matching (Phase 8) — deterministic: what can I cook from what I have?
 * Pantry stock is aggregated per canonical ingredient; recipe needs are compared in a common
 * base (g / ml / each), converting counts ↔ grams where the ingredient defines a weight.
 */
import { INGREDIENT_BY_ID, type Ingredient } from './ingredients.ts';
import type { Cents } from './money.ts';
import { RECIPES, type RecipeSource } from './recipe-data.ts';
import { baseUnit, convert, dimensionOf, round3, type Unit } from './units.ts';

export interface RecipeLine {
  ingredient_id: string;
  qty: number | null;
  unit: Unit | null;
  optional: boolean;
}

export interface Recipe {
  id: string;
  title: string;
  summary: string;
  servings: number;
  minutes: number;
  difficulty: 'easy' | 'medium';
  tags: string[];
  lines: RecipeLine[];
  steps: string[];
  builtIn: boolean;
}

/** "rice 300 g" | "egg 3 each" | "salt ~" | "feta? 50 g" → structured line. */
export function parseLine(s: string): RecipeLine {
  const [rawId, qty, unit] = s.trim().split(/\s+/) as [string, string?, string?];
  const optional = rawId.endsWith('?');
  const ingredient_id = optional ? rawId.slice(0, -1) : rawId;
  if (!qty || qty === '~') return { ingredient_id, qty: null, unit: null, optional };
  return { ingredient_id, qty: Number(qty), unit: (unit ?? 'each') as Unit, optional };
}

export function fromSource(r: RecipeSource): Recipe {
  return { ...r, lines: r.ingredients.map(parseLine), builtIn: true };
}

export const BUILT_IN_RECIPES: readonly Recipe[] = RECIPES.map(fromSource);

/** Quantity of `qty unit` expressed in the ingredient's own dimension base, or null if incompatible. */
export function toIngredientBase(ing: Ingredient, qty: number, unit: Unit): number | null {
  const want = ing.dimension;
  const have = dimensionOf(unit);
  if (have === want) return convert(qty, unit, baseUnit(want));
  if (ing.gramsPerEach) {
    if (have === 'count' && want === 'mass') return round3(qty * ing.gramsPerEach);
    if (have === 'mass' && want === 'count') return round3(convert(qty, unit, 'g') / ing.gramsPerEach);
  }
  return null;
}

/** Stock available per ingredient, in that ingredient's base unit. */
export type PantryByIngredient = Map<string, { qty: number; soonestExpiry: string | null }>;

export interface StockEntry {
  ingredient_id: string;
  qty: number;
  unit: Unit;
  expires_on: string | null;
}

export function pantryByIngredient(entries: readonly StockEntry[]): PantryByIngredient {
  const out: PantryByIngredient = new Map();
  for (const e of entries) {
    const ing = INGREDIENT_BY_ID.get(e.ingredient_id);
    if (!ing || e.qty <= 0) continue;
    const q = toIngredientBase(ing, e.qty, e.unit);
    if (q === null) continue;
    const cur = out.get(ing.id) ?? { qty: 0, soonestExpiry: null };
    cur.qty = round3(cur.qty + q);
    if (e.expires_on && (!cur.soonestExpiry || e.expires_on < cur.soonestExpiry)) cur.soonestExpiry = e.expires_on;
    out.set(ing.id, cur);
  }
  return out;
}

export type LineStatus = 'have' | 'partial' | 'missing' | 'staple' | 'optional-missing';

export interface LineMatch {
  line: RecipeLine;
  ingredient: Ingredient;
  status: LineStatus;
  /** Required in ingredient base units (null for "to taste"). */
  need: number | null;
  have: number;
  /** Estimated cost to buy the missing part (one pack), cents. */
  missingCents: Cents;
}

export interface RecipeMatch {
  recipe: Recipe;
  lines: LineMatch[];
  /** Required (non-optional, non-staple) lines fully available. */
  haveCount: number;
  requiredCount: number;
  missingCount: number;
  canMake: boolean;
  missingCents: Cents;
  /** Ingredients used that expire within the window (from the pantry). */
  usesExpiring: string[];
  score: number;
}

/**
 * Match one recipe against the pantry. `priceOf` lets the caller supply YOUR last prices per
 * ingredient (cents per pack); otherwise the seed estimate is used. Everything is an estimate.
 */
export function matchRecipe(
  recipe: Recipe,
  pantry: PantryByIngredient,
  opts: { today: string; expiringWithinDays?: number; priceOf?: (ingredientId: string) => Cents | undefined } = { today: '1970-01-01' },
): RecipeMatch {
  const soon = new Date(Date.parse(opts.today) + (opts.expiringWithinDays ?? 3) * 86_400_000).toISOString().slice(0, 10);
  const lines: LineMatch[] = [];
  const usesExpiring: string[] = [];
  for (const line of recipe.lines) {
    const ing = INGREDIENT_BY_ID.get(line.ingredient_id);
    if (!ing) continue; // unknown ingredient in a user recipe: ignore for matching
    const stock = pantry.get(ing.id);
    const have = stock?.qty ?? 0;
    const need = line.qty !== null && line.unit ? toIngredientBase(ing, line.qty, line.unit) : null;
    let status: LineStatus;
    if (ing.staple && have === 0) status = 'staple';
    else if (need === null) status = have > 0 || ing.staple ? 'have' : line.optional ? 'optional-missing' : 'missing';
    else if (have >= need - 0.0005) status = 'have';
    else if (have > 0) status = line.optional ? 'have' : 'partial';
    else status = line.optional ? 'optional-missing' : 'missing';
    if (stock?.soonestExpiry && stock.soonestExpiry <= soon && have > 0) usesExpiring.push(ing.id);
    const missingCents = status === 'missing' || status === 'partial' ? (opts.priceOf?.(ing.id) ?? ing.pack.cents) : 0;
    lines.push({ line, ingredient: ing, status, need, have, missingCents });
  }
  const required = lines.filter((l) => !l.line.optional && l.status !== 'staple');
  const haveCount = required.filter((l) => l.status === 'have').length;
  const missingCount = required.filter((l) => l.status === 'missing' || l.status === 'partial').length;
  const missingCents = lines.reduce((s, l) => s + l.missingCents, 0);
  const canMake = missingCount === 0;
  // Rank: can make now ▸ fewest missing ▸ uses expiring food ▸ cheapest to complete ▸ quicker.
  const score = (canMake ? 1000 : 0) - missingCount * 100 + usesExpiring.length * 40 - missingCents / 100 - recipe.minutes / 60;
  return { recipe, lines, haveCount, requiredCount: required.length, missingCount, canMake, missingCents, usesExpiring, score };
}

export function suggestRecipes(recipes: readonly Recipe[], pantry: PantryByIngredient, opts: Parameters<typeof matchRecipe>[2]): RecipeMatch[] {
  return recipes.map((r) => matchRecipe(r, pantry, opts)).sort((a, b) => b.score - a.score || a.recipe.title.localeCompare(b.recipe.title));
}
