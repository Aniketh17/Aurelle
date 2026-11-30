import { useEffect, useState } from 'react';
import { uuidv7, type Unit } from '@aurelle/core';
import type { RowOf } from '@aurelle/contracts';
import { api, NetworkError } from '../../data/api.ts';
import { useLedger } from '../../data/ledger.ts';
import { OpRejected, submit } from '../../data/ops.ts';
import { Button, Spinner } from '../../ui/Button.tsx';
import { Field } from '../../ui/Field.tsx';
import { SelectField } from '../../ui/Inputs.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { CategoryChips } from '../money/fields.tsx';

interface LookupResult {
  found: boolean;
  name: string | null;
  brand: string | null;
  quantity_text: string | null;
  quantity: { qty: number; unit: Unit } | null;
  category_hint: 'food' | 'household' | null;
  source: string | null;
}

export const UNIT_OPTIONS: { value: Unit; label: string }[] = [
  { value: 'each', label: 'each' },
  { value: 'g', label: 'g' },
  { value: 'kg', label: 'kg' },
  { value: 'ml', label: 'ml' },
  { value: 'l', label: 'L' },
];

/**
 * Confirm a product found by barcode (brief §4B: "confirm products before adding them").
 * Lookup results are suggestions; nothing is saved until "Save product".
 */
export function ProductSheet({
  barcode,
  products,
  onClose,
  onSaved,
}: {
  barcode: string | null;
  products: RowOf<'products'>[];
  onClose: () => void;
  onSaved: (productId: string, name: string, qty: { qty: number; unit: Unit } | null) => void;
}) {
  const L = useLedger();
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [unit, setUnit] = useState<Unit>('each');
  const [packQty, setPackQty] = useState<number | null>(null);
  const [category, setCategory] = useState<string | null>('groceries');
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!barcode) return;
    const known = products.find((p) => p.barcode === barcode);
    if (known) {
      onSaved(known.id, known.name, known.pack_qty && known.pack_unit ? { qty: known.pack_qty, unit: known.pack_unit } : null);
      return;
    }
    setName('');
    setBrand('');
    setUnit('each');
    setPackQty(null);
    setCategory('groceries');
    setError(undefined);
    setNote(null);
    setLoading(true);
    api<LookupResult>(`/lookup/barcode/${barcode}`)
      .then((r) => {
        if (r.found) {
          setName(r.name ?? '');
          setBrand(r.brand ?? '');
          if (r.quantity) {
            setUnit(r.quantity.unit);
            setPackQty(r.quantity.qty);
          }
          if (r.category_hint === 'household') setCategory('household');
          setNote(`Found on ${r.source === 'openproductsfacts' ? 'Open Products Facts' : 'Open Food Facts'}${r.quantity_text ? ` · ${r.quantity_text}` : ''}. Check it’s right.`);
        } else setNote('Not in the free product databases — name it once and AURELLE will remember it.');
      })
      .catch((err) => setNote(err instanceof NetworkError ? 'You’re offline — name it now; it’s remembered for next time.' : 'Lookup failed — name it yourself.'))
      .finally(() => setLoading(false));
  }, [barcode]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!L) return null;
  return (
    <Sheet open={!!barcode && !products.some((p) => p.barcode === barcode)} onClose={onClose} title="New product" description={`Barcode ${barcode ?? ''}`}>
      <div className="flex flex-col gap-5 pt-3 pb-2">
        {loading ? (
          <p className="flex items-center gap-2 type-body-sm text-muted">
            <Spinner /> Looking it up…
          </p>
        ) : (
          note && <p className="rounded-control bg-sunken px-4 py-3 type-body-sm text-muted">{note}</p>
        )}
        <Field label="Name" value={name} maxLength={80} error={error} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Brand (optional)" value={brand} maxLength={60} onChange={(e) => setBrand(e.target.value)} />
          <SelectField label="Measured in" value={unit} options={UNIT_OPTIONS} onChange={(v) => setUnit(v as Unit)} />
        </div>
        <CategoryChips categories={L.categories} kind="expense" value={category} onChange={setCategory} />
        <Button
          variant="primary"
          size="lg"
          full
          disabled={loading}
          onClick={async () => {
            if (!name.trim()) return setError('Name it.');
            const id = uuidv7();
            try {
              await submit('product.upsert', {
                id,
                name: name.trim(),
                brand: brand.trim() || null,
                barcode,
                product_category: category === 'household' ? 'household' : 'food',
                expense_category_id: category,
                unit,
                pack_qty: packQty,
                pack_unit: packQty ? unit : null,
                external_source: note?.startsWith('Found') ? 'openfoodfacts' : null,
              });
              onSaved(id, name.trim(), packQty ? { qty: packQty, unit } : null);
            } catch (err) {
              toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t save the product.', tone: 'critical' });
            }
          }}
        >
          Save product
        </Button>
      </div>
    </Sheet>
  );
}
