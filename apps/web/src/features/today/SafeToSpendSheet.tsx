import { formatCalendarDate, type SafeToSpend } from '@aurelle/core';
import type { LedgerData } from '../../data/ledger.ts';
import { Amount } from '../../ui/Amount.tsx';
import { Sheet } from '../../ui/Sheet.tsx';

const KIND_NOTE: Record<string, string> = {
  available: 'Actual · your spending accounts today',
  buffer: 'Kept untouched',
  obligation: 'Scheduled bill · not paid yet',
  planned: 'Planned purchase',
  budget: 'Unspent essential budget this period',
  i_owe: 'Money you owe',
};

/** "How is this worked out?" — every line of the safe-to-spend calculation (Phase 9 traceability, early). */
export function SafeToSpendSheet({ open, onClose, sts, L }: { open: boolean; onClose: () => void; sts: SafeToSpend; L: LedgerData }) {
  const label = (l: SafeToSpend['lines'][number]) => {
    if (l.kind === 'budget') return `${L.categoryById.get(l.label)?.name ?? l.label} budget`;
    if (l.kind === 'i_owe') return `You owe ${L.personById.get(l.label)?.name ?? 'someone'}`;
    return l.label;
  };
  return (
    <Sheet open={open} onClose={onClose} title="Safe to spend" description={`Until ${formatCalendarDate(sts.horizonEnd, 'long')} · ${sts.days} ${sts.days === 1 ? 'day' : 'days'}`}>
      <div className="pt-2 pb-2">
        {sts.lines.map((l, i) => (
          <div key={`${l.kind}-${l.ref ?? i}-${l.date ?? ''}`} className="flex items-baseline justify-between gap-4 border-b border-line py-3">
            <div className="min-w-0">
              <div className="truncate text-[0.9375rem]">{label(l)}</div>
              <div className="type-caption font-normal text-muted">
                {KIND_NOTE[l.kind]}
                {l.date ? ` · ${formatCalendarDate(l.date)}` : ''}
              </div>
            </div>
            <Amount cents={l.cents} signDisplay={l.kind === 'available' ? 'auto' : 'always'} tone={l.kind === 'available' ? 'ink' : 'muted'} />
          </div>
        ))}
        <div className="flex items-baseline justify-between py-4">
          <span className="font-medium">Safe to spend</span>
          <Amount cents={sts.cents} tone={sts.cents < 0 ? 'critical' : 'ink'} className="font-semibold" />
        </div>
        <ul className="mt-2 flex flex-col gap-1.5 rounded-control bg-sunken p-4 type-body-sm text-muted">
          {sts.assumptions.map((a) => (
            <li key={a}>· {a}</li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}
