import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { Scale } from 'lucide-react';
import {
  addDays,
  balance,
  daysBetween,
  formatCalendarDate,
  live,
  occurrences,
  partOfDay,
  todayIn,
  type Occurrence,
} from '@aurelle/core';
import { STEPS, type Draft } from '../onboarding/draft.ts';
import { useOnboardingDraft, useSettingsState } from '../../data/hooks.ts';
import { useLedger } from '../../data/ledger.ts';
import { Amount } from '../../ui/Amount.tsx';
import { Button } from '../../ui/Button.tsx';
import { PageHeader } from '../../ui/PageHeader.tsx';
import { Section } from '../../ui/Section.tsx';
import { Glyph } from '../../ui/ListRow.tsx';
import { Skeleton } from '../../ui/Skeleton.tsx';
import { catColor, iconFor } from '../../ui/icons.ts';
import { useCapture } from '../capture/CaptureSheet.tsx';
import type { SettingsRow } from '@aurelle/contracts';

const i = (n: number) => ({ '--i': n }) as CSSProperties;

export function TodayPage() {
  const settings = useSettingsState();
  const tz = settings?.timezone ?? 'Pacific/Auckland';
  const greeting = `Good ${partOfDay(tz)}${settings?.display_name ? `, ${settings.display_name}` : ''}.`;

  return (
    <>
      <PageHeader overline={formatCalendarDate(todayIn(tz), 'long')} title={greeting} />
      {settings === undefined ? (
        <Skeleton className="h-56 w-full rounded-card" />
      ) : settings?.onboarding_completed_at ? (
        <Baseline settings={settings} />
      ) : (
        <SetupInvitation />
      )}
    </>
  );
}

/* Before setup ------------------------------------------------------- */

function SetupInvitation() {
  const draft = useOnboardingDraft();
  const step = (draft?.value as Draft | undefined)?.step ?? 0;
  const resuming = !!draft && step > 0;
  return (
    <article className="rise relative overflow-hidden rounded-card border border-line bg-surface p-6 shadow-md sm:p-8" style={i(1)}>
      <Aureole />
      <p className="type-overline text-gold-ink">{resuming ? 'Pick up where you left off' : 'Your ledger begins here'}</p>
      <h2 className="mt-3 max-w-[22ch] type-display-m text-balance">
        {resuming ? `You’re on step ${step + 1} of ${STEPS.length}: ${STEPS[step]}.` : 'Tell AURELLE where you stand, and this page will answer the rest.'}
      </h2>
      <p className="mt-3 max-w-[44ch] type-body-sm text-muted">
        Your starting balance, pay, bills and budgets — about five minutes. Only the first two questions are needed; nothing
        is guessed.
      </p>
      <Link
        to="/setup"
        className="mt-6 inline-flex h-12 items-center rounded-control bg-gold px-6 font-medium text-on-gold shadow-sm transition-[filter] hover:brightness-[1.04] active:brightness-95"
      >
        {resuming ? 'Continue setup' : 'Begin setup'}
      </Link>
    </article>
  );
}

/* After setup -------------------------------------------------------- */

