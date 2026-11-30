import { useId, useMemo, useState } from 'react';
import { Check, Plus, UserRound } from 'lucide-react';
import { live } from '@aurelle/core';
import type { RowOf } from '@aurelle/contracts';
import { cn } from '../../lib/cn.ts';
import { catColor, iconFor } from '../../ui/icons.ts';
import { SelectField } from '../../ui/Inputs.tsx';

/** Horizontal, scrollable category chooser (radio group). */
export function CategoryChips({
  categories,
  kind,
  value,
  onChange,
  error,
}: {
  categories: RowOf<'categories'>[];
  kind: 'expense' | 'income';
  value: string | null;
  onChange: (id: string) => void;
  error?: string;
}) {
  const id = useId();
  const list = live(categories).filter((c) => c.kind === kind && (!c.archived_at || c.id === value));
  return (
    <div className="flex flex-col gap-1.5">
      <span id={id} className="type-caption text-muted">
        Category
      </span>
      <div role="radiogroup" aria-labelledby={id} className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6">
        {list.map((c) => {
          const Icon = iconFor(c.icon);
          const selected = c.id === value;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(c.id)}
              className={cn(
                'flex h-11 shrink-0 items-center gap-2 rounded-full border px-3.5 text-[0.875rem] transition-colors',
                selected ? 'border-gold bg-gold text-on-gold' : 'border-line bg-surface text-ink hover:border-line-strong',
              )}
            >
              <Icon className="size-4" strokeWidth={1.75} style={{ color: selected ? undefined : catColor(c.color) }} aria-hidden="true" />
              {c.name}
            </button>
          );
        })}
      </div>
      {error && <p className="type-caption text-critical">{error}</p>}
    </div>
  );
}

export function AccountSelect({
  accounts,
  value,
  onChange,
  label = 'From',
  exclude,
}: {
  accounts: RowOf<'accounts'>[];
  value: string;
  onChange: (id: string) => void;
  label?: string;
  exclude?: string;
}) {
  const options = live(accounts)
    .filter((a) => (!a.archived_at || a.id === value) && a.id !== exclude)
    .map((a) => ({ value: a.id, label: a.name }));
  return <SelectField label={label} value={value} onChange={onChange} options={options} />;
}

export interface PersonChoice {
  /** existing person id, or null for a new person */
  id: string | null;
  newName: string;
}

/** Choose an existing person or type a new name. */
export function PersonPicker({
  people,
  value,
  onChange,
  label = 'Who',
  exclude = [],
}: {
  people: RowOf<'people'>[];
  value: PersonChoice;
  onChange: (v: PersonChoice) => void;
  label?: string;
  exclude?: string[];
}) {
  const [adding, setAdding] = useState(value.id === null && value.newName !== '');
  const list = useMemo(() => live(people).filter((p) => !p.archived_at && !exclude.includes(p.id)), [people, exclude]);
  const labelId = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className="type-caption text-muted">
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-2">
        {list.map((p) => {
          const selected = value.id === p.id;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => {
                setAdding(false);
                onChange({ id: p.id, newName: '' });
              }}
              className={cn('inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm', selected ? 'border-gold bg-gold text-on-gold' : 'border-line bg-surface')}
            >
              {selected && <Check className="size-3.5" strokeWidth={2.5} aria-hidden="true" />}
              {p.name}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => {
            setAdding(true);
            onChange({ id: null, newName: '' });
          }}
          className={cn('inline-flex h-10 items-center gap-1.5 rounded-full border border-dashed px-3.5 text-sm', adding ? 'border-gold' : 'border-line-strong text-muted')}
        >
          <Plus className="size-3.5" strokeWidth={2} aria-hidden="true" />
          Someone new
        </button>
      </div>
      {adding && (
        <div className="mt-1 flex h-12 items-center gap-2 rounded-control border border-line bg-surface px-3 focus-within:border-gold">
          <UserRound className="size-4 text-faint" strokeWidth={1.5} aria-hidden="true" />
          <input
            aria-label="New person’s name"
            autoFocus
            maxLength={60}
            placeholder="Their name"
            value={value.newName}
            onChange={(e) => onChange({ id: null, newName: e.target.value })}
            className="h-full flex-1 bg-transparent outline-none focus-visible:shadow-none focus-visible:outline-none"
          />
        </div>
      )}
    </div>
  );
}

/** Initials for a person avatar. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : (parts[0]?.[1] ?? ''))).toUpperCase();
}
