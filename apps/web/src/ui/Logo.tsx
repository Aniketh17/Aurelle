import { useId } from 'react';
import { cn } from '../lib/cn.ts';

/** Sprout geometry on a 512 grid: a coin (the seed), a stem, a small leaf and a big rising leaf. */
export function Sprout({ leaf = 'currentColor', coin = 'currentColor', coinInk = 'transparent' }: { leaf?: string; coin?: string; coinInk?: string }) {
  return (
    <g>
      <path d="M256 330 C256 286 250 246 262 196" fill="none" stroke={leaf} strokeWidth="24" strokeLinecap="round" />
      <path d="M254 258 C200 258 150 226 140 162 C202 160 248 196 254 258 Z" fill={leaf} opacity="0.82" />
      <path d="M262 204 C268 140 320 96 398 94 C400 172 344 218 262 204 Z" fill={leaf} />
      <circle cx="256" cy="372" r="50" fill={coin} />
      <circle cx="256" cy="372" r="28" fill="none" stroke={coinInk} strokeWidth="10" />
    </g>
  );
}

/** The Fintree mark. `framed` = the app-icon tile (jade glass); otherwise just the sprout in brand jade. */
export function LogoMark({ className, framed = false }: { className?: string; framed?: boolean }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 512 512" className={cn('shrink-0', className)} aria-hidden="true">
      {framed ? (
        <>
          <defs>
            <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#4fd9ad" />
              <stop offset="0.55" stopColor="#14a07a" />
              <stop offset="1" stopColor="#0b7a5c" />
            </linearGradient>
            <radialGradient id={`${id}h`} cx="0.25" cy="0.15" r="0.7">
              <stop offset="0" stopColor="#fff" stopOpacity="0.45" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="512" height="512" rx="132" fill={`url(#${id}g)`} />
          <rect width="512" height="512" rx="132" fill={`url(#${id}h)`} />
          <rect x="6" y="6" width="500" height="500" rx="126" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="6" />
          <Sprout leaf="#ffffff" coin="#ffffff" coinInk="#14a07a" />
        </>
      ) : (
        <Sprout leaf="var(--gold)" coin="var(--gold-2)" coinInk="var(--paper)" />
      )}
    </svg>
  );
}

/** Lowercase, friendly wordmark in the display face. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('font-display text-[1.375rem] font-bold tracking-[-0.03em] text-ink', className)}>
      fin<span className="text-gold">tree</span>
    </span>
  );
}
