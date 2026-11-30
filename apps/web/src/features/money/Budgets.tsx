import { useEffect, useState } from 'react';
import { CalendarPlus, Check } from 'lucide-react';
import { formatCalendarDate, formatMoney, live, parseMoney, uuidv7, type BudgetStatus } from '@aurelle/core';
import type { SettingsRow } from '@aurelle/contracts';
import type { Dashboard } from '../../data/dashboard.ts';
import type { LedgerData } from '../../data/ledger.ts';
import { OpRejected, submit } from '../../data/ops.ts';
import { cn } from '../../lib/cn.ts';
import { Amount } from '../../ui/Amount.tsx';
import { Button } from '../../ui/Button.tsx';
import { Field } from '../../ui/Field.tsx';
import { AmountField, DateField } from '../../ui/Inputs.tsx';
import { Glyph, ListRow } from '../../ui/ListRow.tsx';
import { Ribbon } from '../../ui/Ribbon.tsx';
import { Section } from '../../ui/Section.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { catColor, iconFor } from '../../ui/icons.ts';

const PER = { weekly: 'week', fortnightly: 'fortnight', monthly: 'month' } as const;

export function Budgets({ L, d, settings }: { L: LedgerData; d: Dashboard; settings: SettingsRow }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [planning, setPlanning] = useState<string | 'new' | null>(null);
  const toast = useToast();
  const budgeted = d.budgets.filter((b) => b.category_id);
  const budgetedIds = new Set(budgeted.map((b) => b.category_id));
  const spentBy = new Map(d.summary.byCategory.map((x) => [x.category_id, x.cents]));
  const unbudgeted = live(L.categories).filter((c) => c.kind === 'expense' && !c.archived_at && !budgetedIds.has(c.id));
  const planned = live(L.planned).filter((p) => p.status === 'planned').sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="flex flex-col gap-10">
      <div className="rounded-card border border-line bg-surface p-5 shadow-sm sm:p-6">
        <div className="flex items-baseline justify-between gap-3">
          <p className="type-overline text-muted">
            {formatCalendarDate(d.period.start)} – {formatCalendarDate(d.period.end)}
          </p>
          <p className="type-caption font-normal text-muted">{d.daysLeft} days left</p>
        </div>
        <p className="mt-2 flex items-baseline gap-2">
          <Amount cents={d.summary.spent} size="lg" className="!text-[2rem]" />
          <span className="type-body-sm text-muted">spent{d.budgetTotal ? ` of ${formatMoney(d.budgetTotal)} budgeted` : ''}</span>
        </p>
        {budgeted.length > 0 && (
          <div className="mt-5">
            <Ribbon
              segments={budgeted.map((b) => {
                const c = L.categoryById.get(b.category_id!);
                return { label: c?.name ?? '', spent: b.spent, budget: b.budget, color: catColor(c?.color) };
              })}
            />
          </div>
        )}
      </div>

      <Section title={`Budgets · per ${PER[settings.budget_period]}`}>
        {budgeted.length === 0 && <p className="py-6 type-body-sm text-muted">No budgets yet. Choose a category below to set one.</p>}
        {budgeted.map((b) => (
          <BudgetRow key={b.category_id} b={b} L={L} onClick={() => setEditing(b.category_id!)} />
        ))}
      </Section>

      <Section title="Not budgeted">
        {unbudgeted.map((c) => {
          const Icon = iconFor(c.icon);
          const spent = spentBy.get(c.id) ?? 0;
          return (
            <ListRow
              key={c.id}
              onClick={() => setEditing(c.id)}
              leading={
                <Glyph color={catColor(c.color)}>
                  <Icon className="size-[1.1rem]" strokeWidth={1.5} aria-hidden="true" />
                </Glyph>
              }
              title={c.name}
              subtitle={spent ? `${formatMoney(spent)} spent this period` : 'Nothing spent this period'}
              trailing={<span className="type-caption text-gold-ink">Set budget</span>}
            />
          );
        })}
      </Section>

      <Section
        title="Planned purchases"
        action={
          <Button size="sm" variant="quiet" icon={<CalendarPlus className="size-4" strokeWidth={1.75} />} onClick={() => setPlanning('new')}>
            Plan one
          </Button>
        }
      >
        {planned.length === 0 ? (
          <p className="py-6 type-body-sm text-muted">Planning a bigger purchase? Add it here and it’s set aside in “safe to spend” until it happens.</p>
        ) : (
          planned.map((p) => (
            <div key={p.id} className="flex min-h-16 items-center gap-3 border-b border-line py-3 last:border-b-0">
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setPlanning(p.id)}>
                <div className="truncate text-[0.9375rem] font-medium">{p.name}</div>
                <div className="type-body-sm text-muted">{formatCalendarDate(p.date)}</div>
              </button>
              <Amount cents={p.amount_cents} kind="forecast" />
              <Button
                size="sm"
                variant="quiet"
                aria-label={`Mark ${p.name} done`}
                icon={<Check className="size-4" strokeWidth={2} />}
                onClick={async () => {
                  await submit('planned.upsert', { id: p.id, name: p.name, amount_cents: p.amount_cents, date: p.date, category_id: p.category_id, status: 'done' });
                  toast({ message: `${p.name} done — record what you actually paid as an expense.` });
                }}
              >
                Done
              </Button>
            </div>
          ))
        )}
      </Section>

      <BudgetSheet L={L} d={d} settings={settings} categoryId={editing} onClose={() => setEditing(null)} />
      <PlannedSheet L={L} id={planning} today={d.today} onClose={() => setPlanning(null)} />
    </div>
  );
}

