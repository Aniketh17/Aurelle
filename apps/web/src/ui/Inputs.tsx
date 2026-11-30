import { useId, type ReactNode, type SelectHTMLAttributes } from 'react';
import { Check } from 'lucide-react';
import { formatMoney, parseMoney } from '@aurelle/core';
import { cn } from '../lib/cn.ts';

const shell =
  'flex h-13 items-center rounded-control border bg-surface px-4 shadow-sm transition-[border-color,box-shadow] duration-(--dur-micro) focus-within:border-gold focus-within:shadow-[0_0_0_4px_var(--gold-soft)]';
const bare = 'h-full min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-faint focus-visible:shadow-none focus-visible:outline-none';

function Label({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="type-caption text-muted">
      {children}
    </label>
  );
}

function Help({ id, hint, error }: { id: string; hint?: ReactNode; error?: string }) {
  if (error)
    return (
      <p id={id} className="type-caption text-critical">
        {error}
      </p>
    );
  if (hint)
    return (
      <p id={id} className="type-caption font-normal text-muted">
        {hint}
      </p>
    );
  return null;
}

interface AmountFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: ReactNode;
  error?: string;
  allowNegative?: boolean;
  placeholder?: string;
  large?: boolean;
  autoFocus?: boolean;
  className?: string;
}

/** NZ dollar input. Keeps the user's text while typing; tidies to "1,284.60" on blur when valid. */
export function AmountField({ label, value, onChange, hint, error, allowNegative, placeholder = '0.00', large, autoFocus, className }: AmountFieldProps) {
  const id = useId();
  const helpId = `${id}-help`;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      <div className={cn(shell, error ? 'border-critical' : 'border-line', large && 'h-18 px-5')}>
        <span className={cn('mr-1.5 text-muted', large ? 'font-display text-2xl' : 'text-base')} aria-hidden="true">
          $
        </span>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          autoFocus={autoFocus}
          enterKeyHint="next"
          placeholder={placeholder}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={hint || error ? helpId : undefined}
          onChange={(e) => {
            const v = e.target.value.replace(allowNegative ? /[^0-9.,\-−]/g : /[^0-9.,]/g, '');
            onChange(v);
          }}
          onBlur={() => {
            const cents = parseMoney(value);
            if (cents !== null && value.trim() !== '') onChange(formatMoney(cents).replace('$', '').replace('-', '-'));
          }}
          className={cn(bare, 'tabular', large && 'font-display text-[2rem] tracking-tight')}
        />
      </div>
      <Help id={helpId} hint={hint} error={error} />
    </div>
  );
}

interface DateFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: ReactNode;
  error?: string;
  min?: string;
  max?: string;
  className?: string;
}

/** Native date picker (excellent on iOS), styled to match. Value is "YYYY-MM-DD". */
export function DateField({ label, value, onChange, hint, error, min, max, className }: DateFieldProps) {
  const id = useId();
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      <div className={cn(shell, error ? 'border-critical' : 'border-line')}>
        <input
          id={id}
          type="date"
          value={value}
          min={min}
          max={max}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={hint || error ? `${id}-help` : undefined}
          className={cn(bare, 'appearance-none tabular [&::-webkit-date-and-time-value]:text-left')}
        />
      </div>
      <Help id={`${id}-help`} hint={hint} error={error} />
    </div>
  );
}

interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
}

export function SelectField({ label, value, onChange, options, className, ...rest }: SelectFieldProps) {
  const id = useId();
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      <div className={cn(shell, 'border-line pr-3')}>
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={cn(bare, 'appearance-none')} {...rest}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <svg className="size-4 shrink-0 text-faint" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </div>
    </div>
  );
}

interface ChoiceProps {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  icon?: ReactNode;
  description?: string;
  role?: 'checkbox' | 'radio';
  className?: string;
}

/** A large tappable option (radio or checkbox semantics) used for conversational choices. */
export function Choice({ selected, onClick, children, icon, description, role = 'radio', className }: ChoiceProps) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-3.5 rounded-control border px-4 py-3.5 text-left',
        'transition-[border-color,background-color,box-shadow] duration-(--dur-standard) ease-aurelle',
        selected ? 'border-gold bg-surface-strong shadow-md ring-1 ring-gold' : 'border-line bg-surface/60 hover:border-line-strong',
        className,
      )}
    >
      {icon && (
        <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full', selected ? 'bg-gold-soft text-gold-ink' : 'bg-sunken text-muted')}>
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-[0.9375rem] font-medium text-ink">{children}</span>
        {description && <span className="block type-body-sm text-muted">{description}</span>}
      </span>
      <span
        className={cn(
          'flex size-5.5 shrink-0 items-center justify-center border transition-colors',
          role === 'radio' ? 'rounded-full' : 'rounded-md',
          selected ? 'border-gold bg-gold text-on-gold' : 'border-line-strong',
        )}
        aria-hidden="true"
      >
        {selected && <Check className="size-3.5" strokeWidth={2.5} />}
      </span>
    </button>
  );
}

/** Compact pill toggle for multi-select lists (e.g. which bills you have). */
export function Pill({ selected, onClick, children, icon }: { selected: boolean; onClick: () => void; children: ReactNode; icon?: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'inline-flex h-11 items-center gap-2 rounded-full border px-4 text-[0.9375rem]',
        'transition-[background-color,border-color,color] duration-(--dur-standard)',
        selected ? 'border-gold bg-gold text-on-gold' : 'border-line bg-surface text-ink hover:border-line-strong',
      )}
    >
      {icon}
      {children}
    </button>
  );
}

/** Accessible switch (role="switch"). */
export function Switch({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <label htmlFor={id} className="text-[0.9375rem] font-medium text-ink">
          {label}
        </label>
        {description && <p className="type-body-sm text-muted">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-8 w-13 shrink-0 rounded-full transition-colors duration-(--dur-standard)',
          checked ? 'bg-gold' : 'bg-line-strong',
        )}
      >
        <span
          className={cn(
            'absolute top-1 left-1 size-6 rounded-full bg-surface shadow-sm transition-transform duration-(--dur-standard) ease-aurelle',
            checked && 'translate-x-5',
          )}
        />
      </button>
    </div>
  );
}

/** "What does this mean?" — inline explanation for financial terms (brief §5). */
export function Explain({ summary = 'What does this mean?', children }: { summary?: string; children: ReactNode }) {
  return (
    <details className="group rounded-control border border-line bg-surface/50 px-4 py-3 [&_summary::-webkit-details-marker]:hidden">
      <summary className="cursor-pointer list-none type-body-sm font-medium text-gold-ink">
        <span className="inline-block transition-transform group-open:rotate-90" aria-hidden="true">
          ›
        </span>{' '}
        {summary}
      </summary>
      <div className="mt-2 type-body-sm text-muted">{children}</div>
    </details>
  );
}
