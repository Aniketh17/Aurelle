import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { balance, live, parseMoney, todayIn, uuidv7 } from '@aurelle/core';
import type { AccountType, CategoryGroup, RowOf } from '@aurelle/contracts';
import { useSettings } from '../../data/hooks.ts';
import { useLedger, type LedgerData } from '../../data/ledger.ts';
import { OpRejected, submit } from '../../data/ops.ts';
import { cn } from '../../lib/cn.ts';
import { Amount } from '../../ui/Amount.tsx';
import { Button } from '../../ui/Button.tsx';
import { Field } from '../../ui/Field.tsx';
import { AmountField, SelectField, Switch } from '../../ui/Inputs.tsx';
import { Glyph, ListRow } from '../../ui/ListRow.tsx';
import { Section } from '../../ui/Section.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { catColor, iconFor } from '../../ui/icons.ts';

const COLORS = ['olive', 'clay', 'slate', 'plum', 'ochre', 'teal', 'rose', 'stone'];
const ICONS = ['CircleDashed', 'ShoppingBag', 'Utensils', 'Ticket', 'HeartPulse', 'GraduationCap', 'Home', 'Bus', 'Repeat', 'Coins', 'SprayCan', 'ShieldCheck'];

function useSave() {
  const toast = useToast();
  return async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast({ message: ok });
      return true;
    } catch (err) {
      toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t save.', tone: 'critical' });
      return false;
    }
  };
}

/* Accounts ----------------------------------------------------------- */

export function AccountsSection() {
  const L = useLedger();
  const s = useSettings();
  const [open, setOpen] = useState<string | 'new' | null>(null);
  if (!L || !s.onboarding_completed_at) return null;
  const today = todayIn(s.timezone);
  return (
    <Section title="Accounts" action={<Button size="sm" variant="quiet" icon={<Plus className="size-4" strokeWidth={2} />} onClick={() => setOpen('new')}>Add</Button>}>
      {live(L.accounts).map((a) => (
        <ListRow
          key={a.id}
          onClick={() => setOpen(a.id)}
          title={<span className={cn(a.archived_at && 'text-muted line-through')}>{a.name}</span>}
          subtitle={`${a.type}${a.is_spendable ? ' · spending money' : ' · not counted as spending money'}${a.archived_at ? ' · archived' : ''}`}
          trailing={<Amount cents={balance(L.txns, new Set([a.id]), today)} />}
        />
      ))}
      <AccountSheet L={L} id={open} today={today} onClose={() => setOpen(null)} />
    </Section>
  );
}

function AccountSheet({ L, id, today, onClose }: { L: LedgerData; id: string | 'new' | null; today: string; onClose: () => void }) {
  const save = useSave();
  const a = id && id !== 'new' ? L.accountById.get(id) : undefined;
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('cash');
  const [spendable, setSpendable] = useState(true);
  const [opening, setOpening] = useState('');
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!id) return;
    setName(a?.name ?? '');
    setType(a?.type ?? 'cash');
    setSpendable(a ? !!a.is_spendable : true);
    setOpening('');
    setError(undefined);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Sheet open={!!id} onClose={onClose} title={a ? a.name : 'New account'}>
      <div className="flex flex-col gap-5 pt-3 pb-2">
        <Field label="Name" value={name} maxLength={60} error={error} onChange={(e) => setName(e.target.value)} />
        {!a && (
          <>
            <SelectField
              label="Type"
              value={type}
              onChange={(v) => {
                setType(v as AccountType);
                setSpendable(v !== 'savings');
              }}
              options={[
                { value: 'cash', label: 'Cash' },
                { value: 'savings', label: 'Savings' },
                { value: 'bank', label: 'Bank account' },
                { value: 'other', label: 'Other' },
              ]}
            />
            <AmountField label="Current balance" allowNegative value={opening} onChange={setOpening} hint="Becomes this account’s opening balance, as of today." />
          </>
        )}
        <Switch label="Counts as spending money" description="Included in available balance and safe to spend." checked={spendable} onChange={setSpendable} />
        <Button
          variant="primary"
          size="lg"
          full
          onClick={async () => {
            if (!name.trim()) return setError('Name it.');
            const ok = a
              ? await save(() => submit('account.update', { id: a.id, name: name.trim(), is_spendable: spendable }), 'Account saved.')
              : await save(
                  () =>
                    submit('account.create', {
                      id: uuidv7(),
                      name: name.trim(),
                      type,
                      is_spendable: spendable,
                      opening_balance_cents: parseMoney(opening) ?? 0,
                      opening_date: today,
                      opening_txn_id: uuidv7(),
                    }),
                  `${name.trim()} added.`,
                );
            if (ok) onClose();
          }}
        >
          {a ? 'Save' : 'Add account'}
        </Button>
        {a && (
          <Button
            variant="destructive"
            full
            onClick={async () => {
              if (await save(() => submit('account.update', { id: a.id, archived: !a.archived_at }), a.archived_at ? 'Account restored.' : 'Account archived — its history is kept.')) onClose();
            }}
          >
            {a.archived_at ? 'Restore account' : 'Archive account'}
          </Button>
        )}
      </div>
    </Sheet>
  );
}

