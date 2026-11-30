import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '../lib/cn.ts';
import { IconButton } from './Button.tsx';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  /** Visually hide the title (it stays the dialog's accessible name). */
  hideTitle?: boolean;
  className?: string;
}

/**
 * Bottom sheet on phones, centred dialog from 640px. Built on native <dialog> with showModal(),
 * which provides focus containment, Escape to close and an inert background for free.
 */
export function Sheet({ open, onClose, title, description, children, hideTitle, className }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      // No onClose here: the native close event also fires when WE close the dialog in code,
      // which would cancel whatever the app opens next. Only user actions call onClose.
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // A click on the backdrop lands on the <dialog> element itself.
        if (e.target === e.currentTarget) onClose();
      }}
      className={cn(
        'aurelle-sheet m-0 mt-auto w-full max-w-none border-0 bg-transparent p-0 text-ink',
        'sm:m-auto sm:w-[min(32rem,calc(100vw-2rem))]',
      )}
    >
      <div
        className={cn(
          'relative max-h-[88dvh] overflow-y-auto rounded-t-card border border-(--rim) bg-surface-strong shadow-lg backdrop-blur-2xl backdrop-saturate-150 sm:rounded-card',
          'pb-[calc(1.25rem+var(--safe-bottom))] sm:pb-6',
          className,
        )}
      >
        <div className="sticky top-0 z-10 bg-surface-strong px-5 pt-2.5 pb-2 backdrop-blur-xl sm:px-6 sm:pt-5">
          <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-line sm:hidden" aria-hidden="true" />
          <div className="flex items-start justify-between gap-4">
            <div className={cn(hideTitle && 'sr-only')}>
              <h2 id={titleId} className="type-display-m">
                {title}
              </h2>
              {description && (
                <p id={descId} className="mt-1 type-body-sm text-muted">
                  {description}
                </p>
              )}
            </div>
            <IconButton label="Close" onClick={onClose} className="-mt-1 -mr-2 ml-auto shrink-0 text-muted">
              <X className="size-5" strokeWidth={1.5} />
            </IconButton>
          </div>
        </div>
        <div className="px-5 sm:px-6">{children}</div>
      </div>
    </dialog>
  );
}
