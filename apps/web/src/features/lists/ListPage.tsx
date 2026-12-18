import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, Barcode, Check, Plus, Scale } from 'lucide-react';
import { formatMoney, formatQty, parseMoney, uuidv7, type Unit } from '@aurelle/core';
import type { RowOf } from '@aurelle/contracts';
import { useDashboard } from '../../data/dashboard.ts';
import { compareGroceryItem, pickOfferForStore, type GroceryOffer } from '../../data/grocery.ts';
import { useSettings } from '../../data/hooks.ts';
import { useLedger } from '../../data/ledger.ts';
import { OpRejected, submit } from '../../data/ops.ts';
import { lastPrice, useShopping } from '../../data/shopping.ts';
import { cn } from '../../lib/cn.ts';
import { Amount } from '../../ui/Amount.tsx';
import { Button, IconButton, Spinner } from '../../ui/Button.tsx';
import { Field } from '../../ui/Field.tsx';
import { AmountField, SelectField } from '../../ui/Inputs.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { Skeleton } from '../../ui/Skeleton.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { NotFound } from '../../app/errors.tsx';
import { CheckoutSheet } from './CheckoutSheet.tsx';
import { CompareStoresSheet } from './CompareStoresSheet.tsx';
import { ProductSheet, UNIT_OPTIONS } from './ProductSheet.tsx';
import { Scanner } from './Scanner.tsx';

type Item = RowOf<'list_items'>;
const GROUPS: { key: Item['priority']; label: string }[] = [
  { key: 'out', label: 'Completely out' },
  { key: 'need', label: 'Need' },
  { key: 'low', label: 'Running low' },
  { key: 'optional', label: 'Optional' },
];

