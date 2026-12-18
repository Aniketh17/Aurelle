import { useEffect, useState } from 'react';
import { convert, dimensionOf, formatQty, parseMoney, planConsumption, stockOf, uuidv7, type Unit } from '@aurelle/core';
import type { RowOf } from '@aurelle/contracts';
import { OpRejected, submit } from '../../data/ops.ts';
import type { ShoppingData } from '../../data/shopping.ts';
import { Button } from '../../ui/Button.tsx';
import { Field } from '../../ui/Field.tsx';
import { AmountField, DateField, SelectField } from '../../ui/Inputs.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { UNIT_OPTIONS } from '../lists/ProductSheet.tsx';
import { expiryLabel } from './expiry.ts';

const sameDimUnits = (u: Unit) => UNIT_OPTIONS.filter((o) => dimensionOf(o.value) === dimensionOf(u));

function guessLocation(p: RowOf<'products'> | undefined): string {
  if (p?.default_location_id) return p.default_location_id;
  if (p?.expense_category_id === 'household' || p?.product_category === 'household') return 'cleaning';
  if (['dairy', 'meat', 'produce'].includes(p?.product_category ?? '')) return 'fridge';
  return 'pantry';
}
export { guessLocation };

/* Detail: lots of one product, use / discard / adjust / add to list -- */

