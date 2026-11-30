import type { CSSProperties, ReactNode } from 'react';
import { cn } from '../lib/cn.ts';

interface SectionProps {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  id?: string;
}

/** A glass card: small-caps overline, then content. */
export function Section({ title, action, children, className, style, id }: SectionProps) {
  return (
    <section id={id} className={cn('rise glass rounded-card px-5 pt-4 pb-2 sm:px-6', className)} style={style} aria-label={title}>
      <header className="flex items-end justify-between gap-4 pb-1">
        <h2 className="type-overline text-muted">{title}</h2>
        {action}
      </header>
      <div className="pt-1">{children}</div>
    </section>
  );
}
