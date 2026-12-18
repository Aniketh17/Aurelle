import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { compareGroceryPrices, listGroceryStores, lookupBarcode, normalizeGroceryOffers } from '../src/lookup.ts';
import { makeClient, resetDb, startHarness, type Harness } from './helpers.ts';

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
}, 60_000);
afterAll(async () => h?.proxy.dispose());
beforeEach(async () => resetDb(h.env.DB));

function fakeFetch(responses: Record<string, { status: number; body?: unknown }>) {
  const calls: { url: string; ua: string | null }[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, ua: new Headers(init?.headers).get('User-Agent') });
    const host = url.includes('openfoodfacts') ? 'food' : 'products';
    const r = responses[host] ?? { status: 404 };
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status });
  }) as typeof fetch;
  return { f, calls };
}

describe('barcode lookup', () => {
  it('finds a food product, parses its size, sends our User-Agent, and caches', async () => {
    const { f, calls } = fakeFetch({ food: { status: 200, body: { status: 1, product: { product_name: 'Blue Milk', brands: 'Anchor, Fonterra', quantity: '2 L' } } } });
    const r = await lookupBarcode(h.env.DB, '9414111000016', f);
    expect(r).toMatchObject({ found: true, name: 'Blue Milk', brand: 'Anchor', quantity: { qty: 2, unit: 'l' }, source: 'openfoodfacts' });
    expect(calls[0]!.ua).toMatch(/^Aurelle\//);
    const again = await lookupBarcode(h.env.DB, '9414111000016', fakeFetch({}).f);
    expect(again.name).toBe('Blue Milk'); // served from cache, no network
  });

  it('falls back to Open Products Facts for household items', async () => {
    const { f } = fakeFetch({ food: { status: 404 }, products: { status: 200, body: { status: 1, product: { product_name: 'Dish Liquid', quantity: '500ml' } } } });
    expect(await lookupBarcode(h.env.DB, '9300000000001', f)).toMatchObject({ found: true, source: 'openproductsfacts', category_hint: 'household' });
  });

  it('reports not found without failing', async () => {
    const { f } = fakeFetch({});
    expect((await lookupBarcode(h.env.DB, '1234567890123', f)).found).toBe(false);
  });

  it('requires sign-in and a numeric code over HTTP', async () => {
    const c = makeClient(h.env);
    expect((await c.call('/api/lookup/barcode/9414111000016')).status).toBe(401);
    const cookie = await c.login();
    expect((await c.call('/api/lookup/barcode/abc', { cookie })).status).toBe(400);
  });
});

describe('azlabs grocery lookup', () => {
  it('returns configured: false when AZLABS_API_KEY is not set', async () => {
    const stores = await listGroceryStores(h.env.DB, undefined, 'NZ');
    expect(stores).toEqual({ configured: false, country: 'nz', stores: [], cached: false });
    const cmp = await compareGroceryPrices(h.env.DB, '', 'Whole Milk 2L', 'NZ');
    expect(cmp).toEqual({ configured: false, query: 'Whole Milk 2L', country: 'nz', offers: [], cached: false });
  });

  it('normalizes multi-store compare responses and sorts cheapest first', () => {
    const offers = normalizeGroceryOffers(
      {
        matches: [
          {
            title: 'Anchor Blue Milk 2L',
            offers: [
              { store: { id: 'nz_woolworths', name: 'Woolworths' }, price: 5.4, currency: 'NZD', unitPrice: { amount: 2.7, unit: 'L' }, stockState: 'in_stock' },
              { store: { id: 'nz_paknsave', name: "PAK'nSAVE" }, price: 4.79, currency: 'NZD', unitPrice: '$2.40/L' },
            ],
          },
        ],
        lastKnownPrices: [
          { store: 'nz_newworld', product: 'Anchor Blue Milk 2L', price: { amount: 5.69, currency: 'NZD' } },
        ],
      },
      'nz',
    );
    expect(offers).toHaveLength(3);
    expect(offers[0]).toMatchObject({ store_id: 'nz_paknsave', store_name: "PAK'nSAVE", price_cents: 479, is_last_known: false });
    expect(offers[1]).toMatchObject({ store_id: 'nz_woolworths', store_name: 'Woolworths', price_cents: 540, unit_price_text: '$2.70/L', stock_state: 'in_stock' });
    expect(offers[2]).toMatchObject({ store_id: 'nz_newworld', store_name: 'Newworld', price_cents: 569, is_last_known: true });
  });

  it('queries azlabs.ai with Bearer + X-AZLabs-Client headers and caches results', async () => {
    const calls: { url: string; auth: string | null; client: string | null }[] = [];
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const h = new Headers(init?.headers);
      calls.push({ url: String(input), auth: h.get('Authorization'), client: h.get('X-AZLabs-Client') });
      return new Response(
        JSON.stringify({
          matches: [
            { store: { id: 'nz_woolworths', name: 'Woolworths' }, title: 'Bananas 1kg', price: 3.99, currency: 'NZD' },
          ],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const first = await compareGroceryPrices(h.env.DB, 'test-key', 'Bananas', 'NZ', { fetcher });
    expect(first.configured).toBe(true);
    expect(first.cached).toBe(false);
    expect(first.offers[0]).toMatchObject({ store_name: 'Woolworths', price_cents: 399 });
    expect(calls[0]).toMatchObject({
      url: 'https://azlabs.ai/api/v1/grocery/compare?q=Bananas&country=nz',
      auth: 'Bearer test-key',
      client: 'direct',
    });

    // Second call uses D1 cache without hitting fetch.
    const second = await compareGroceryPrices(h.env.DB, 'test-key', 'bananas', 'nz', { fetcher });
    expect(second.cached).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it('requires sign-in and valid query over HTTP', async () => {
    const c = makeClient(h.env);
    expect((await c.call('/api/lookup/grocery/compare?q=milk')).status).toBe(401);
    const cookie = await c.login();
    expect((await c.call('/api/lookup/grocery/compare?q=a', { cookie })).status).toBe(400);
    const res = await c.call('/api/lookup/grocery/stores?country=NZ', { cookie });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ configured: false, country: 'nz', stores: [] });
  });
});
