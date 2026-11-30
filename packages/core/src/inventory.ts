/**
 * Household inventory (Phase 6). A product's stock is the sum of its active lots; each lot is
 * one purchase with its own quantity, unit, expiry and location. Every change is a movement,
 * so a lot's quantity always equals initial + Σ movements (audit trail).
 */
import { addDays, type CalendarDate } from './dates.ts';
import type { Cents } from './money.ts';
import { baseUnit, convert, dimensionOf, round3, type Unit } from './units.ts';

export interface LLot {
  id: string;
  product_id: string;
  location_id: string | null;
  quantity: number;
  initial_quantity: number;
  unit: Unit;
  purchased_on: CalendarDate;
  expires_on: CalendarDate | null;
  cost_cents: Cents | null;
  status: 'active' | 'depleted' | 'discarded';
  deleted_at?: string | null;
}

export interface LMovement {
  id: string;
  lot_id: string;
  delta: number;
  reason: 'purchase' | 'consume' | 'cook' | 'adjust' | 'discard' | 'expire';
  occurred_on: CalendarDate;
  deleted_at?: string | null;
}

const activeLots = (lots: readonly LLot[], productId?: string) =>
  lots.filter((l) => !l.deleted_at && l.status === 'active' && l.quantity > 0 && (!productId || l.product_id === productId));

/** First-expiring-first-out order: by expiry (none last), then oldest purchase. */
export function fefo(lots: readonly LLot[]): LLot[] {
  return [...lots].sort(
    (a, b) =>
      (a.expires_on ?? '9999-12-31').localeCompare(b.expires_on ?? '9999-12-31') ||
      a.purchased_on.localeCompare(b.purchased_on) ||
      a.id.localeCompare(b.id),
  );
}

/** Total stock of a product expressed in `unit` (lots of other dimensions are ignored). */
export function stockOf(lots: readonly LLot[], productId: string, unit: Unit): number {
  let sum = 0;
  for (const l of activeLots(lots, productId)) {
    if (dimensionOf(l.unit) !== dimensionOf(unit)) continue;
    sum += convert(l.quantity, l.unit, unit);
  }
  return round3(sum);
}

export interface ConsumeAllocation {
  lot_id: string;
  /** Amount taken, in the LOT's unit (positive). */
  quantity: number;
}

/**
 * Plan taking `qty` of `unit` from a product's lots, earliest expiry first. Returns the per-lot
 * amounts in each lot's own unit, or null if there isn't enough (callers then offer "use all").
 */
export function planConsumption(lots: readonly LLot[], productId: string, qty: number, unit: Unit): ConsumeAllocation[] | null {
  if (qty <= 0) return [];
  const dim = dimensionOf(unit);
  let need = toBaseIn(qty, unit);
  const out: ConsumeAllocation[] = [];
  for (const l of fefo(activeLots(lots, productId).filter((x) => dimensionOf(x.unit) === dim))) {
    if (need <= 0.0005) break;
    const have = toBaseIn(l.quantity, l.unit);
    const take = Math.min(have, need);
    out.push({ lot_id: l.id, quantity: round3(convert(take, baseUnit(dim), l.unit)) });
    need = round3(need - take);
  }
  return need > 0.0005 ? null : out;
}

function toBaseIn(qty: number, u: Unit): number {
  return convert(qty, u, baseUnit(dimensionOf(u)));
}

/** Lots expiring on or before today + `days` (includes already expired), soonest first. */
export function expiringSoon(lots: readonly LLot[], today: CalendarDate, days = 3): LLot[] {
  const limit = addDays(today, days);
  return fefo(activeLots(lots).filter((l) => l.expires_on !== null && l.expires_on <= limit));
}

export interface ProductStockRule {
  id: string;
  unit: Unit;
  low_stock_threshold: number | null;
  deleted_at?: string | null;
}

/** Products at or below their low-stock threshold (in the product's unit). */
export function lowStock(products: readonly ProductStockRule[], lots: readonly LLot[]): { product_id: string; stock: number; threshold: number }[] {
  const out: { product_id: string; stock: number; threshold: number }[] = [];
  for (const p of products) {
    if (p.deleted_at || p.low_stock_threshold === null) continue;
    const stock = stockOf(lots, p.id, p.unit);
    if (stock <= p.low_stock_threshold) out.push({ product_id: p.id, stock, threshold: p.low_stock_threshold });
  }
  return out;
}

/** Cost of what was discarded/expired in [from, to] (R6 waste), pro-rata to each lot's cost. */
export function wasteCost(lots: readonly LLot[], movements: readonly LMovement[], from: CalendarDate, to: CalendarDate): Cents {
  const byId = new Map(lots.map((l) => [l.id, l]));
  let cents = 0;
  for (const m of movements) {
    if (m.deleted_at || (m.reason !== 'discard' && m.reason !== 'expire') || m.occurred_on < from || m.occurred_on > to) continue;
    const l = byId.get(m.lot_id);
    if (!l?.cost_cents || l.initial_quantity <= 0) continue;
    cents += Math.round((l.cost_cents * -m.delta) / l.initial_quantity);
  }
  return cents;
}

/** Audit: does every lot equal its initial quantity plus its non-purchase movements? */
export function lotsConsistent(lots: readonly LLot[], movements: readonly LMovement[]): string[] {
  const bad: string[] = [];
  for (const l of lots) {
    if (l.deleted_at) continue;
    const sum = movements.filter((m) => m.lot_id === l.id && !m.deleted_at && m.reason !== 'purchase').reduce((s, m) => s + m.delta, 0);
    if (Math.abs(round3(l.initial_quantity + sum) - l.quantity) > 0.0005) bad.push(l.id);
  }
  return bad;
}
