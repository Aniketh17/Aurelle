import { useLiveQuery } from 'dexie-react-hooks';
import { live } from '@aurelle/core';
import type { RowOf } from '@aurelle/contracts';
import { db } from './db.ts';

export interface ShoppingData {
  lists: RowOf<'shopping_lists'>[];
  items: RowOf<'list_items'>[];
  products: RowOf<'products'>[];
  purchases: RowOf<'purchases'>[];
  purchaseItems: RowOf<'purchase_items'>[];
  prices: RowOf<'price_observations'>[];
  stores: RowOf<'stores'>[];
  locations: RowOf<'locations'>[];
  lots: RowOf<'inventory_lots'>[];
  movements: RowOf<'inventory_movements'>[];
  productById: Map<string, RowOf<'products'>>;
  storeById: Map<string, RowOf<'stores'>>;
}

export function useShopping(): ShoppingData | undefined {
  return useLiveQuery(async () => {
    const [lists, items, products, purchases, purchaseItems, prices, stores, locations, lots, movements] = await Promise.all([
      db.shopping_lists.toArray(),
      db.list_items.toArray(),
      db.products.toArray(),
      db.purchases.toArray(),
      db.purchase_items.toArray(),
      db.price_observations.toArray(),
      db.stores.orderBy('sort_order').toArray(),
      db.locations.orderBy('sort_order').toArray(),
      db.inventory_lots.toArray(),
      db.inventory_movements.toArray(),
    ]);
    return {
      lists: live(lists),
      items: live(items),
      products: live(products),
      purchases: live(purchases),
      purchaseItems: live(purchaseItems),
      prices: live(prices),
      stores: live(stores),
      locations: live(locations),
      lots: live(lots),
      movements: live(movements),
      productById: new Map(products.map((p) => [p.id, p])),
      storeById: new Map(stores.map((s) => [s.id, s])),
    };
  }, []);
}

/** Most recent observed price for a product (optionally at a store). */
export function lastPrice(S: ShoppingData, productId: string | null, storeId?: string | null): RowOf<'price_observations'> | undefined {
  if (!productId) return undefined;
  const all = S.prices.filter((p) => p.product_id === productId).sort((a, b) => b.observed_on.localeCompare(a.observed_on) || b.created_at.localeCompare(a.created_at));
  return (storeId && all.find((p) => p.store_id === storeId)) || all[0];
}
