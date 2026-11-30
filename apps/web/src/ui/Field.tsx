import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../lib/cn.ts';

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: ReactNode;
  error?: string;
  trailing?: ReactNode;
}

/** Labelled text input with hint and inline error (announced via aria-describedby). */
export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field(
  { label, hint, error, trailing, className, id, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = `${inputId}-hint`;
  const errId = `${inputId}-err`;
  const describedBy = [hint && hintId, error && errId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={inputId} className="type-caption text-muted">
        {label}
      </label>
      <div
        className={cn(
          'flex h-13 items-center rounded-control border bg-surface px-4 shadow-sm',
          'transition-[border-color,box-shadow] duration-(--dur-micro)',
          'focus-within:border-gold focus-within:shadow-[0_0_0_4px_var(--gold-soft)]',
          error ? 'border-critical' : 'border-line',
        )}
      >
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="h-full min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-faint focus-visible:shadow-none focus-visible:outline-none"
          {...rest}
        />
        {trailing}
      </div>
      {hint && !error && (
        <p id={hintId} className="type-caption font-normal text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} className="type-caption text-critical">
          {error}
        </p>
      )}
    </div>
  );
});