/* Categories --------------------------------------------------------- */

export function CategoriesSection() {
  const L = useLedger();
  const s = useSettings();
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [open, setOpen] = useState<string | 'new' | null>(null);
  if (!L || !s.onboarding_completed_at) return null;
  const list = live(L.categories).filter((c) => c.kind === kind);
  return (
    <Section title="Categories" action={<Button size="sm" variant="quiet" icon={<Plus className="size-4" strokeWidth={2} />} onClick={() => setOpen('new')}>Add</Button>}>
      <Segmented label="Category type" value={kind} onChange={setKind} options={[{ value: 'expense', label: 'Spending' }, { value: 'income', label: 'Income' }]} className="my-4" />
      {list.map((c) => {
        const Icon = iconFor(c.icon);
        return (
          <ListRow
            key={c.id}
            onClick={() => setOpen(c.id)}
            leading={
              <Glyph color={catColor(c.color)}>
                <Icon className="size-[1.1rem]" strokeWidth={1.5} aria-hidden="true" />
              </Glyph>
            }
            title={<span className={cn(c.archived_at && 'text-muted line-through')}>{c.name}</span>}
            subtitle={c.grp === 'essential' ? 'Essential' : c.grp === 'lifestyle' ? 'Lifestyle' : 'Income'}
          />
        );
      })}
      <CategorySheet L={L} id={open} kind={kind} onClose={() => setOpen(null)} />
    </Section>
  );
}

function CategorySheet({ L, id, kind, onClose }: { L: LedgerData; id: string | 'new' | null; kind: 'expense' | 'income'; onClose: () => void }) {
  const save = useSave();
  const c: RowOf<'categories'> | undefined = id && id !== 'new' ? L.categoryById.get(id) : undefined;
  const k = c?.kind ?? kind;
  const [name, setName] = useState('');
  const [grp, setGrp] = useState<CategoryGroup>('lifestyle');
  const [color, setColor] = useState('stone');
  const [icon, setIcon] = useState('CircleDashed');
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!id) return;
    setName(c?.name ?? '');
    setGrp(c?.grp ?? (k === 'income' ? 'income' : 'lifestyle'));
    setColor(c?.color ?? 'stone');
    setIcon(c?.icon ?? 'CircleDashed');
    setError(undefined);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Sheet open={!!id} onClose={onClose} title={c ? c.name : 'New category'}>
      <div className="flex flex-col gap-5 pt-3 pb-2">
        <Field label="Name" value={name} maxLength={60} error={error} onChange={(e) => setName(e.target.value)} />
        {k === 'expense' && (
          <div>
            <Segmented
              label="Kind of spending"
              value={grp as 'essential' | 'lifestyle'}
              onChange={setGrp}
              options={[
                { value: 'essential', label: 'Essential' },
                { value: 'lifestyle', label: 'Lifestyle' },
              ]}
            />
            <p className="mt-2 type-caption font-normal text-muted">Unspent budgets of essential categories are set aside in safe to spend.</p>
          </div>
        )}
        <div>
          <p className="mb-2 type-caption text-muted">Colour</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Colour">
            {COLORS.map((x) => (
              <button
                key={x}
                type="button"
                role="radio"
                aria-checked={color === x}
                aria-label={x}
                onClick={() => setColor(x)}
                className={cn('size-9 rounded-full border-2', color === x ? 'border-gold' : 'border-transparent')}
                style={{ backgroundColor: catColor(x) }}
              />
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 type-caption text-muted">Icon</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Icon">
            {ICONS.map((x) => {
              const I = iconFor(x);
              return (
                <button key={x} type="button" role="radio" aria-checked={icon === x} aria-label={x} onClick={() => setIcon(x)} className={cn('flex size-10 items-center justify-center rounded-full border', icon === x ? 'border-gold bg-gold-soft text-gold-ink' : 'border-line')}>
                  <I className="size-4.5" strokeWidth={1.5} style={{ color: catColor(color) }} />
                </button>
              );
            })}
          </div>
        </div>
        <Button
          variant="primary"
          size="lg"
          full
          onClick={async () => {
            if (!name.trim()) return setError('Name it.');
            const id2 = c?.id ?? `c-${uuidv7()}`.slice(0, 64);
            if (await save(() => submit('category.upsert', { id: id2, name: name.trim(), kind: k, grp: k === 'income' ? 'income' : grp, icon, color }), 'Category saved.')) onClose();
          }}
        >
          Save
        </Button>
        {c && (
          <Button
            variant="destructive"
            full
            onClick={async () => {
              if (await save(() => submit('category.archive', { id: c.id, archived: !c.archived_at }), c.archived_at ? 'Category restored.' : 'Category archived — past entries keep it.')) onClose();
            }}
          >
            {c.archived_at ? 'Restore category' : 'Archive category'}
          </Button>
        )}
      </div>
    </Sheet>
  );
}

