import type { ReactNode } from 'react';
import { cn } from '../lib/cn.ts';

interface ListRowProps {
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  trailingSub?: ReactNode;
  onClick?: () => void;
  className?: string;
}

/** One line of the ledger: hairline-separated, 56px+ tall, figures right-aligned. */
export function ListRow({ leading, title, subtitle, trailing, trailingSub, onClick, className }: ListRowProps) {
  const content = (
    <>
      {leading && <div className="shrink-0">{leading}</div>}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[0.9375rem] font-medium text-ink">{title}</div>
        {subtitle && <div className="truncate type-body-sm text-muted">{subtitle}</div>}
      </div>
      {(trailing || trailingSub) && (
        <div className="flex shrink-0 flex-col items-end">
          {trailing}
          {trailingSub && <div className="type-caption font-normal text-muted">{trailingSub}</div>}
        </div>
      )}
    </>
  );
  const base = cn('flex min-h-16 w-full items-center gap-3.5 border-b border-line py-3 text-left last:border-b-0', className);
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cn(base, 'transition-colors hover:bg-sunken/40 active:bg-sunken/60')}>
        {content}
      </button>
    );
  }
  return <div className={base}>{content}</div>;
}

/** Circular glyph used as a row's leading element (category, person initials). */
export function Glyph({ children, color = 'var(--ink-muted)' }: { children: ReactNode; color?: string }) {
  return (
    <span
      className="flex size-10 items-center justify-center rounded-full text-[0.8125rem] font-semibold"
      style={{ color, backgroundColor: `color-mix(in oklab, ${color} 13%, transparent)` }}
    >
      {children}
    </span>
  );
}
