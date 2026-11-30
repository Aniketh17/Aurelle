import { formatMoney, moneyParts, type Cents } from '@aurelle/core';
import { cn } from '../lib/cn.ts';

type Size = 'hero' | 'lg' | 'md' | 'sm';
type Tone = 'ink' | 'muted' | 'gold' | 'positive' | 'attention' | 'critical';

interface AmountProps {
  cents: Cents;
  /**
   * actual: recorded fact, set upright.
   * forecast: estimate, set in italic with "≈" — never mistakable for confirmed money (brief §4F).
   */
  kind?: 'actual' | 'forecast';
  size?: Size;
  tone?: Tone;
  signDisplay?: 'auto' | 'always' | 'never';
  className?: string;
}

const SIZE: Record<Size, string> = {
  hero: 'type-display-xl',
  lg: 'type-display-l',
  md: 'font-sans text-base font-medium tabular',
  sm: 'font-sans text-sm font-medium tabular',
};

const TONE: Record<Tone, string> = {
  ink: 'text-ink',
  muted: 'text-muted',
  gold: 'text-gold-ink',
  positive: 'text-positive',
  attention: 'text-attention',
  critical: 'text-critical',
};

/**
 * Money, typeset. Large sizes use editorial serif numerals with the symbol and cents set small
 * and raised (like a menu price); small sizes use tabular sans figures that align in lists.
 */
export function Amount({ cents, kind = 'actual', size = 'md', tone = 'ink', signDisplay = 'auto', className }: AmountProps) {
  const p = moneyParts(cents, { signDisplay });
  const forecast = kind === 'forecast';
  const display = size === 'hero' || size === 'lg';
  const sign = p.sign === '-' ? '−' : p.sign;
  const spoken = `${forecast ? 'approximately ' : ''}${formatMoney(cents, { signDisplay })}`;

  if (!display) {
    return (
      <span className={cn(SIZE[size], TONE[tone], forecast && 'italic', 'whitespace-nowrap', className)}>
        <span className="sr-only">{spoken}</span>
        <span aria-hidden="true">
          {forecast && <span className="mr-0.5 not-italic opacity-70">≈</span>}
          {sign}
          {p.symbol}
          {p.whole}.{p.fraction}
        </span>
      </span>
    );
  }

  return (
    <span
      className={cn(SIZE[size], TONE[tone], 'inline-flex items-start whitespace-nowrap tabular', forecast && 'italic', className)}
    >
      <span className="sr-only">{spoken}</span>
      <span aria-hidden="true" className="contents">
        {forecast && <span className="mr-1 self-center text-[0.5em] not-italic text-muted">≈</span>}
        {sign && <span className="mr-0.5 font-light">{sign}</span>}
        <span className="mt-[0.16em] mr-[0.04em] text-[0.46em] leading-none font-normal text-muted">{p.symbol}</span>
        <span>{p.whole}</span>
        <span className="mt-[0.16em] ml-[0.06em] text-[0.46em] leading-none text-muted">.{p.fraction}</span>
      </span>
    </span>
  );
}
