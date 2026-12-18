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

/* -------------------------------------------------------------------------- */
/* AZ Labs Grocery API proxy (stores, price comparison, product search)       */
/* -------------------------------------------------------------------------- */

const AZLABS_BASE = 'https://azlabs.ai/api/v1/grocery';
const GROCERY_CACHE_MS = 6 * 3_600_000;
const STORES_CACHE_MS = 7 * 86_400_000;

export interface GroceryStore {
  id: string;
  name: string;
  included_in_plan: boolean;
}

export interface GroceryOffer {
  store_id: string;
  store_name: string;
  product_name: string;
  brand: string | null;
  price_cents: number;
  currency: string;
  unit_price_text: string | null;
  pack_text: string | null;
  stock_state: string | null;
  fetched_at: string | null;
  is_last_known: boolean;
}

export interface GroceryCompareResult {
  configured: boolean;
  query: string;
  country: string;
  offers: GroceryOffer[];
  cached: boolean;
}

export interface GroceryStoresResult {
  configured: boolean;
  country: string;
  stores: GroceryStore[];
  cached: boolean;
}

function normCountry(country?: string | null): string {
  const c = (country ?? 'NZ').trim().toLowerCase();
  return /^[a-z]{2}$/.test(c) ? c : 'nz';
}

async function readGroceryCache<T>(db: D1Database, key: string, ttlMs: number): Promise<T | null> {
  const row = await db.prepare('SELECT data, fetched_at FROM grocery_cache WHERE cache_key = ?').bind(key).first<{ data: string; fetched_at: string }>();
  if (!row) return null;
  if (Date.now() - Date.parse(row.fetched_at) >= ttlMs) return null;
  try {
    return JSON.parse(row.data) as T;
  } catch {
    return null;
  }
}

async function writeGroceryCache(db: D1Database, key: string, value: unknown): Promise<void> {
  await db
    .prepare('INSERT INTO grocery_cache (cache_key, data, fetched_at) VALUES (?, ?, ?) ON CONFLICT (cache_key) DO UPDATE SET data = excluded.data, fetched_at = excluded.fetched_at')
    .bind(key, JSON.stringify(value), new Date().toISOString())
    .run();
}

async function fetchAzLabs(url: string, apiKey: string, fetcher: Fetch): Promise<unknown> {
  const res = await fetcher(url, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'X-AZLabs-Client': 'direct',
    },
  }).catch(() => null);
  if (!res) throw new HttpError(500, 'internal', 'Grocery price lookup is unavailable right now.');
  if (res.status === 401 || res.status === 403) {
    throw new HttpError(500, 'internal', 'AZ Labs API key was rejected. Check AZLABS_API_KEY.');
  }
  if (res.status === 429) {
    throw new HttpError(429, 'rate_limited', 'Grocery API rate limit reached. Try again in a moment.');
  }
  if (!res.ok) throw new HttpError(500, 'internal', 'Grocery price lookup failed.');
  return res.json().catch(() => null);
}

type JsonRecord = Record<string, unknown>;
function asRecord(v: unknown): JsonRecord | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as JsonRecord) : null;
}

