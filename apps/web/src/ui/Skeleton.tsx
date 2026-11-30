import { cn } from '../lib/cn.ts';

/** Loading placeholder with a slow, warm shimmer (static under reduced motion). */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('rounded-lg bg-sunken', className)}
      style={{
        backgroundImage: 'linear-gradient(100deg, transparent 30%, var(--surface) 50%, transparent 70%)',
        backgroundSize: '200% 100%',
        animation: 'shimmer 1.6s var(--ease) infinite',
      }}
    />
  );
}
