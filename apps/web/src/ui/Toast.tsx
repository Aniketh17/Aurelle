import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '../lib/cn.ts';

interface ToastInput {
  message: string;
  tone?: 'neutral' | 'critical';
  action?: { label: string; onAction: () => void };
  durationMs?: number;
}
interface ToastItem extends ToastInput {
  id: number;
}

const ToastContext = createContext<(t: ToastInput) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

/** Quiet confirmations with optional Undo, announced politely to screen readers. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const next = useRef(1);

  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);

  const show = useCallback(
    (t: ToastInput) => {
      const id = next.current++;
      // One message at a time: a new toast replaces the previous one (calm, never stacked over content).
      setItems([{ ...t, id }]);
      setTimeout(() => dismiss(id), t.durationMs ?? (t.action ? 6000 : 3500));
    },
    [dismiss],
  );

  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 z-50 flex flex-col items-center gap-2 px-4 bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+1.5rem)] lg:bottom-6"
      >
        {items.map((t) => (
          <div
            key={t.id}
            role="status"
            className={cn(
              'rise pointer-events-auto flex min-h-12 w-full max-w-md items-center gap-3 rounded-control px-4 py-2.5 shadow-lg',
              'glass text-ink',
            )}
          >
            {t.tone === 'critical' && <span className="size-1.5 shrink-0 rounded-full bg-critical" aria-hidden="true" />}
            <p className="flex-1 type-body-sm">{t.message}</p>
            {t.action && (
              <button
                type="button"
                className="-mr-1 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-gold-ink hover:bg-gold-soft"
                onClick={() => {
                  t.action!.onAction();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
