import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { ArrowLeftRight, HandCoins, Landmark, Receipt, ReceiptText, Scale, type LucideIcon } from 'lucide-react';
import type { Occurrence } from '@aurelle/core';
import { useSettings } from '../../data/hooks.ts';
import { cn } from '../../lib/cn.ts';
import { Sheet } from '../../ui/Sheet.tsx';
import { ExpenseSheet } from './ExpenseSheet.tsx';
import { ReceiptSheet } from '../documents/ReceiptSheet.tsx';
import { BalanceCheckSheet, BillSheet, IncomeSheet, SettleSheet, SomeonePaidSheet, TransferSheet } from './OtherSheets.tsx';

export type CaptureRequest =
  | { kind: 'menu' }
  | { kind: 'expense'; occurrence?: Occurrence | null; editId?: string | null }
  | { kind: 'income'; occurrence?: Occurrence | null }
  | { kind: 'someone-paid' }
  | { kind: 'transfer' }
  | { kind: 'balance-check' }
  | { kind: 'settle'; personId: string }
  | { kind: 'bill'; scheduleId?: string | null; billKind?: 'expense' | 'income' }
  | { kind: 'receipt' };

const CaptureContext = createContext<(r: CaptureRequest) => void>(() => {});

/** Open any capture sheet from anywhere: `const capture = useCapture(); capture({ kind: 'expense' })`. */
export function useCapture() {
  return useContext(CaptureContext);
}

export function CaptureProvider({ children }: { children: ReactNode }) {
  const [req, setReq] = useState<CaptureRequest | null>(null);
  const close = useCallback(() => setReq(null), []);
  const open = useCallback((r: CaptureRequest) => setReq(r), []);
  const value = useMemo(() => open, [open]);

  return (
    <CaptureContext.Provider value={value}>
      {children}
      <CaptureMenu open={req?.kind === 'menu'} onClose={close} onPick={open} />
      <ExpenseSheet
        open={req?.kind === 'expense'}
        onClose={close}
        occurrence={req?.kind === 'expense' ? req.occurrence : null}
        editId={req?.kind === 'expense' ? req.editId : null}
      />
      <IncomeSheet open={req?.kind === 'income'} onClose={close} occurrence={req?.kind === 'income' ? req.occurrence : null} />
      <SomeonePaidSheet open={req?.kind === 'someone-paid'} onClose={close} />
      <TransferSheet open={req?.kind === 'transfer'} onClose={close} />
      <BalanceCheckSheet open={req?.kind === 'balance-check'} onClose={close} />
      <SettleSheet open={req?.kind === 'settle'} onClose={close} personId={req?.kind === 'settle' ? req.personId : null} />
      <BillSheet
        open={req?.kind === 'bill'}
        onClose={close}
        scheduleId={req?.kind === 'bill' ? (req.scheduleId ?? null) : null}
        kind={req?.kind === 'bill' ? req.billKind : 'expense'}
      />
      <ReceiptSheet open={req?.kind === 'receipt'} onClose={close} />
    </CaptureContext.Provider>
  );
}

interface Action {
  label: string;
  hint: string;
  icon: LucideIcon;
  request?: CaptureRequest;
  /** Phase that brings it to life, when not yet available. */
  soon?: number;
}

const ACTIONS: Action[] = [
  { label: 'Expense', hint: 'Something you paid for — split it if friends owe you', icon: ReceiptText, request: { kind: 'expense' } },
  { label: 'Income', hint: 'Pay, or money that came in', icon: Landmark, request: { kind: 'income' } },
  { label: 'Someone paid for me', hint: 'You owe them your share', icon: HandCoins, request: { kind: 'someone-paid' } },
  { label: 'Transfer', hint: 'Between your accounts, e.g. cash out', icon: ArrowLeftRight, request: { kind: 'transfer' } },
  { label: 'Balance check', hint: 'Match Fintree to your bank app', icon: Scale, request: { kind: 'balance-check' } },
  { label: 'Scan receipt or bill', hint: 'Read on your phone, then attach or record', icon: Receipt, request: { kind: 'receipt' } },
];

function CaptureMenu({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (r: CaptureRequest) => void }) {
  const settings = useSettings();
  const ready = !!settings.onboarding_completed_at;
  return (
    <Sheet open={open} onClose={onClose} title="Capture" description={ready ? 'Record something in a few seconds.' : 'Finish setup first — your opening balance is the starting line.'}>
      <ul className="grid grid-cols-1 gap-2 pt-2 pb-1 sm:grid-cols-2">
        {ACTIONS.map(({ label, hint, icon: Icon, request, soon }) => {
          const enabled = ready && !!request;
          return (
            <li key={label}>
              <button
                type="button"
                disabled={!enabled}
                onClick={() => request && onPick(request)}
                className={cn(
                  'flex w-full items-center gap-3.5 rounded-control border px-3.5 py-3 text-left transition-colors',
                  enabled ? 'border-line bg-surface hover:border-line-strong active:bg-sunken' : 'cursor-not-allowed border-line bg-paper/60',
                )}
              >
                <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full', enabled ? 'bg-gold-soft text-gold-ink' : 'bg-sunken text-faint')}>
                  <Icon className="size-[1.15rem]" strokeWidth={1.5} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-[0.9375rem] font-medium', enabled ? 'text-ink' : 'text-ink/60')}>{label}</span>
                  <span className="block truncate type-caption font-normal text-muted">{hint}</span>
                </span>
                {soon && <span className="shrink-0 rounded-full border border-line px-2 py-0.5 type-caption text-faint">Soon</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
