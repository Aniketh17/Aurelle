import { formatMoney, type Cents } from '@aurelle/core';

export interface RibbonSegment {
  label: string;
  spent: Cents;
  budget: Cents;
  color: string;
}

/**
 * The budget ribbon: one continuous band for the whole period. Each category gets width in
 * proportion to its budget; the filled portion shows what's spent. Over-spend is marked with
 * a terracotta tick, never colour alone (the legend states it in words).
 */
export function Ribbon({ segments }: { segments: RibbonSegment[] }) {
  const total = segments.reduce((s, x) => s + x.budget, 0) || 1;
  return (
    <figure>
      <div className="flex h-3 w-full gap-[3px]" role="img" aria-label={segments.map((s) => `${s.label}: ${formatMoney(s.spent)} of ${formatMoney(s.budget)}`).join('; ')}>
        {segments.map((s) => {
          const pct = Math.min(1, s.budget ? s.spent / s.budget : 0);
          return (
            <div
              key={s.label}
              className="relative h-full overflow-hidden rounded-[3px] first:rounded-l-full last:rounded-r-full"
              style={{ flexGrow: s.budget / total, backgroundColor: `color-mix(in oklab, ${s.color} 16%, var(--surface-sunken))` }}
            >
              <div className="absolute inset-y-0 left-0" style={{ width: `${pct * 100}%`, backgroundColor: s.color }} />
              {s.spent > s.budget && <div className="absolute inset-y-0 right-0 w-[3px] bg-critical" />}
            </div>
          );
        })}
      </div>
      <figcaption className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-3">
        {segments.map((s) => (
          <div key={s.label} className="flex items-center gap-2 type-caption font-normal text-muted">
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: s.color }} aria-hidden="true" />
            <span className="truncate text-ink">{s.label}</span>
            <span className="ml-auto tabular">
              {formatMoney(s.spent)}
              <span className="text-faint"> / {formatMoney(s.budget).replace('.00', '')}</span>
            </span>
          </div>
        ))}
      </figcaption>
    </figure>
  );
}
