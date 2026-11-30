import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Barcode, Plus, Refrigerator } from 'lucide-react';
import { CookTab } from './Cook.tsx';
import { daysBetween, expiringSoon, formatCalendarDate, formatQty, lowStock, stockOf, todayIn, type Unit } from '@aurelle/core';

import { useSettings } from '../../data/hooks.ts';
import { useShopping } from '../../data/shopping.ts';
import { cn } from '../../lib/cn.ts';
import { Button } from '../../ui/Button.tsx';
import { EmptyState } from '../../ui/EmptyState.tsx';
import { PageHeader } from '../../ui/PageHeader.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { Skeleton } from '../../ui/Skeleton.tsx';
import { ProductSheet } from '../lists/ProductSheet.tsx';
import { Scanner } from '../lists/Scanner.tsx';
import { AddStockSheet, StockSheet } from './StockSheets.tsx';

export function expiryLabel(expires: string | null, today: string): { text: string; tone: 'critical' | 'attention' | 'muted' } | null {
  if (!expires) return null;
  const n = daysBetween(today, expires);
  if (n < 0) return { text: `Expired ${formatCalendarDate(expires)}`, tone: 'critical' };
  if (n === 0) return { text: 'Expires today', tone: 'critical' };
  if (n === 1) return { text: 'Expires tomorrow', tone: 'attention' };
  if (n <= 3) return { text: `Expires in ${n} days`, tone: 'attention' };
  return { text: `Use by ${formatCalendarDate(expires)}`, tone: 'muted' };
}

type Filter = 'all' | 'expiring' | 'low' | string;

export function PantryPage() {
  const S = useShopping();
  const settings = useSettings();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'cook' ? 'cook' : 'have';
  const setView = (v: 'have' | 'cook') => setParams(v === 'cook' ? { view: 'cook' } : {}, { replace: true });
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ productId: string | null; name?: string; qty?: { qty: number; unit: Unit } | null } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [barcode, setBarcode] = useState<string | null>(null);
  const today = todayIn(settings.timezone);

  const rows = useMemo(() => {
    if (!S) return [];
    const expiring = new Set(expiringSoon(S.lots, today, 3).map((l) => l.product_id));
    const low = new Set(lowStock(S.products, S.lots).map((x) => x.product_id));
    const withStock = S.products.filter((p) => S.lots.some((l) => l.product_id === p.id && l.status === 'active' && l.quantity > 0) || low.has(p.id));
    return withStock
      .map((p) => {
        const lots = S.lots.filter((l) => l.product_id === p.id && l.status === 'active' && l.quantity > 0);
        const nearest = lots.map((l) => l.expires_on).filter((x): x is string => !!x).sort()[0] ?? null;
        const locs = [...new Set(lots.map((l) => l.location_id).filter(Boolean))] as string[];
        return { p, qty: stockOf(S.lots, p.id, p.unit), nearest, locs, expiring: expiring.has(p.id), low: low.has(p.id) };
      })
      .filter((r) => (filter === 'all' ? true : filter === 'expiring' ? r.expiring : filter === 'low' ? r.low : r.locs.includes(filter)))
      .sort((a, b) => (a.nearest ?? '9999').localeCompare(b.nearest ?? '9999') || a.p.name.localeCompare(b.p.name));
  }, [S, filter, today]);

  if (!S) return <Skeleton className="h-64 w-full rounded-card" />;
  const hasAny = S.lots.some((l) => l.status === 'active' && l.quantity > 0);

  return (
    <>
      <PageHeader overline="Pantry" title="What’s at home, and what to cook." />
      <Segmented label="Pantry view" value={view} onChange={setView} options={[{ value: 'have', label: 'What you have' }, { value: 'cook', label: 'Cook' }]} className="mb-8" />

      {view === 'cook' ? (
        <CookTab S={S} today={today} />
      ) : (
        <>
          <div className="mb-6 flex gap-2">
            <Button variant="primary" icon={<Plus className="size-4.5" strokeWidth={2} />} onClick={() => setAdding({ productId: null })}>
              Add
            </Button>
            <Button icon={<Barcode className="size-4.5" strokeWidth={1.5} />} onClick={() => setScanning(true)}>
              Scan
            </Button>
          </div>

          {hasAny && (
            <div className="-mx-5 mb-6 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:-mx-8 sm:px-8" role="radiogroup" aria-label="Filter">
              {[{ id: 'all', name: 'All' }, { id: 'expiring', name: 'Expiring soon' }, { id: 'low', name: 'Running low' }, ...S.locations].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={filter === f.id}
                  onClick={() => setFilter(f.id)}
                  className={cn('h-10 shrink-0 rounded-full border px-4 text-sm', filter === f.id ? 'border-ink bg-ink text-paper' : 'border-line bg-surface')}
                >
                  {f.name}
                </button>
              ))}
            </div>
          )}

          {!hasAny ? (
            <EmptyState icon={<Refrigerator className="size-6" strokeWidth={1.5} />} title="Your pantry is empty" className="rise">
              Items arrive automatically when you check out a shopping list — or add what you already have.
            </EmptyState>
          ) : rows.length === 0 ? (
            <p className="py-8 text-center type-body-sm text-muted">Nothing here.</p>
          ) : (
            <div>
              {rows.map((r) => {
                const e = expiryLabel(r.nearest, today);
                return (
                  <button key={r.p.id} type="button" onClick={() => setSelected(r.p.id)} className="flex min-h-16 w-full items-center gap-3.5 border-b border-line py-3 text-left last:border-b-0 hover:bg-sunken/30">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[0.9375rem] font-medium">{r.p.name}</div>
                      <div className="flex flex-wrap gap-x-2 type-body-sm text-muted">
                        <span>{r.locs.map((id) => S.locations.find((l) => l.id === id)?.name).filter(Boolean).join(', ') || 'No place set'}</span>
                        {e && <span className={e.tone === 'critical' ? 'text-critical' : e.tone === 'attention' ? 'text-attention' : ''}>· {e.text}</span>}
                      </div>
                    </div>
                    <div className="flex flex-col items-end">
                      <span className="font-medium tabular">{r.qty > 0 ? formatQty(r.qty, r.p.unit) : 'None'}</span>
                      {r.low && <span className="type-caption text-attention">Running low</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      <StockSheet productId={selected} S={S} today={today} onClose={() => setSelected(null)} />
      <AddStockSheet request={adding} S={S} today={today} onClose={() => setAdding(null)} />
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
          setAdding({ productId: pid, name, qty });
        }}
      />
    </>
  );
}

