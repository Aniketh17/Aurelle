import { useState } from 'react';
import { Link } from 'react-router';
import { ListChecks, Plus, ShoppingBasket } from 'lucide-react';
import { formatCalendarDate, formatMoney, parseMoney, uuidv7 } from '@aurelle/core';
import { useSettings } from '../../data/hooks.ts';
import { useShopping } from '../../data/shopping.ts';
import { submit } from '../../data/ops.ts';
import { Amount } from '../../ui/Amount.tsx';
import { Button } from '../../ui/Button.tsx';
import { EmptyState } from '../../ui/EmptyState.tsx';
import { Field } from '../../ui/Field.tsx';
import { AmountField, SelectField } from '../../ui/Inputs.tsx';
import { Glyph, ListRow } from '../../ui/ListRow.tsx';
import { PageHeader } from '../../ui/PageHeader.tsx';
import { Section } from '../../ui/Section.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { Skeleton } from '../../ui/Skeleton.tsx';
import { useNavigate } from 'react-router';

export function ListsPage() {
  const S = useShopping();
  const settings = useSettings();
  const [creating, setCreating] = useState(false);
  if (!S) return <Skeleton className="h-64 w-full rounded-card" />;
  const active = S.lists.filter((l) => l.status === 'active');
  const history = [...S.purchases].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)).slice(0, 20);

  return (
    <>
      <PageHeader
        overline="Lists"
        title="What you need, and what it will cost."
      />
      {!settings.onboarding_completed_at ? (
        <EmptyState icon={<ListChecks className="size-6" strokeWidth={1.5} />} title="Finish setup first" className="rise">
          Shopping lists connect to your budget and balance. Start setup from Today.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-10">
          <Section title="Lists" action={<Button size="sm" variant="quiet" icon={<Plus className="size-4" strokeWidth={2} />} onClick={() => setCreating(true)}>New list</Button>}>
            {active.length === 0 ? (
              <EmptyState icon={<ShoppingBasket className="size-6" strokeWidth={1.5} />} title="Nothing on the list" className="py-8" action={<Button variant="primary" onClick={() => setCreating(true)}>Start a list</Button>}>
                Add what you need, tick it off in the shop, and checking out records one expense with everything itemised.
              </EmptyState>
            ) : (
              active.map((l) => {
                const items = S.items.filter((i) => i.list_id === l.id);
                const open = items.filter((i) => i.status === 'open' || i.status === 'in_cart');
                const expected = open.reduce((s, i) => s + (i.actual_price_cents ?? i.expected_price_cents ?? 0), 0);
                return (
                  <Link key={l.id} to={`/lists/${l.id}`} className="block">
                    <ListRow
                      leading={<Glyph color="var(--cat-olive)"><ShoppingBasket className="size-[1.1rem]" strokeWidth={1.5} /></Glyph>}
                      title={l.name}
                      subtitle={`${open.length} ${open.length === 1 ? 'item' : 'items'}${l.store_id ? ` · ${S.storeById.get(l.store_id)?.name}` : ''}`}
                      trailing={expected ? <Amount cents={expected} kind="forecast" /> : undefined}
                      trailingSub={l.budget_cents ? `budget ${formatMoney(l.budget_cents)}` : undefined}
                    />
                  </Link>
                );
              })
            )}
          </Section>

          {history.length > 0 && (
            <Section title="Past shops">
              {history.map((p) => {
                const count = S.purchaseItems.filter((x) => x.purchase_id === p.id).length;
                return (
                  <ListRow
                    key={p.id}
                    title={p.store_id ? (S.storeById.get(p.store_id)?.name ?? 'Shop') : 'Shop'}
                    subtitle={`${formatCalendarDate(p.date)} · ${count} ${count === 1 ? 'item' : 'items'}`}
                    trailing={<Amount cents={p.total_cents} />}
                  />
                );
              })}
            </Section>
          )}
        </div>
      )}
      <NewListSheet open={creating} onClose={() => setCreating(false)} stores={S.stores} />
    </>
  );
}

function NewListSheet({ open, onClose, stores }: { open: boolean; onClose: () => void; stores: { id: string; name: string }[] }) {
  const navigate = useNavigate();
  const [name, setName] = useState('Weekly shop');
  const [store, setStore] = useState('');
  const [budget, setBudget] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title="New list">
      <div className="flex flex-col gap-5 pt-3 pb-2">
        <Field label="Name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        <SelectField label="Store (optional)" value={store} onChange={setStore} options={[{ value: '', label: 'Any store' }, ...stores.map((s) => ({ value: s.id, label: s.name }))]} />
        <AmountField label="Spend limit for this shop (optional)" value={budget} onChange={setBudget} hint="Shows a running total against it while you shop." />
        <Button
          variant="primary"
          size="lg"
          full
          disabled={!name.trim()}
          onClick={async () => {
            const id = uuidv7();
            const cents = parseMoney(budget);
            await submit('list.upsert', { id, name: name.trim(), store_id: store || null, budget_cents: cents && cents > 0 ? cents : null, status: 'active' });
            onClose();
            navigate(`/lists/${id}`);
          }}
        >
          Create list
        </Button>
      </div>
    </Sheet>
  );
}
