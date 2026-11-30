import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../lib/cn.ts';

type Variant = 'primary' | 'secondary' | 'quiet' | 'destructive';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  full?: boolean;
}

const VARIANT: Record<Variant, string> = {
  // The gold thread: use one primary button per screen.
  primary:
    'bg-[linear-gradient(140deg,var(--gold-2),var(--gold))] text-on-gold shadow-(--glow) hover:brightness-[1.04] active:brightness-95 disabled:bg-none disabled:bg-sunken disabled:text-faint disabled:shadow-none',
  secondary:
    'bg-surface text-ink border border-line shadow-sm hover:border-line-strong active:bg-sunken disabled:text-faint',
  quiet: 'bg-transparent text-ink hover:bg-sunken/70 active:bg-sunken disabled:text-faint',
  destructive:
    'bg-surface text-critical border border-line hover:border-critical/50 hover:bg-critical-soft active:bg-critical-soft disabled:text-faint',
};

const SIZE: Record<Size, string> = {
  sm: 'h-9 px-3.5 text-sm gap-1.5 rounded-[0.75rem]',
  md: 'h-12 px-5 text-[0.9375rem] gap-2 rounded-control',
  lg: 'h-14 px-6 text-base gap-2.5 rounded-control',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading = false, icon, full, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'relative inline-flex select-none items-center justify-center font-medium tracking-[-0.005em]',
        'transition-[background-color,border-color,filter,transform] duration-(--dur-micro) ease-aurelle',
        'active:scale-[0.985] disabled:cursor-not-allowed disabled:active:scale-100',
        VARIANT[variant],
        SIZE[size],
        full && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? <Spinner /> : icon}
      <span className={cn(loading && 'opacity-80')}>{children}</span>
    </button>
  );
});

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cn('size-4 animate-spin', className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  children: ReactNode;
}

/** Square 44px target with an accessible name. */
export function IconButton({ label, children, className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-11 items-center justify-center rounded-full text-ink',
        'transition-colors duration-(--dur-micro) hover:bg-sunken/70 active:bg-sunken',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