function Baseline({ settings }: { settings: SettingsRow }) {
  const L = useLedger();
  const capture = useCapture();
  const today = todayIn(settings.timezone);
  if (!L) return <Skeleton className="h-56 w-full rounded-card" />;

  // Balance = Σ actual transactions to date on spendable accounts (01_PRODUCT_REQUIREMENTS §3.1).
  const available = balance(L.txns, L.spendable, today);
  const lastCheck = live(L.checks).map((c) => c.date).sort().at(-1) ?? live(L.txns).filter((t) => t.kind === 'opening_balance').map((t) => t.date).sort()[0];
  const checkAge = lastCheck ? daysBetween(lastCheck, today) : 0;
  const checkDue = checkAge >= settings.balance_check_interval_days;

  const occ = occurrences(L.schedules, L.states, addDays(today, -60), addDays(today, 13), today);
  const attention = occ.filter((o) => o.status === 'overdue' || o.status === 'due');
  const upcoming = occ.filter((o) => o.status === 'upcoming');

  const dueLabel = (o: Occurrence) => {
    if (o.status === 'overdue') return `Overdue · ${formatCalendarDate(o.due_date)}`;
    const n = daysBetween(today, o.due_date);
    return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : formatCalendarDate(o.due_date);
  };

  const row = (o: Occurrence, actionable: boolean) => {
    const cat = L.categoryById.get(o.category_id ?? '');
    const Icon = iconFor(cat?.icon);
    const income = o.kind === 'income';
    return (
      <div key={o.key} className="flex min-h-16 items-center gap-3.5 border-b border-line py-3 last:border-b-0">
        <Glyph color={income ? 'var(--positive)' : catColor(cat?.color)}>
          <Icon className="size-[1.1rem]" strokeWidth={1.5} aria-hidden="true" />
        </Glyph>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[0.9375rem] font-medium">{o.name}</div>
          <div className={o.status === 'overdue' ? 'type-body-sm text-critical' : 'type-body-sm text-muted'}>{dueLabel(o)}</div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Amount
            cents={income ? o.amount_cents : -o.amount_cents}
            kind={income || o.estimate ? 'forecast' : 'actual'}
            tone={income ? 'positive' : 'ink'}
            signDisplay={income ? 'always' : 'auto'}
          />
          {actionable ? (
            <button
              type="button"
              onClick={() => capture(income ? { kind: 'income', occurrence: o } : { kind: 'expense', occurrence: o })}
              className="rounded-full bg-gold-soft px-3 py-1 type-caption text-gold-ink hover:brightness-95"
            >
              {income ? 'Mark received' : 'Mark paid'}
            </button>
          ) : (
            <span className="type-caption font-normal text-muted">{income ? 'Expected' : o.estimate ? 'Estimate · not paid' : 'Not paid yet'}</span>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <article className="rise relative mb-12 overflow-hidden rounded-card border border-line bg-surface p-6 shadow-md sm:p-8" style={i(1)}>
        <Aureole />
        <p className="type-overline text-muted">Available balance</p>
        <Amount cents={available} size="hero" className="mt-2" />
        <p className="mt-2 type-body-sm text-muted">
          Actual · across your spending accounts
          {settings.emergency_buffer_cents > 0 && (
            <>
              {' '}· <Amount cents={settings.emergency_buffer_cents} size="sm" tone="muted" /> kept as buffer
            </>
          )}
        </p>
        <p className="mt-5 border-t border-line pt-4 type-caption font-normal text-faint">“Safe to spend” and your budgets arrive next in the build.</p>
      </article>

      {checkDue && (
        <button
          type="button"
          onClick={() => capture({ kind: 'balance-check' })}
          className="rise mb-10 flex w-full items-center gap-3.5 rounded-card border border-line bg-surface p-4 text-left shadow-sm"
          style={i(2)}
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gold-soft text-gold-ink">
            <Scale className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <span className="flex-1">
            <span className="block text-[0.9375rem] font-medium">Balance check</span>
            <span className="block type-body-sm text-muted">Last done {checkAge} days ago — a 30-second check keeps everything accurate.</span>
          </span>
        </button>
      )}

      {attention.length > 0 && (
        <Section title="Needs attention" className="mb-10" style={i(2)}>
          {attention.map((o) => row(o, true))}
        </Section>
      )}

      <Section title="Coming up · next 14 days" style={i(3)}>
        {upcoming.length === 0 ? <p className="py-6 type-body-sm text-muted">Nothing scheduled in the next two weeks.</p> : upcoming.map((o) => row(o, daysBetween(today, o.due_date) <= 2))}
      </Section>
      <div className="mt-8 flex justify-center">
        <Button variant="quiet" size="sm" onClick={() => capture({ kind: 'expense' })}>
          Record an expense
        </Button>
      </div>
    </>
  );
}

/** Decorative halo echoing the monogram — the one gold flourish on this screen. */
function Aureole() {
  return (
    <svg
      className="pointer-events-none absolute -top-36 -right-36 size-72 text-gold opacity-45 sm:-top-28 sm:-right-24"
      viewBox="0 0 200 200"
      aria-hidden="true"
    >
      <circle cx="100" cy="100" r="80" fill="none" stroke="currentColor" strokeWidth=".75" />
      <circle cx="100" cy="100" r="64" fill="none" stroke="currentColor" strokeWidth=".4" strokeDasharray="1 3" />
    </svg>
  );
}
