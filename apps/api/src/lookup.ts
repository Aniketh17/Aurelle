import { Hono } from 'hono';
import { parseQuantity } from '@aurelle/core';
import { HttpError } from './http.ts';
import type { AppEnv } from './env.ts';

/**
 * Barcode lookup proxy (D-012). Browsers can't set the custom User-Agent that Open Food Facts
 * requires, and caching here keeps us far below their 100 reads/min limit. Only the barcode
 * number ever leaves AURELLE. Results are suggestions — the user confirms before saving.
 */
export interface BarcodeResult {
  barcode: string;
  found: boolean;
  name: string | null;
  brand: string | null;
  quantity_text: string | null;
  quantity: { qty: number; unit: 'g' | 'kg' | 'ml' | 'l' | 'each' } | null;
  category_hint: 'food' | 'household' | null;
  source: 'openfoodfacts' | 'openproductsfacts' | null;
}

const SOURCES = [
  { name: 'openfoodfacts', url: 'https://world.openfoodfacts.org/api/v2/product/', hint: 'food' },
  { name: 'openproductsfacts', url: 'https://world.openproductsfacts.org/api/v2/product/', hint: 'household' },
] as const;
const FIELDS = 'product_name,product_name_en,brands,quantity';
const CACHE_DAYS = 30;
const USER_AGENT = 'Aurelle/0.1 (private single-user household app)';

type Fetch = typeof fetch;

export async function lookupBarcode(db: D1Database, barcode: string, fetcher: Fetch = fetch): Promise<BarcodeResult> {
  const cached = await db.prepare('SELECT found, data, fetched_at FROM barcode_cache WHERE barcode = ?').bind(barcode).first<{ found: number; data: string | null; fetched_at: string }>();
  if (cached && Date.now() - Date.parse(cached.fetched_at) < CACHE_DAYS * 86_400_000) {
    return cached.data ? (JSON.parse(cached.data) as BarcodeResult) : empty(barcode);
  }

  let result = empty(barcode);
  for (const s of SOURCES) {
    const res = await fetcher(`${s.url}${barcode}.json?fields=${FIELDS}`, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } }).catch(() => null);
    if (!res) throw new HttpError(500, 'internal', 'Product lookup is unavailable right now.');
    if (res.status === 404) continue;
    if (!res.ok) throw new HttpError(500, 'internal', 'Product lookup is unavailable right now.');
    const body = (await res.json().catch(() => null)) as { status?: number; product?: Record<string, string | undefined> } | null;
    if (!body || body.status !== 1 || !body.product) continue;
    const p = body.product;
    const name = (p.product_name_en || p.product_name || '').trim() || null;
    result = {
      barcode,
      found: !!name,
      name,
      brand: p.brands?.split(',')[0]?.trim() || null,
      quantity_text: p.quantity?.trim() || null,
      quantity: parseQuantity(p.quantity),
      category_hint: s.hint,
      source: s.name,
    };
    if (result.found) break;
  }

  await db
    .prepare('INSERT INTO barcode_cache (barcode, found, data, fetched_at) VALUES (?, ?, ?, ?) ON CONFLICT (barcode) DO UPDATE SET found = excluded.found, data = excluded.data, fetched_at = excluded.fetched_at')
    .bind(barcode, result.found ? 1 : 0, result.found ? JSON.stringify(result) : null, new Date().toISOString())
    .run();
  return result;
}

function empty(barcode: string): BarcodeResult {
  return { barcode, found: false, name: null, brand: null, quantity_text: null, quantity: null, category_hint: null, source: null };
}

export const lookup = new Hono<AppEnv>();

lookup.get('/barcode/:code', async (c) => {
  const code = c.req.param('code');
  if (!/^\d{6,14}$/.test(code)) throw new HttpError(400, 'bad_request', 'That doesn’t look like a barcode.');
  return c.json(await lookupBarcode(c.env.DB, code));
});