export function ListPage() {
  const { id } = useParams();
  const S = useShopping();
  const L = useLedger();
  const settings = useSettings();
  const d = useDashboard(L, settings);
  const toast = useToast();
  const [text, setText] = useState('');
  const [scanning, setScanning] = useState(false);
  const [barcode, setBarcode] = useState<string | null>(null);
  const [editing, setEditing] = useState<Item | null>(null);
  const [checkout, setCheckout] = useState(false);
  const [comparing, setComparing] = useState(false);

  const list = S?.lists.find((l) => l.id === id);
  const items = useMemo(() => (S && list ? S.items.filter((i) => i.list_id === list.id) : []), [S, list]);
  const suggestions = useMemo(() => {
    if (!S || text.trim().length < 2) return [];
    const q = text.trim().toLowerCase();
    return S.products.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 5);
  }, [S, text]);

  if (!S || !L) return <Skeleton className="h-64 w-full rounded-card" />;
  if (!list) return <NotFound />;

  const open = items.filter((i) => i.status === 'open');
  const cart = items.filter((i) => i.status === 'in_cart');
  const price = (i: Item) => i.actual_price_cents ?? i.expected_price_cents ?? 0;
  const expected = [...open, ...cart].reduce((s, i) => s + price(i), 0);
  const inCart = cart.reduce((s, i) => s + price(i), 0);
  const groceriesLeft = d?.budgets.find((b) => b.category_id === 'groceries')?.remaining;

  async function addItem(name: string, product: RowOf<'products'> | null, qty?: { qty: number; unit: Unit } | null, source: Item['source'] = 'manual') {
    const lp = lastPrice(S!, product?.id ?? null, list!.store_id);
    try {
      // Every list item becomes a product, so it can be stocked in the pantry and price-tracked.
      if (!product) {
        const pid = uuidv7();
        await submit('product.upsert', { id: pid, name, brand: null, barcode: null, product_category: 'food', expense_category_id: 'groceries', unit: qty?.unit ?? 'each', pack_qty: null, pack_unit: null, external_source: null });
        product = { id: pid, unit: qty?.unit ?? 'each', pack_qty: null, pack_unit: null } as RowOf<'products'>;
      }
      const itemId = uuidv7();
      const itemQty = qty?.qty ?? product?.pack_qty ?? 1;
      const itemUnit = qty?.unit ?? product?.pack_unit ?? product?.unit ?? 'each';
      await submit('list_item.upsert', {
        id: itemId,
        list_id: list!.id,
        product_id: product?.id ?? null,
        name,
        quantity: itemQty,
        unit: itemUnit,
        priority: 'need',
        status: 'open',
        expected_price_cents: lp?.price_cents ?? null,
        actual_price_cents: null,
        source,
      });
      setText('');

      // If we don't have a local price yet, try fetching live pricing from azlabs.ai in the background.
      if (lp?.price_cents === undefined) {
        const preferredStore = list!.store_id ? S!.storeById.get(list!.store_id)?.name : null;
        void compareGroceryItem(name, settings.country)
          .then((res) => {
            const offer = res.configured ? pickOfferForStore(res.offers, preferredStore) : undefined;
            if (!offer) return;
            return submit('list_item.upsert', {
              id: itemId,
              list_id: list!.id,
              product_id: product?.id ?? null,
              name,
              quantity: itemQty,
              unit: itemUnit,
              priority: 'need',
              status: 'open',
              expected_price_cents: offer.price_cents,
              actual_price_cents: null,
              source,
            });
          })
          .catch(() => {});
      }
    } catch (err) {
      toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t add.', tone: 'critical' });
    }
  }

  const toggle = (i: Item) =>
    submit('list_item.upsert', {
      id: i.id,
      list_id: i.list_id,
      product_id: i.product_id,
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
      priority: i.priority,
      status: i.status === 'in_cart' ? 'open' : 'in_cart',
      expected_price_cents: i.expected_price_cents,
      actual_price_cents: i.actual_price_cents,
      source: i.source,
    });

  const row = (i: Item) => (
    <div key={i.id} className="flex min-h-15 items-center gap-3 border-b border-line py-2 last:border-b-0">
      <button
        type="button"
        role="checkbox"
        aria-checked={i.status === 'in_cart'}
        aria-label={`${i.name} in cart`}
        onClick={() => void toggle(i)}
        className={cn('flex size-11 shrink-0 items-center justify-center rounded-full border-2 transition-colors', i.status === 'in_cart' ? 'border-gold bg-gold text-on-gold' : 'border-line-strong')}
      >
        {i.status === 'in_cart' && <Check className="size-5" strokeWidth={2.5} />}
      </button>
      <button type="button" onClick={() => setEditing(i)} className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left">
        <span className="min-w-0">
          <span className={cn('block truncate text-[0.9375rem]', i.status === 'in_cart' && 'text-muted line-through decoration-line-strong')}>{i.name}</span>
          <span className="type-caption font-normal text-muted">{formatQty(i.quantity, i.unit)}</span>
        </span>
        {price(i) > 0 && <Amount cents={price(i)} kind={i.actual_price_cents === null ? 'forecast' : 'actual'} size="sm" tone="muted" />}
      </button>
    </div>
  );

  return (
    <>
      <Link to="/lists" className="mb-5 inline-flex items-center gap-1.5 type-body-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" strokeWidth={1.5} aria-hidden="true" /> Lists
      </Link>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="type-display-l">{list.name}</h1>
          {list.store_id && <p className="mt-1 type-body text-muted">{S.storeById.get(list.store_id)?.name}</p>}
        </div>
        {open.length + cart.length > 0 && (
          <Button size="sm" variant="quiet" icon={<Scale className="size-4" strokeWidth={1.75} />} onClick={() => setComparing(true)}>
            Compare stores
          </Button>
        )}
      </div>

      {/* Live totals: list total, cart, limits — always visible while shopping */}
      <div className="sticky top-[calc(var(--safe-top)+0.5rem)] z-20 mt-6 grid grid-cols-3 gap-2 rounded-card border border-line bg-surface/95 p-3 text-center shadow-md backdrop-blur-sm">
        <div>
          <p className="type-caption font-normal text-muted">List</p>
          <Amount cents={expected} kind="forecast" size="sm" />
        </div>
        <div>
          <p className="type-caption font-normal text-muted">In cart</p>
          <Amount cents={inCart} size="sm" tone={list.budget_cents && inCart > list.budget_cents ? 'critical' : 'ink'} />
        </div>
        <div>
          <p className="type-caption font-normal text-muted">{list.budget_cents ? 'Limit' : 'Groceries left'}</p>
          {list.budget_cents ? <Amount cents={list.budget_cents} size="sm" tone="muted" /> : groceriesLeft !== undefined ? <Amount cents={groceriesLeft} size="sm" tone={groceriesLeft < 0 ? 'critical' : 'muted'} /> : <span className="type-body-sm text-faint">—</span>}
        </div>
      </div>

      <form
        className="relative mt-6 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) {
            const exact = S.products.find((p) => p.name.toLowerCase() === text.trim().toLowerCase());
            void addItem(exact?.name ?? text.trim(), exact ?? null);
          }
        }}
      >
        <Field className="flex-1" label="Add an item" placeholder="e.g. Bananas" value={text} maxLength={80} autoComplete="off" enterKeyHint="done" onChange={(e) => setText(e.target.value)} />
        <IconButton label="Add" type="submit" className="mb-1 bg-surface shadow-sm" disabled={!text.trim()}>
          <Plus className="size-5" strokeWidth={1.75} />
        </IconButton>
        <IconButton label="Scan a barcode" className="mb-1 bg-surface shadow-sm" onClick={() => setScanning(true)}>
          <Barcode className="size-5" strokeWidth={1.5} />
        </IconButton>
        {suggestions.length > 0 && (
          <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-control border border-line bg-surface shadow-lg">
            {suggestions.map((p) => (
              <li key={p.id}>
                <button type="button" className="w-full px-4 py-3 text-left hover:bg-sunken" onClick={() => void addItem(p.name, p)}>
                  {p.name}
                  {p.brand && <span className="type-caption font-normal text-muted"> · {p.brand}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </form>

      <div className="mt-8 flex flex-col gap-8">
        {items.length === 0 && <p className="py-6 text-center type-body-sm text-muted">Add what you need — or scan a barcode.</p>}
        {GROUPS.map((g) => {
          const xs = open.filter((i) => i.priority === g.key);
          return xs.length ? (
            <section key={g.key} aria-label={g.label}>
              <h2 className={cn('mb-1 type-overline', g.key === 'out' ? 'text-critical' : 'text-muted')}>{g.label}</h2>
              {xs.map(row)}
            </section>
          ) : null;
        })}
        {cart.length > 0 && (
          <section aria-label="In cart">
            <h2 className="mb-1 type-overline text-positive">In cart · {cart.length}</h2>
            {cart.map(row)}
          </section>
        )}
      </div>

      {cart.length > 0 && (
        <div className="sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+1rem)] mt-8 lg:bottom-6">
          <Button variant="primary" size="lg" full onClick={() => setCheckout(true)}>
            Checkout · {cart.length} {cart.length === 1 ? 'item' : 'items'}
          </Button>
        </div>
      )}

      <Scanner
        open={scanning}
        onClose={() => setScanning(false)}
        onCode={(code) => {
          setScanning(false);
          setBarcode(code);
        }}
      />
      <ProductSheet
        barcode={barcode}
        products={S.products}
        onClose={() => setBarcode(null)}
        onSaved={(pid, name, qty) => {
          setBarcode(null);
          void addItem(name, S.productById.get(pid) ?? null, qty, 'scan');
          toast({ message: `${name} added.` });
        }}
      />
      <ItemSheet item={editing} country={settings.country} onClose={() => setEditing(null)} />
      <CompareStoresSheet open={comparing} onClose={() => setComparing(false)} list={list} items={[...open, ...cart]} S={S} country={settings.country} />
      <CheckoutSheet open={checkout} onClose={() => setCheckout(false)} list={list} cart={cart} S={S} L={L} />
    </>
  );
}

function ItemSheet({ item, country, onClose }: { item: Item | null; country: string; onClose: () => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState<Item | null>(null);
  const [qty, setQty] = useState('');
  const [expected, setExpected] = useState('');
  const [actual, setActual] = useState('');
  const [offers, setOffers] = useState<GroceryOffer[] | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupMsg, setLookupMsg] = useState<string | null>(null);
  if (item && draft?.id !== item.id) {
    setDraft(item);
    setQty(String(item.quantity));
    setExpected(item.expected_price_cents !== null ? formatMoney(item.expected_price_cents).slice(1) : '');
    setActual(item.actual_price_cents !== null ? formatMoney(item.actual_price_cents).slice(1) : '');
    setOffers(null);
    setLookupMsg(null);
  }
  const d = draft;

  async function lookupStores() {
    if (!d) return;
    setLookingUp(true);
    setLookupMsg(null);
    try {
      const res = await compareGroceryItem(d.name, country);
      if (!res.configured) {
        setLookupMsg('Add AZLABS_API_KEY from azlabs.ai/account to fetch live store prices.');
        setOffers(null);
      } else if (res.offers.length === 0) {
        setLookupMsg('No live store matches found for this item.');
        setOffers([]);
      } else {
        setOffers(res.offers);
      }
    } catch {
      setLookupMsg('Couldn’t reach azlabs.ai right now.');
    } finally {
      setLookingUp(false);
    }
  }

  return (
    <Sheet open={!!item} onClose={() => { setDraft(null); onClose(); }} title={d?.name ?? ''}>
      {d && (
        <div className="flex flex-col gap-5 pt-3 pb-2">
          <Segmented
            label="Priority"
            value={d.priority}
            onChange={(v) => setDraft({ ...d, priority: v })}
            options={[
              { value: 'out', label: 'Out' },
              { value: 'need', label: 'Need' },
              { value: 'low', label: 'Low' },
              { value: 'optional', label: 'Maybe' },
            ]}
          />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quantity" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^0-9.]/g, ''))} />
            <SelectField label="Unit" value={d.unit} options={UNIT_OPTIONS} onChange={(v) => setDraft({ ...d, unit: v as Unit })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <AmountField label="Expected price" value={expected} onChange={setExpected} />
            <AmountField label="Actual price" value={actual} onChange={setActual} hint="Fill in at the shelf." />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <span className="type-caption text-muted">Store prices (azlabs.ai)</span>
              <Button size="sm" variant="quiet" icon={lookingUp ? <Spinner /> : <Scale className="size-3.5" strokeWidth={1.75} />} disabled={lookingUp} onClick={() => void lookupStores()}>
                {offers ? 'Refresh' : 'Check stores'}
              </Button>
            </div>
            {lookupMsg && <p className="mt-2 rounded-control bg-sunken px-3 py-2 type-caption font-normal text-muted">{lookupMsg}</p>}
            {offers && offers.length > 0 && (
              <div className="mt-2 flex max-h-44 flex-col divide-y divide-line overflow-y-auto rounded-control border border-line bg-sunken/40">
                {offers.slice(0, 8).map((o, idx) => (
                  <button
                    key={`${o.store_id}-${idx}`}
                    type="button"
                    onClick={() => setExpected(formatMoney(o.price_cents).slice(1))}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-left hover:bg-sunken"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[0.875rem] font-medium text-ink">{o.store_name}</span>
                      <span className="block truncate type-caption font-normal text-muted">
                        {o.product_name}
                        {o.unit_price_text ? ` · ${o.unit_price_text}` : ''}
                      </span>
                    </span>
                    <Amount cents={o.price_cents} size="sm" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <Button
            variant="primary"
            size="lg"
            full
            onClick={async () => {
              const q = Number(qty);
              if (!(q > 0)) return toast({ message: 'Quantity must be more than zero.', tone: 'critical' });
              await submit('list_item.upsert', {
                id: d.id,
                list_id: d.list_id,
                product_id: d.product_id,
                name: d.name,
                quantity: q,
                unit: d.unit,
                priority: d.priority,
                status: d.status === 'bought' ? 'open' : d.status,
                expected_price_cents: expected.trim() ? parseMoney(expected) : null,
                actual_price_cents: actual.trim() ? parseMoney(actual) : null,
                source: d.source,
              });
              setDraft(null);
              onClose();
            }}
          >
            Save
          </Button>
          <Button
            variant="destructive"
            full
            onClick={async () => {
              await submit('list_item.delete', { id: d.id });
              toast({ message: `${d.name} removed.` });
              setDraft(null);
              onClose();
            }}
          >
            Remove from list
          </Button>
        </div>
      )}
    </Sheet>
  );
}