export function StockSheet({ productId, S, today, onClose }: { productId: string | null; S: ShoppingData; today: string; onClose: () => void }) {
  const toast = useToast();
  const p = productId ? S.productById.get(productId) : undefined;
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState<Unit>('each');
  const [threshold, setThreshold] = useState('');
  const [editingItem, setEditingItem] = useState(false);
  const [itemName, setItemName] = useState('');
  const [itemBrand, setItemBrand] = useState('');
  const [itemUnit, setItemUnit] = useState<Unit>('each');
  useEffect(() => {
    if (!p) return;
    setAmount('');
    setUnit(p.unit);
    setThreshold(p.low_stock_threshold !== null ? String(p.low_stock_threshold) : '');
    setEditingItem(false);
    setItemName(p.name);
    setItemBrand(p.brand ?? '');
    setItemUnit(p.unit);
  }, [productId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p) return <Sheet open={false} onClose={onClose} title="" children={null} />;

  const lots = S.lots.filter((l) => l.product_id === p.id && l.status === 'active' && l.quantity > 0).sort((a, b) => (a.expires_on ?? '9999').localeCompare(b.expires_on ?? '9999'));
  const total = stockOf(S.lots, p.id, p.unit);

  async function take(qty: number, u: Unit, reason: 'consume' | 'discard', all = false) {
    const plan = all ? lots.map((l) => ({ lot_id: l.id, quantity: l.quantity })) : planConsumption(S.lots, p!.id, qty, u);
    if (!plan || plan.length === 0) return toast({ message: `There’s only ${formatQty(total, p!.unit)} left.`, tone: 'critical' });
    try {
      await submit('inventory.consume', { product_id: p!.id, reason, date: today, allocations: plan.map((a) => ({ movement_id: uuidv7(), ...a })) });
      toast({ message: reason === 'discard' ? `${p!.name} thrown out — counted as waste.` : all ? `${p!.name} used up.` : `Used ${formatQty(qty, u)} of ${p!.name}.` });
      setAmount('');
      if (all) onClose();
    } catch (err) {
      toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t update.', tone: 'critical' });
    }
  }

  async function addToList() {
    let list = S.lists.find((l) => l.status === 'active');
    if (!list) {
      const id = uuidv7();
      await submit('list.upsert', { id, name: 'Top-up', store_id: null, budget_cents: null, status: 'active' });
      list = { id } as RowOf<'shopping_lists'>;
    }
    await submit('list_item.upsert', {
      id: uuidv7(),
      list_id: list.id,
      product_id: p!.id,
      name: p!.name,
      quantity: p!.pack_qty ?? 1,
      unit: p!.pack_unit ?? p!.unit,
      priority: total > 0 ? 'low' : 'out',
      status: 'open',
      expected_price_cents: null,
      actual_price_cents: null,
      source: 'low_stock',
    });
    toast({ message: `${p!.name} added to your list.` });
  }

  return (
    <Sheet open={!!productId} onClose={onClose} title={p.name} description={`${total > 0 ? formatQty(total, p.unit) : 'None'} at home`}>
      <div className="flex flex-col gap-6 pt-3 pb-2">
        {lots.length > 0 && (
          <div>
            {lots.map((l) => {
              const e = expiryLabel(l.expires_on, today);
              return (
                <LotRow key={l.id} lot={l} label={e?.text ?? 'No expiry date'} tone={e?.tone ?? 'muted'} place={S.locations.find((x) => x.id === l.location_id)?.name ?? 'No place'} today={today} locations={S.locations} />
              );
            })}
          </div>
        )}

        {lots.length > 0 && (
          <div className="rounded-card border border-line bg-surface p-4">
            <p className="mb-3 type-overline text-muted">Use some</p>
            <div className="flex items-end gap-2">
              <Field className="flex-1" label="Amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
              <SelectField className="w-28" label="Unit" value={unit} options={sameDimUnits(p.unit)} onChange={(v) => setUnit(v as Unit)} />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="primary" disabled={!(Number(amount) > 0)} onClick={() => void take(Number(amount), unit, 'consume')}>
                Use
              </Button>
              <Button size="sm" onClick={() => void take(0, p.unit, 'consume', true)}>
                Used it all
              </Button>
              <Button size="sm" variant="destructive" onClick={() => void take(0, p.unit, 'discard', true)}>
                Throw out
              </Button>
            </div>
          </div>
        )}

        <div className="rounded-card border border-line bg-surface p-4">
          <p className="mb-3 type-overline text-muted">Running low</p>
          <div className="flex items-end gap-2">
            <Field className="flex-1" label={`Remind me at or below (${UNIT_OPTIONS.find((o) => o.value === p.unit)?.label})`} inputMode="decimal" value={threshold} placeholder="No reminder" onChange={(e) => setThreshold(e.target.value.replace(/[^0-9.]/g, ''))} />
            <Button
              className="mb-0.5"
              onClick={async () => {
                await submit('product.stock', { id: p.id, low_stock_threshold: threshold.trim() ? Number(threshold) : null, default_location_id: p.default_location_id });
                toast({ message: threshold.trim() ? `We’ll flag ${p.name} at ${formatQty(Number(threshold), p.unit)}.` : 'Reminder off.' });
              }}
            >
              Save
            </Button>
          </div>
        </div>

        <div className="rounded-card border border-line bg-surface p-4">
          <div className="flex items-center justify-between">
            <p className="type-overline text-muted">Item details</p>
            <button type="button" onClick={() => setEditingItem((v) => !v)} className="type-caption text-gold-ink">
              {editingItem ? 'Close' : 'Edit'}
            </button>
          </div>
          {!editingItem ? (
            <p className="mt-2 type-body-sm text-muted">
              {p.name}
              {p.brand ? ` · ${p.brand}` : ''} · measured in {UNIT_OPTIONS.find((o) => o.value === p.unit)?.label ?? p.unit}
            </p>
          ) : (
            <div className="mt-3 flex flex-col gap-3">
              <Field label="Name" value={itemName} maxLength={80} onChange={(e) => setItemName(e.target.value)} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Brand (optional)" value={itemBrand} maxLength={60} onChange={(e) => setItemBrand(e.target.value)} />
                <SelectField label="Measured in" value={itemUnit} options={UNIT_OPTIONS} onChange={(v) => setItemUnit(v as Unit)} />
              </div>
              <Button
                size="sm"
                variant="primary"
                disabled={!itemName.trim()}
                onClick={async () => {
                  try {
                    const dimChanged = dimensionOf(itemUnit) !== dimensionOf(p.unit);
                    await submit('product.upsert', {
                      id: p.id,
                      name: itemName.trim(),
                      brand: itemBrand.trim() || null,
                      barcode: p.barcode,
                      product_category: p.product_category,
                      expense_category_id: p.expense_category_id,
                      unit: itemUnit,
                      pack_qty: p.pack_qty,
                      pack_unit: p.pack_qty ? itemUnit : p.pack_unit,
                      external_source: p.external_source,
                    });
                    if (dimChanged) {
                      // Keep active lots compatible with the new unit dimension so totals & cooking deductions stay in sync.
                      for (const l of lots) {
                        await submit('inventory.adjust', {
                          lot_id: l.id,
                          movement_id: uuidv7(),
                          quantity: l.quantity,
                          unit: itemUnit,
                          expires_on: l.expires_on,
                          location_id: l.location_id,
                          date: today,
                        });
                      }
                      setUnit(itemUnit);
                    }
                    toast({ message: `${itemName.trim()} updated.` });
                    setEditingItem(false);
                  } catch (err) {
                    toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t update item.', tone: 'critical' });
                  }
                }}
              >
                Save item
              </Button>
            </div>
          )}
        </div>

        <Button full onClick={() => void addToList()}>
          Add to shopping list
        </Button>
      </div>
    </Sheet>
  );
}

function LotRow({ lot, label, tone, place, today, locations }: { lot: RowOf<'inventory_lots'>; label: string; tone: string; place: string; today: string; locations: RowOf<'locations'>[] }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [qty, setQty] = useState(String(lot.quantity));
  const [lotUnit, setLotUnit] = useState<Unit>(lot.unit);
  const [expires, setExpires] = useState(lot.expires_on ?? '');
  const [loc, setLoc] = useState(lot.location_id ?? '');
  return (
    <div className="border-b border-line py-3 last:border-b-0">
      <button type="button" className="flex w-full items-baseline justify-between gap-3 text-left" onClick={() => setEditing((e) => !e)} aria-expanded={editing}>
        <span>
          <span className="block text-[0.9375rem] font-medium tabular">{formatQty(lot.quantity, lot.unit)}</span>
          <span className={`type-body-sm ${tone === 'critical' ? 'text-critical' : tone === 'attention' ? 'text-attention' : 'text-muted'}`}>
            {label} · {place}
          </span>
        </span>
        <span className="type-caption text-gold-ink">{editing ? 'Close' : 'Edit'}</span>
      </button>
      {editing && (
        <div className="mt-3 flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Left (${UNIT_OPTIONS.find((o) => o.value === lotUnit)?.label})`} inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^0-9.]/g, ''))} />
            <SelectField label="Unit" value={lotUnit} options={UNIT_OPTIONS} onChange={(v) => setLotUnit(v as Unit)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <DateField label="Use by" value={expires} onChange={setExpires} />
            <SelectField label="Kept in" value={loc} onChange={setLoc} options={[{ value: '', label: 'No place' }, ...locations.map((l) => ({ value: l.id, label: l.name }))]} />
          </div>
          <Button
            size="sm"
            onClick={async () => {
              const q = Number(qty);
              if (!(q >= 0)) return;
              await submit('inventory.adjust', { lot_id: lot.id, movement_id: uuidv7(), quantity: q, unit: lotUnit, expires_on: expires || null, location_id: loc || null, date: today });
              toast({ message: 'Updated.' });
              setEditing(false);
            }}
          >
            Save changes
          </Button>
        </div>
      )}
    </div>
  );
}

/* Add stock manually (or after a scan) ------------------------------ */

export function AddStockSheet({
  request,
  S,
  today,
  onClose,
}: {
  request: { productId: string | null; name?: string; qty?: { qty: number; unit: Unit } | null } | null;
  S: ShoppingData;
  today: string;
  onClose: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [productId, setProductId] = useState<string | null>(null);
  const [qty, setQty] = useState('1');
  const [unit, setUnit] = useState<Unit>('each');
  const [loc, setLoc] = useState('pantry');
  const [expires, setExpires] = useState('');
  const [cost, setCost] = useState('');
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!request) return;
    const p = request.productId ? S.productById.get(request.productId) : undefined;
    setProductId(p?.id ?? null);
    setName(p?.name ?? request.name ?? '');
    setQty(String(request.qty?.qty ?? p?.pack_qty ?? 1));
    setUnit(request.qty?.unit ?? p?.pack_unit ?? p?.unit ?? 'each');
    setLoc(guessLocation(p));
    setExpires('');
    setCost('');
    setError(undefined);
  }, [request]); // eslint-disable-line react-hooks/exhaustive-deps

  const matches = !productId && name.trim().length >= 2 ? S.products.filter((p) => p.name.toLowerCase().includes(name.trim().toLowerCase())).slice(0, 4) : [];

  return (
    <Sheet open={!!request} onClose={onClose} title="Add to pantry" description="Something you already have at home.">
      <div className="flex flex-col gap-5 pt-3 pb-2">
        <div className="relative">
          <Field label="What" value={name} maxLength={80} error={error} placeholder="e.g. Jasmine rice" onChange={(e) => { setName(e.target.value); setProductId(null); }} />
          {matches.length > 0 && (
            <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-control border border-line bg-surface shadow-lg">
              {matches.map((p) => (
                <li key={p.id}>
                  <button type="button" className="w-full px-4 py-3 text-left hover:bg-sunken" onClick={() => { setProductId(p.id); setName(p.name); setUnit(p.pack_unit ?? p.unit); setLoc(guessLocation(p)); }}>
                    {p.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="How much" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^0-9.]/g, ''))} />
          <SelectField label="Unit" value={unit} options={productId ? sameDimUnits(S.productById.get(productId)!.unit) : UNIT_OPTIONS} onChange={(v) => setUnit(v as Unit)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <SelectField label="Kept in" value={loc} onChange={setLoc} options={S.locations.map((l) => ({ value: l.id, label: l.name }))} />
          <DateField label="Use by (optional)" value={expires} min={today} onChange={setExpires} />
        </div>
        <AmountField label="What it cost (optional)" value={cost} onChange={setCost} hint="Used for waste tracking if it’s thrown out." />
        <Button
          variant="primary"
          size="lg"
          full
          onClick={async () => {
            const q = Number(qty);
            if (!name.trim()) return setError('What is it?');
            if (!(q > 0)) return setError('How much do you have?');
            try {
              // Typing the exact name of an existing product reuses it (never a silent duplicate).
              let pid = productId ?? S.products.find((p) => p.name.trim().toLowerCase() === name.trim().toLowerCase())?.id ?? null;
              if (!pid) {
                pid = uuidv7();
                await submit('product.upsert', { id: pid, name: name.trim(), brand: null, barcode: null, product_category: 'food', expense_category_id: 'groceries', unit, pack_qty: null, pack_unit: null, external_source: null });
              } else {
                const pu = S.productById.get(pid)!.unit;
                convert(q, unit, pu); // throws if the unit doesn't fit the product
              }
              await submit('inventory.add', { lot_id: uuidv7(), movement_id: uuidv7(), product_id: pid, location_id: loc || null, quantity: q, unit, purchased_on: today, expires_on: expires || null, cost_cents: cost.trim() ? parseMoney(cost) : null });
              toast({ message: `${name.trim()} added to the pantry.` });
              onClose();
            } catch (err) {
              setError(err instanceof RangeError ? 'That unit doesn’t fit this product.' : err instanceof OpRejected ? err.message : 'Couldn’t add.');
            }
          }}
        >
          Add to pantry
        </Button>
      </div>
    </Sheet>
  );
}