function pickStr(r: JsonRecord, keys: string[]): string | null {
  for (const k of keys) {
    const v = r[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return null;
}

function parsePriceCents(r: JsonRecord): { cents: number; currency: string | null } | null {
  const directCents = r['priceCents'] ?? r['price_cents'] ?? r['amountCents'];
  if (typeof directCents === 'number' && Number.isFinite(directCents) && directCents >= 0) {
    return { cents: Math.round(directCents), currency: pickStr(r, ['currency']) };
  }
  const rawPrice = r['price'] ?? r['amount'] ?? r['currentPrice'] ?? r['salePrice'];
  if (typeof rawPrice === 'number' && Number.isFinite(rawPrice) && rawPrice >= 0) {
    return { cents: Math.round(rawPrice * 100), currency: pickStr(r, ['currency']) };
  }
  if (typeof rawPrice === 'string') {
    const n = Number(rawPrice.replace(/[^0-9.]/g, ''));
    if (Number.isFinite(n) && n >= 0) return { cents: Math.round(n * 100), currency: pickStr(r, ['currency']) };
  }
  const priceObj = asRecord(rawPrice);
  if (priceObj) {
    const nested = parsePriceCents(priceObj);
    if (nested) return { cents: nested.cents, currency: nested.currency ?? pickStr(r, ['currency']) };
  }
  return null;
}

function formatStoreName(raw: string): string {
  // Turn identifiers like "nz_woolworths" or "woolworths-nz" into readable names if no display name was provided.
  const cleaned = raw.replace(/^[a-z]{2}[_-]/i, '').replace(/[_-]+/g, ' ').trim();
  if (!cleaned) return raw;
  return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function extractOffer(raw: unknown, fallbackProduct: string | null, isLastKnown: boolean, defaultCurrency: string): GroceryOffer | null {
  const r = asRecord(raw);
  if (!r) return null;
  const price = parsePriceCents(r);
  if (!price) return null;

  const storeObj = asRecord(r['store']) ?? asRecord(r['retailer']);
  const storeId = (storeObj ? pickStr(storeObj, ['id', 'slug', 'code']) : null) ?? pickStr(r, ['storeId', 'store_id', 'retailerId', 'store', 'retailer']);
  const storeName =
    (storeObj ? pickStr(storeObj, ['name', 'displayName', 'title']) : null) ??
    pickStr(r, ['storeName', 'store_name', 'retailerName']) ??
    (storeId ? formatStoreName(storeId) : null);
  if (!storeId && !storeName) return null;

  const prodObj = asRecord(r['product']);
  const productName =
    (prodObj ? pickStr(prodObj, ['title', 'name', 'productName']) : null) ??
    pickStr(r, ['title', 'name', 'productName', 'product']) ??
    fallbackProduct;
  if (!productName) return null;

  const unitRaw = r['unitPrice'] ?? r['normalizedPrice'] ?? r['unit_price'];
  let unitPriceText: string | null = null;
  if (typeof unitRaw === 'string' && unitRaw.trim()) unitPriceText = unitRaw.trim();
  else if (typeof unitRaw === 'number' && Number.isFinite(unitRaw)) unitPriceText = `$${unitRaw.toFixed(2)}`;
  else {
    const uObj = asRecord(unitRaw);
    if (uObj) {
      const amt = typeof uObj['amount'] === 'number' ? `$${uObj['amount'].toFixed(2)}` : pickStr(uObj, ['formatted', 'text']);
      const unit = pickStr(uObj, ['unit', 'per']);
      if (amt) unitPriceText = unit ? `${amt}/${unit}` : amt;
    }
  }

  return {
    store_id: storeId ?? storeName!.toLowerCase().replace(/\s+/g, '_'),
    store_name: storeName ?? formatStoreName(storeId!),
    product_name: productName,
    brand: (prodObj ? pickStr(prodObj, ['brand']) : null) ?? pickStr(r, ['brand']),
    price_cents: price.cents,
    currency: (price.currency ?? defaultCurrency).toUpperCase(),
    unit_price_text: unitPriceText,
    pack_text: pickStr(r, ['packSize', 'pack_size', 'size', 'quantity']),
    stock_state: pickStr(r, ['stockState', 'stock_state', 'availability']),
    fetched_at: pickStr(r, ['fetchedAt', 'observedAt', 'pricedAt', 'fetched_at']),
    is_last_known: isLastKnown,
  };
}

export function normalizeGroceryOffers(payload: unknown, country: string): GroceryOffer[] {
  const defaultCurrency = country === 'nz' ? 'NZD' : country === 'au' ? 'AUD' : country === 'za' ? 'ZAR' : country === 'us' ? 'USD' : 'NZD';
  const offers: GroceryOffer[] = [];
  const root = asRecord(payload);
  const topList = Array.isArray(payload) ? payload : null;

  const collectFromArray = (arr: unknown[], fallbackProduct: string | null, isLastKnown: boolean) => {
    for (const entry of arr) {
      const r = asRecord(entry);
      if (!r) continue;
      // Either a direct offer or a match group with nested offers/prices.
      const nested = r['offers'] ?? r['prices'] ?? r['stores'] ?? r['retailers'];
      const prodTitle = pickStr(r, ['title', 'name', 'productName', 'query']) ?? fallbackProduct;
      if (Array.isArray(nested)) {
        for (const sub of nested) {
          const o = extractOffer(sub, prodTitle, isLastKnown, defaultCurrency);
          if (o) offers.push(o);
        }
      } else {
        const o = extractOffer(r, prodTitle, isLastKnown, defaultCurrency);
        if (o) offers.push(o);
      }
    }
  };

  if (topList) {
    collectFromArray(topList, null, false);
  } else if (root) {
    for (const key of ['matches', 'offers', 'results', 'products', 'items', 'data']) {
      const val = root[key];
      if (Array.isArray(val)) collectFromArray(val, null, false);
    }
    const lastKnown = root['lastKnownPrices'];
    if (Array.isArray(lastKnown)) collectFromArray(lastKnown, null, true);
  }

  // Deduplicate by (store_id, product_name, price_cents) and sort cheapest first.
  const seen = new Set<string>();
  return offers
    .filter((o) => {
      const k = `${o.store_id}|${o.product_name}|${o.price_cents}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => a.price_cents - b.price_cents);
}

export async function listGroceryStores(
  db: D1Database,
  apiKey: string | undefined,
  country?: string | null,
  options: { refresh?: boolean; fetcher?: Fetch } = {},
): Promise<GroceryStoresResult> {
  const cc = normCountry(country);
  if (!apiKey?.trim()) return { configured: false, country: cc, stores: [], cached: false };

  const cacheKey = `stores:${cc}`;
  if (!options.refresh) {
    const cached = await readGroceryCache<GroceryStore[]>(db, cacheKey, STORES_CACHE_MS);
    if (cached) return { configured: true, country: cc, stores: cached, cached: true };
  }

  const raw = await fetchAzLabs(`${AZLABS_BASE}/stores?country=${encodeURIComponent(cc)}`, apiKey.trim(), options.fetcher ?? fetch);
  const root = asRecord(raw);
  const arr = Array.isArray(raw) ? raw : ((root?.['stores'] ?? root?.['data'] ?? root?.['results'] ?? []) as unknown[]);
  const stores: GroceryStore[] = [];
  if (Array.isArray(arr)) {
    for (const item of arr) {
      const r = asRecord(item);
      if (!r) continue;
      const id = pickStr(r, ['id', 'slug', 'code']);
      const name = pickStr(r, ['name', 'displayName', 'title']);
      if (!id || !name) continue;
      const included = r['includedInPlan'] === undefined ? true : Boolean(r['includedInPlan']);
      stores.push({ id, name, included_in_plan: included });
    }
  }
  await writeGroceryCache(db, cacheKey, stores);
  return { configured: true, country: cc, stores, cached: false };
}

export async function compareGroceryPrices(
  db: D1Database,
  apiKey: string | undefined,
  query: string,
  country?: string | null,
  options: { store?: string | null; refresh?: boolean; fetcher?: Fetch } = {},
): Promise<GroceryCompareResult> {
  const q = query.trim();
  const cc = normCountry(country);
  if (!apiKey?.trim()) return { configured: false, query: q, country: cc, offers: [], cached: false };

  const store = options.store?.trim() || null;
  const cacheKey = store ? `search:${cc}:${store}:${q.toLowerCase()}` : `compare:${cc}:${q.toLowerCase()}`;
  if (!options.refresh) {
    const cached = await readGroceryCache<GroceryOffer[]>(db, cacheKey, GROCERY_CACHE_MS);
    if (cached) return { configured: true, query: q, country: cc, offers: cached, cached: true };
  }

  const endpoint = store
    ? `${AZLABS_BASE}/search?q=${encodeURIComponent(q)}&country=${encodeURIComponent(cc)}&store=${encodeURIComponent(store)}`
    : `${AZLABS_BASE}/compare?q=${encodeURIComponent(q)}&country=${encodeURIComponent(cc)}`;
  const raw = await fetchAzLabs(endpoint, apiKey.trim(), options.fetcher ?? fetch);
  const offers = normalizeGroceryOffers(raw, cc);
  await writeGroceryCache(db, cacheKey, offers);
  return { configured: true, query: q, country: cc, offers, cached: false };
}

lookup.get('/grocery/stores', async (c) => {
  const refresh = c.req.query('refresh') === '1';
  return c.json(await listGroceryStores(c.env.DB, c.env.AZLABS_API_KEY, c.req.query('country'), { refresh }));
});

lookup.get('/grocery/compare', async (c) => {
  const q = (c.req.query('q') ?? '').trim();
  if (q.length < 2) throw new HttpError(400, 'bad_request', 'Enter at least 2 characters to compare prices.');
  if (q.length > 120) throw new HttpError(400, 'bad_request', 'Query is too long.');
  const refresh = c.req.query('refresh') === '1';
  return c.json(await compareGroceryPrices(c.env.DB, c.env.AZLABS_API_KEY, q, c.req.query('country'), { refresh }));
});

lookup.get('/grocery/search', async (c) => {
  const q = (c.req.query('q') ?? '').trim();
  if (q.length < 2) throw new HttpError(400, 'bad_request', 'Enter at least 2 characters to search.');
  if (q.length > 120) throw new HttpError(400, 'bad_request', 'Query is too long.');
  const refresh = c.req.query('refresh') === '1';
  const store = c.req.query('store') ?? null;
  return c.json(await compareGroceryPrices(c.env.DB, c.env.AZLABS_API_KEY, q, c.req.query('country'), { store, refresh }));
});
