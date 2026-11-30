import { formatCalendarDate, formatMoney } from '@aurelle/core';

/**
 * Eight weeks of spending as quiet bars. The current week is ink; the rest recede.
 * Values are labelled for screen readers and on the extremes for sighted users.
 */
export function WeeklyBars({ weeks }: { weeks: { start: string; cents: number }[] }) {
  const max = Math.max(1, ...weeks.map((w) => w.cents));
  const avg = weeks.slice(0, -1).reduce((s, w) => s + Math.max(0, w.cents), 0) / Math.max(1, weeks.length - 1);
  return (
    <figure>
      <div className="flex h-28 items-end gap-2" role="img" aria-label={weeks.map((w) => `Week of ${formatCalendarDate(w.start)}: ${formatMoney(Math.max(0, w.cents))}`).join('; ')}>
        {weeks.map((w, i) => {
          const current = i === weeks.length - 1;
          const h = Math.max(2, (Math.max(0, w.cents) / max) * 100);
          return (
            <div key={w.start} className="flex h-full flex-1 flex-col justify-end">
              <div
                className="w-full rounded-t-[4px] transition-[height] duration-(--dur-sheet) ease-aurelle"
                style={{ height: `${h}%`, backgroundColor: current ? 'var(--ink)' : 'color-mix(in oklab, var(--ink-muted) 35%, transparent)' }}
              />
            </div>
          );
        })}
      </div>
      <figcaption className="mt-2 flex justify-between type-caption font-normal text-faint">
        <span>{formatCalendarDate(weeks[0]!.start)}</span>
        <span>
          8-week average <span className="text-muted tabular">{formatMoney(Math.round(avg))}</span>
        </span>
        <span className="text-ink">This week</span>
      </figcaption>
    </figure>
  );
}
