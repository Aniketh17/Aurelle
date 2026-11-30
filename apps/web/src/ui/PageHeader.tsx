import type { ReactNode } from 'react';

interface PageHeaderProps {
  overline: string;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}

export function PageHeader({ overline, title, children, action }: PageHeaderProps) {
  return (
    <header className="rise mb-10 flex items-start justify-between gap-4 lg:mb-14">
      {/* pr-12 keeps the title clear of the mobile Settings button */}
      <div className="pr-12 lg:pr-0">
        <p className="type-overline text-gold-ink">{overline}</p>
        <h1 className="mt-2 type-display-l text-balance">{title}</h1>
        {children && <div className="mt-3 max-w-[40ch] type-body text-muted">{children}</div>}
      </div>
      {action}
    </header>
  );
}
