import { useEffect, useState } from 'react';
import { RefreshCw, Store } from 'lucide-react';
import type { RowOf } from '@aurelle/contracts';
import { ApiError, NetworkError } from '../../data/api.ts';
import { compareBasketAcrossStores, storeNamesMatch, type StoreBasketSummary } from '../../data/grocery.ts';
import { OpRejected, submit } from '../../data/ops.ts';
import type { ShoppingData } from '../../data/shopping.ts';
import { cn } from '../../lib/cn.ts';
import { Amount } from '../../ui/Amount.tsx';
import { Button, Spinner } from '../../ui/Button.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { useToast } from '../../ui/Toast.tsx';

export function CompareStoresSheet({
  open,
  onClose,
  list,
  items,
  S,
  country,
}: {
  open: boolean;
  onClose: () => void;
  list: RowOf<'shopping_lists'>;
  items: RowOf<'list_items'>[];
  S: ShoppingData;
  country: string;
}) {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stores, setStores] = useState<StoreBasketSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  async function load(refresh = false, signal?: AbortSignal) {
    if (items.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const res = await compareBasketAcrossStores(items, country, refresh, signal);
      if (signal?.aborted) return;
      setConfigured(res.configured);
      setStores(res.stores);
      setSelectedId((prev) => (prev && res.stores.some((s) => s.store_id === prev) ? prev : (res.stores[0]?.store_id ?? null)));
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof NetworkError ? 'You’re offline — connect to compare store prices.' : err instanceof ApiError ? err.message : 'Couldn’t load store prices.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    const ac = new AbortController();
    void load(false, ac.signal);
    return () => ac.abort();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = stores.find((s) => s.store_id === selectedId) ?? stores[0] ?? null;
  const currentStoreName = list.store_id ? S.storeById.get(list.store_id)?.name : null;

  async function applyStorePrices(store: StoreBasketSummary) {
    setApplying(true);
    try {
      let updated = 0;
      for (const item of items) {
        const offer = store.offers_by_item[item.id];
        if (!offer) continue;
        await submit('list_item.upsert', {
          id: item.id,
          list_id: item.list_id,
          product_id: item.product_id,
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          priority: item.priority,
          status: item.status === 'bought' ? 'open' : item.status,
          expected_price_cents: offer.price_cents,
          actual_price_cents: item.actual_price_cents,
          source: item.source,
        });
        updated++;
      }
      const matchedLocalStore = S.stores.find((s) => storeNamesMatch(s.name, store.store_name));
      if (matchedLocalStore && matchedLocalStore.id !== list.store_id) {
        await submit('list.upsert', {
          id: list.id,
          name: list.name,
          store_id: matchedLocalStore.id,
          budget_cents: list.budget_cents,
          status: list.status,
        });
      }
      toast({ message: `Updated ${updated} ${updated === 1 ? 'price' : 'prices'} from ${store.store_name}.` });
      onClose();
    } catch (err) {
      toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t apply prices.', tone: 'critical' });
    } finally {
      setApplying(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Compare stores" description={`Live prices for ${items.length} ${items.length === 1 ? 'item' : 'items'} via azlabs.ai`}>
      <div className="flex flex-col gap-5 pt-3 pb-2">
        {loading ? (
          <div className="flex items-center justify-center gap-2.5 py-10 type-body-sm text-muted">
            <Spinner /> Checking prices across stores…
          </div>
        ) : !configured ? (
          <div className="rounded-control bg-sunken px-4 py-4 type-body-sm text-muted">
            <p className="font-medium text-ink">Live grocery pricing isn’t configured yet.</p>
            <p className="mt-1">Get a free API key at azlabs.ai/account and set AZLABS_API_KEY on the server to compare Woolworths and other stores automatically.</p>
          </div>
        ) : error ? (
          <div className="flex flex-col gap-3 rounded-control bg-sunken px-4 py-4">
            <p className="type-body-sm text-critical">{error}</p>
            <Button size="sm" variant="quiet" onClick={() => void load(true)}>
              Try again
            </Button>
          </div>
        ) : stores.length === 0 ? (
          <div className="rounded-control bg-sunken px-4 py-4 type-body-sm text-muted">
            No store matches found for the items on this list. Try more specific product names (e.g. “Whole Milk 2L”).
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <p className="type-caption text-muted">Tap a store to inspect items</p>
              <Button size="sm" variant="quiet" icon={<RefreshCw className="size-3.5" strokeWidth={1.75} />} onClick={() => void load(true)}>
                Refresh
              </Button>
            </div>

            <div className="flex flex-col gap-2">
              {stores.map((s, idx) => {
                const isSelected = selected?.store_id === s.store_id;
                const isCurrent = currentStoreName ? storeNamesMatch(currentStoreName, s.store_name) : false;
                return (
                  <button
                    key={s.store_id}
                    type="button"
                    onClick={() => setSelectedId(s.store_id)}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-control border px-4 py-3 text-left transition-colors',
                      isSelected ? 'border-gold bg-gold-soft/40' : 'border-line bg-surface hover:bg-sunken',
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Store className="size-4 shrink-0 text-muted" strokeWidth={1.5} />
                        <span className="truncate font-medium text-ink">{s.store_name}</span>
                        {idx === 0 && <span className="rounded-full bg-positive/15 px-2 py-0.5 text-[0.6875rem] font-medium text-positive">Best basket</span>}
                        {isCurrent && <span className="rounded-full bg-sunken px-2 py-0.5 text-[0.6875rem] text-muted">Current</span>}
                      </div>
                      <p className="mt-0.5 type-caption font-normal text-muted">
                        {s.matched_count} of {s.total_items} {s.total_items === 1 ? 'item' : 'items'} matched
                      </p>
                    </div>
                    <Amount cents={s.total_cents} size="sm" />
                  </button>
                );
              })}
            </div>

            {selected && (
              <div className="flex flex-col gap-3 rounded-control border border-line bg-sunken/50 p-3.5">
                <div className="flex items-baseline justify-between">
                  <span className="type-overline text-muted">{selected.store_name} breakdown</span>
                  <Amount cents={selected.total_cents} size="sm" />
                </div>
                <div className="flex flex-col divide-y divide-line">
                  {items.map((item) => {
                    const offer = selected.offers_by_item[item.id];
                    return (
                      <div key={item.id} className="flex items-center justify-between gap-3 py-2">
                        <div className="min-w-0">
                          <p className="truncate text-[0.875rem] text-ink">{item.name}</p>
                          <p className="truncate type-caption font-normal text-muted">
                            {offer ? (
                              <>
                                {offer.product_name}
                                {offer.unit_price_text ? ` · ${offer.unit_price_text}` : ''}
                                {offer.is_last_known ? ' · last known' : ''}
                              </>
                            ) : (
                              'No match at this store'
                            )}
                          </p>
                        </div>
                        {offer ? <Amount cents={offer.price_cents} size="sm" tone="muted" /> : <span className="type-caption text-faint">—</span>}
                      </div>
                    );
                  })}
                </div>
                <Button variant="primary" size="lg" full loading={applying} disabled={selected.matched_count === 0} onClick={() => void applyStorePrices(selected)}>
                  Use {selected.store_name} prices
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
