import type { CSSProperties, ReactNode } from 'react';
import { cn } from '../lib/cn.ts';

interface SectionProps {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}

/** Editorial section: small-caps overline, a hairline rule, then content. No boxes. */
export function Section({ title, action, children, className, style }: SectionProps) {
  return (
    <section className={cn('rise', className)} style={style} aria-label={title}>
      <header className="flex items-end justify-between gap-4 border-b border-line pb-2.5">
        <h2 className="type-overline text-muted">{title}</h2>
        {action}
      </header>
      <div className="pt-1">{children}</div>
    </section>
  );
}
