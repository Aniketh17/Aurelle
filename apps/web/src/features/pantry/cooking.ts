import { INGREDIENT_BY_ID, fefo, ingredientForProduct, round3, toIngredientBase, type LLot, type RecipeMatch, type StockEntry } from '@aurelle/core';
import type { RowOf } from '@aurelle/contracts';

/** A product's canonical ingredient: explicit mapping, else inferred from its name. */
export function ingredientOf(p: Pick<RowOf<'products'>, 'name' | 'ingredient_id'>): string | null {
  return p.ingredient_id ?? ingredientForProduct(p.name)?.id ?? null;
}

/** Active pantry lots expressed as ingredient stock entries (for recipe matching). */
export function stockEntries(lots: readonly RowOf<'inventory_lots'>[], productById: Map<string, RowOf<'products'>>): StockEntry[] {
  const out: StockEntry[] = [];
  for (const l of lots) {
    if (l.deleted_at || l.status !== 'active' || l.quantity <= 0) continue;
    const p = productById.get(l.product_id);
    const ing = p ? ingredientOf(p) : null;
    if (ing) out.push({ ingredient_id: ing, qty: l.quantity, unit: l.unit, expires_on: l.expires_on });
  }
  return out;
}

export interface Deduction {
  ingredient_id: string;
  name: string;
  product_id: string;
  productName: string;
  allocations: { lot_id: string; quantity: number }[];
  /** Human summary, e.g. "3 of your Eggs". */
  label: string;
}

/**
 * Propose what cooking a recipe takes from the pantry: for each needed ingredient with a
 * quantity, take up to the needed amount from matching lots, earliest expiry first, converting
 * between counts and grams via the ingredient's weight. Staples and "to taste" lines are skipped.
 * The user reviews and can untick any line before anything changes.
 */
export function planCookDeductions(match: RecipeMatch, lots: readonly RowOf<'inventory_lots'>[], productById: Map<string, RowOf<'products'>>): Deduction[] {
  const out: Deduction[] = [];
  for (const l of match.lines) {
    if (l.need === null || l.have <= 0 || l.status === 'staple') continue;
    const ing = INGREDIENT_BY_ID.get(l.ingredient.id)!;
    let remaining = Math.min(l.need, l.have);
    const candidates = fefo(
      lots.filter((x) => !x.deleted_at && x.status === 'active' && x.quantity > 0 && ingredientOf(productById.get(x.product_id) ?? { name: '', ingredient_id: null }) === ing.id) as unknown as LLot[],
    );
    const byProduct = new Map<string, { lot_id: string; quantity: number }[]>();
    for (const lot of candidates) {
      if (remaining <= 0.0005) break;
      const lotBase = toIngredientBase(ing, lot.quantity, lot.unit);
      if (!lotBase) continue;
      const takeBase = Math.min(remaining, lotBase);
      const takeLot = round3((lot.quantity * takeBase) / lotBase);
      if (takeLot <= 0) continue;
      byProduct.set(lot.product_id, [...(byProduct.get(lot.product_id) ?? []), { lot_id: lot.id, quantity: takeLot }]);
      remaining = round3(remaining - takeBase);
    }
    for (const [product_id, allocations] of byProduct) {
      const p = productById.get(product_id)!;
      const qty = l.line.qty ?? 0;
      out.push({ ingredient_id: ing.id, name: ing.name, product_id, productName: p.name, allocations, label: `${qty}${l.line.unit && l.line.unit !== 'each' ? ` ${l.line.unit}` : ''} from your ${p.name}` });
    }
  }
  return out;
}
