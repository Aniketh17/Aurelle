import type { ReactNode } from 'react';
import { cn } from '../lib/cn.ts';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** An inviting first step — never an empty chart frame. */
export function EmptyState({ icon, title, children, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-12 text-center', className)}>
      <div className="relative mb-6 flex size-16 items-center justify-center rounded-full bg-surface text-gold-ink shadow-sm">
        <span className="absolute inset-[-6px] rounded-full border border-gold/35" aria-hidden="true" />
        {icon}
      </div>
      <h2 className="type-display-m max-w-[18ch]">{title}</h2>
      <div className="mt-2 max-w-[34ch] type-body-sm text-muted">{children}</div>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