function BudgetRow({ b, L, onClick }: { b: BudgetStatus; L: LedgerData; onClick: () => void }) {
  const c = L.categoryById.get(b.category_id!);
  const Icon = iconFor(c?.icon);
  const pct = Math.min(100, b.used * 100);
  return (
    <button type="button" onClick={onClick} className="block w-full border-b border-line py-4 text-left last:border-b-0 hover:bg-sunken/30">
      <div className="flex items-center gap-3.5">
        <Glyph color={catColor(c?.color)}>
          <Icon className="size-[1.1rem]" strokeWidth={1.5} aria-hidden="true" />
        </Glyph>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate text-[0.9375rem] font-medium">{c?.name}</span>
            <span className="type-body-sm tabular">
              <Amount cents={b.spent} size="sm" /> <span className="text-faint">/ {formatMoney(b.budget)}</span>
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(b.used * 100)} aria-label={`${c?.name} budget used`}>
            <div className={cn('h-full rounded-full', b.state === 'over' ? 'bg-critical' : b.state === 'warn' ? 'bg-attention' : '')} style={{ width: `${pct}%`, backgroundColor: b.state === 'ok' ? catColor(c?.color) : undefined }} />
          </div>
          <div className={cn('mt-1.5 type-caption font-normal', b.state === 'over' ? 'text-critical' : b.state === 'warn' ? 'text-attention' : 'text-muted')}>
            {b.state === 'over' ? `${formatMoney(-b.remaining)} over` : `${formatMoney(b.remaining)} left`}
          </div>
        </div>
      </div>
    </button>
  );
}

function BudgetSheet({ L, d, settings, categoryId, onClose }: { L: LedgerData; d: Dashboard; settings: SettingsRow; categoryId: string | null; onClose: () => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string>();
  const current = d.budgets.find((b) => b.category_id === categoryId);
  useEffect(() => {
    if (categoryId) {
      setAmount(current ? formatMoney(current.budget).slice(1) : '');
      setError(undefined);
    }
  }, [categoryId]); // eslint-disable-line react-hooks/exhaustive-deps
  const c = categoryId ? L.categoryById.get(categoryId) : undefined;

  async function save(cents: number) {
    try {
      await submit('budget.set', { category_id: categoryId, amount_cents: cents, period_type: settings.budget_period, effective_from: d.period.start });
      toast({ message: cents ? `${c?.name}: ${formatMoney(cents)} per ${PER[settings.budget_period]}` : `${c?.name} budget removed` });
      onClose();
    } catch (err) {
      toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t save.', tone: 'critical' });
    }
  }

  return (
    <Sheet open={!!categoryId} onClose={onClose} title={`${c?.name ?? ''} budget`} description={`Per ${PER[settings.budget_period]}, from this period (${formatCalendarDate(d.period.start)}) on. Earlier periods keep their budgets.`}>
      <div className="flex flex-col gap-5 pt-3 pb-2">
        <AmountField label={`Budget per ${PER[settings.budget_period]}`} large autoFocus value={amount} onChange={setAmount} error={error} />
        <Button
          variant="primary"
          size="lg"
          full
          onClick={() => {
            const cents = parseMoney(amount);
            if (!cents || cents <= 0) return setError('Enter an amount, or remove the budget.');
            void save(cents);
          }}
        >
          Save budget
        </Button>
        {current && (
          <Button variant="destructive" full onClick={() => void save(0)}>
            Remove budget
          </Button>
        )}
      </div>
    </Sheet>
  );
}

function PlannedSheet({ L, id, today, onClose }: { L: LedgerData; id: string | 'new' | null; today: string; onClose: () => void }) {
  const toast = useToast();
  const existing = id && id !== 'new' ? L.planned.find((p) => p.id === id) : undefined;
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!id) return;
    setName(existing?.name ?? '');
    setAmount(existing ? formatMoney(existing.amount_cents).slice(1) : '');
    setDate(existing?.date ?? today);
    setErrors({});
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(status: 'planned' | 'cancelled') {
    const cents = parseMoney(amount) ?? 0;
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = 'What is it?';
    if (cents <= 0) e.amount = 'Roughly how much?';
    setErrors(e);
    if (Object.keys(e).length) return;
    await submit('planned.upsert', { id: existing?.id ?? uuidv7(), name: name.trim(), amount_cents: cents, date, category_id: existing?.category_id ?? null, status });
    toast({ message: status === 'cancelled' ? 'Plan removed.' : 'Planned — set aside in safe to spend.' });
    onClose();
  }

  return (
    <Sheet open={!!id} onClose={onClose} title={existing ? 'Planned purchase' : 'Plan a purchase'} description="Counted as committed in safe to spend until you mark it done.">
      <div className="flex flex-col gap-5 pt-3 pb-2">
        <Field label="What" value={name} maxLength={60} placeholder="e.g. Birthday gift" error={errors.name} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <AmountField label="About" value={amount} error={errors.amount} onChange={setAmount} />
          <DateField label="When" value={date} min={today} onChange={setDate} />
        </div>
        <Button variant="primary" size="lg" full onClick={() => void save('planned')}>
          {existing ? 'Save' : 'Plan it'}
        </Button>
        {existing && (
          <Button variant="destructive" full onClick={() => void save('cancelled')}>
            Remove plan
          </Button>
        )}
      </div>
    </Sheet>
  );
}
