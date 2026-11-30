/**
 * Quantities and units (brief §4C: "do not assume all products are measured in pieces").
 * Three dimensions; conversions only within a dimension. Quantities are decimal numbers
 * (not money) and are rounded to 3 dp to avoid float noise.
 */
export type Unit = 'g' | 'kg' | 'ml' | 'l' | 'each';
export type Dimension = 'mass' | 'volume' | 'count';

export const UNITS: readonly Unit[] = ['each', 'g', 'kg', 'ml', 'l'];

const INFO: Record<Unit, { dim: Dimension; toBase: number; label: string }> = {
  g: { dim: 'mass', toBase: 1, label: 'g' },
  kg: { dim: 'mass', toBase: 1000, label: 'kg' },
  ml: { dim: 'volume', toBase: 1, label: 'ml' },
  l: { dim: 'volume', toBase: 1000, label: 'L' },
  each: { dim: 'count', toBase: 1, label: '' },
};

export const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function dimensionOf(u: Unit): Dimension {
  return INFO[u].dim;
}

export function baseUnit(d: Dimension): Unit {
  return d === 'mass' ? 'g' : d === 'volume' ? 'ml' : 'each';
}

/** Convert between units of the same dimension; throws across dimensions. */
export function convert(qty: number, from: Unit, to: Unit): number {
  if (INFO[from].dim !== INFO[to].dim) throw new RangeError(`Can’t convert ${from} to ${to}`);
  return round3((qty * INFO[from].toBase) / INFO[to].toBase);
}

export function toBase(qty: number, u: Unit): number {
  return round3(qty * INFO[u].toBase);
}

/** "1.5 kg", "750 g", "2 L", "×6". Picks the friendlier unit for large/small base amounts. */
export function formatQty(qty: number, u: Unit): string {
  if (u === 'each') return `×${round3(qty)}`;
  const d = INFO[u].dim;
  const base = toBase(qty, u);
  if (d === 'mass') return base >= 1000 ? `${round3(base / 1000)} kg` : `${round3(base)} g`;
  return base >= 1000 ? `${round3(base / 1000)} L` : `${round3(base)} ml`;
}

/**
 * Parse pack sizes as written on products/receipts: "2L", "1.5 kg", "500g", "6 x 330ml",
 * "12 pack", "750 mL". Returns null when unclear. Multipacks multiply.
 */
export function parseQuantity(text: string | null | undefined): { qty: number; unit: Unit } | null {
  if (!text) return null;
  const s = text.toLowerCase().replace(',', '.').trim();
  const multi = /(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(kg|g|ml|l|litre|liter|litres)\b/.exec(s);
  if (multi) {
    const u = normaliseUnit(multi[3]!);
    return u ? { qty: round3(Number(multi[1]) * Number(multi[2])), unit: u } : null;
  }
  const one = /(\d+(?:\.\d+)?)\s*(kg|g|ml|l|litre|liter|litres|pack|pk|ea|each|pcs)\b/.exec(s);
  if (!one) return null;
  const u = normaliseUnit(one[2]!);
  return u ? { qty: Number(one[1]), unit: u } : null;
}

function normaliseUnit(u: string): Unit | null {
  if (u === 'kg') return 'kg';
  if (u === 'g') return 'g';
  if (u === 'ml') return 'ml';
  if (u === 'l' || u.startsWith('litre') || u.startsWith('liter')) return 'l';
  if (['pack', 'pk', 'ea', 'each', 'pcs'].includes(u)) return 'each';
  return null;
}

/** Unit price in cents per kg / L / each — for comparing prices across pack sizes. */
export function unitPrice(priceCents: number, qty: number, u: Unit): { cents: number; per: string } | null {
  if (qty <= 0) return null;
  const d = INFO[u].dim;
  if (d === 'count') return { cents: Math.round(priceCents / qty), per: 'each' };
  const base = toBase(qty, u);
  return { cents: Math.round((priceCents * 1000) / base), per: d === 'mass' ? 'kg' : 'L' };
}
