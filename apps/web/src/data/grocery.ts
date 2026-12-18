import type { RowOf } from '@aurelle/contracts';
import { api } from './api.ts';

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

export interface StoreBasketSummary {
  store_id: string;
  store_name: string;
  total_cents: number;
  matched_count: number;
  total_items: number;
  /** Map from list_item.id to the best offer at this store. */
  offers_by_item: Record<string, GroceryOffer>;
  missing_item_names: string[];
}

export function compareGroceryItem(query: string, country = 'NZ', refresh = false, signal?: AbortSignal): Promise<GroceryCompareResult> {
  const params = new URLSearchParams({ q: query.trim(), country });
  if (refresh) params.set('refresh', '1');
  return api<GroceryCompareResult>(`/lookup/grocery/compare?${params.toString()}`, { signal });
}

export function fetchGroceryStores(country = 'NZ', refresh = false): Promise<GroceryStoresResult> {
  const params = new URLSearchParams({ country });
  if (refresh) params.set('refresh', '1');
  return api<GroceryStoresResult>(`/lookup/grocery/stores?${params.toString()}`);
}

export function storeNamesMatch(a: string, b: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return false;
  return na === nb || na.includes(nb) || nb.includes(na);
}

/** Pick the cheapest offer for the preferred store (if given), otherwise the cheapest overall. */
export function pickOfferForStore(offers: GroceryOffer[], preferredStoreName?: string | null): GroceryOffer | undefined {
  if (offers.length === 0) return undefined;
  if (preferredStoreName) {
    const atStore = offers.find((o) => storeNamesMatch(o.store_name, preferredStoreName) || storeNamesMatch(o.store_id, preferredStoreName));
    if (atStore) return atStore;
  }
  return offers[0];
}

/**
 * Compare a whole list of items across all available stores from azlabs.ai.
 * Queries items in small concurrent batches to respect rate limits.
 */
export async function compareBasketAcrossStores(
  items: RowOf<'list_items'>[],
  country = 'NZ',
  refresh = false,
  signal?: AbortSignal,
): Promise<{ configured: boolean; stores: StoreBasketSummary[]; itemOffers: Record<string, GroceryOffer[]> }> {
  const itemOffers: Record<string, GroceryOffer[]> = {};
  let configured = true;

  const BATCH = 4;
  for (let i = 0; i < items.length; i += BATCH) {
    if (signal?.aborted) break;
    const slice = items.slice(i, i + BATCH);
    const results = await Promise.all(
      slice.map(async (item) => {
        const res = await compareGroceryItem(item.name, country, refresh, signal);
        return { item, res };
      }),
    );
    for (const { item, res } of results) {
      if (!res.configured) {
        configured = false;
        return { configured: false, stores: [], itemOffers: {} };
      }
      itemOffers[item.id] = res.offers;
    }
  }

  // Discover all stores present across the item offers.
  const storeMeta = new Map<string, string>();
  for (const offers of Object.values(itemOffers)) {
    for (const o of offers) {
      if (!storeMeta.has(o.store_id)) storeMeta.set(o.store_id, o.store_name);
    }
  }

  const summaries: StoreBasketSummary[] = [];
  for (const [store_id, store_name] of storeMeta.entries()) {
    const offers_by_item: Record<string, GroceryOffer> = {};
    const missing_item_names: string[] = [];
    let total_cents = 0;

    for (const item of items) {
      const offers = itemOffers[item.id] ?? [];
      // Offers are sorted cheapest first, so find() gives the lowest-priced match at this store.
      const match = offers.find((o) => o.store_id === store_id || storeNamesMatch(o.store_name, store_name));
      if (match) {
        offers_by_item[item.id] = match;
        total_cents += match.price_cents;
      } else {
        missing_item_names.push(item.name);
      }
    }

    summaries.push({
      store_id,
      store_name,
      total_cents,
      matched_count: Object.keys(offers_by_item).length,
      total_items: items.length,
      offers_by_item,
      missing_item_names,
    });
  }

  // Rank stores by highest coverage first, then lowest total price.
  summaries.sort((a, b) => b.matched_count - a.matched_count || a.total_cents - b.total_cents);
  return { configured, stores: summaries, itemOffers };
}
