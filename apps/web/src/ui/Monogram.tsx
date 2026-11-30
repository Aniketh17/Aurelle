import { cn } from '../lib/cn.ts';

/** The AURELLE mark: a serif "A" beneath a gold aureole. Colours follow the theme. */
export function Monogram({ className, framed = false }: { className?: string; framed?: boolean }) {
  return (
    <svg viewBox="0 0 512 512" className={cn('shrink-0', className)} aria-hidden="true">
      {/* The framed tile is the brand mark: ink in both themes, with a hairline so it reads on dark paper. */}
      {framed && <rect x="4" y="4" width="504" height="504" rx="112" fill="#1C1B18" stroke="#3D3A33" strokeWidth="8" />}
      <g transform={framed ? 'translate(256 262)' : 'translate(256 280) scale(1.12)'}>
        <path
          d="M-132 -14 A 140 140 0 0 1 132 -14"
          fill="none"
          stroke={framed ? '#CBA56A' : 'var(--gold)'}
          strokeWidth="9"
          strokeLinecap="round"
        />
        <g fill={framed ? '#EDE6D8' : 'currentColor'}>
          <polygon points="-6,-138 6,-138 -84,110 -100,110" />
          <polygon points="-6,-138 14,-138 112,110 72,110" />
          <rect x="-62" y="28" width="132" height="13" />
          <rect x="-128" y="104" width="62" height="12" rx="2" />
          <rect x="54" y="104" width="78" height="12" rx="2" />
        </g>
      </g>
    </svg>
  );
}

/** Spaced-capitals wordmark set in the display serif. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('font-display text-[1.0625rem] font-medium tracking-[0.32em] text-ink', className)}>
      AURELLE
    </span>
  );
}
