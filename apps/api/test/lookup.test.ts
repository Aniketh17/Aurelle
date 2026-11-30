import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lookupBarcode } from '../src/lookup.ts';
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
