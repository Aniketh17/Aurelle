import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { ChevronRight, Download, Scale } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../data/db.ts';
import { daysBetween, expiringSoon, formatCalendarDate, formatMoney, formatQty, live, lowStock, myShare, partOfDay, recentTransactions, todayIn, type Occurrence } from '@aurelle/core';
import { useShopping } from '../../data/shopping.ts';
import { expiryLabel } from '../pantry/expiry.ts';
import type { SettingsRow } from '@aurelle/contracts';
import { STEPS, type Draft } from '../onboarding/draft.ts';
import { useOnboardingDraft, useSettingsState } from '../../data/hooks.ts';
import { useLedger, type LedgerData } from '../../data/ledger.ts';
import { useDashboard, type Dashboard } from '../../data/dashboard.ts';
import { Amount } from '../../ui/Amount.tsx';
import { Button } from '../../ui/Button.tsx';
import { PageHeader } from '../../ui/PageHeader.tsx';
import { Ribbon } from '../../ui/Ribbon.tsx';
import { Section } from '../../ui/Section.tsx';
import { Glyph, ListRow } from '../../ui/ListRow.tsx';
import { Skeleton } from '../../ui/Skeleton.tsx';
import { WeeklyBars } from '../../ui/WeeklyBars.tsx';
import { catColor, iconFor } from '../../ui/icons.ts';
import { useCapture } from '../capture/CaptureSheet.tsx';
import { OpRejected, submit } from '../../data/ops.ts';
import { useToast } from '../../ui/Toast.tsx';
import { SafeToSpendSheet } from './SafeToSpendSheet.tsx';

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
        <Overview settings={settings} />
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
        {resuming ? `You’re on step ${step + 1} of ${STEPS.length}: ${STEPS[step]}.` : 'Tell Fintree where you stand, and this page will answer the rest.'}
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

function Overview({ settings }: { settings: SettingsRow }) {
  const L = useLedger();
  const d = useDashboard(L, settings);
  if (!L || !d) return <Skeleton className="h-72 w-full rounded-card" />;
  return <OverviewBody L={L} d={d} settings={settings} />;
}

function OverviewBody({ L, d, settings }: { L: LedgerData; d: Dashboard; settings: SettingsRow }) {
  const capture = useCapture();
  const toast = useToast();
  const S = useShopping();
  const [showSts, setShowSts] = useState(false);
  const today = d.today;
  const expiring = S ? expiringSoon(S.lots, today, 2).slice(0, 4) : [];
  const low = S ? lowStock(S.products, S.lots).slice(0, 4) : [];

  const lastCheck = live(L.checks).map((c) => c.date).sort().at(-1) ?? live(L.txns).filter((t) => t.kind === 'opening_balance').map((t) => t.date).sort()[0];
  const checkAge = lastCheck ? daysBetween(lastCheck, today) : 0;
  const checkDue = checkAge >= settings.balance_check_interval_days;
  // R10: a gentle monthly nudge to download a backup (only after the first month of use).
  const lastExport = useLiveQuery(async () => ((await db.meta.get('last_export_at'))?.value as string | undefined) ?? null, []);
  const since = (iso: string | null | undefined) => (iso ? daysBetween(iso.slice(0, 10), today) : Infinity);
  const backupDue = lastExport !== undefined && since(settings.onboarding_completed_at) >= 30 && since(lastExport) >= 30;

  const attention = d.occ.filter((o) => o.status === 'overdue' || o.status === 'due');
  const upcoming = d.occ.filter((o) => o.status === 'upcoming' && daysBetween(today, o.due_date) <= 13);
  const recent = recentTransactions(L.txns, 5);
  const over = d.sts.cents < 0;
  const budgeted = d.budgets.filter((b) => b.category_id);

  const dueLabel = (o: Occurrence) => {
    if (o.status === 'overdue') return `Overdue · ${formatCalendarDate(o.due_date)}`;
    const n = daysBetween(today, o.due_date);
    return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : formatCalendarDate(o.due_date);
  };

  const FIXED_BILL_CATS = new Set(['rent', 'phone', 'internet', 'electricity', 'insurance']);
  const canSkipOcc = (o: Occurrence) => o.kind === 'expense' && (o.estimate || !FIXED_BILL_CATS.has(o.category_id ?? ''));

  const skipOcc = async (o: Occurrence) => {
    try {
      await submit('occurrence.set', { schedule_id: o.schedule_id, due_date: o.due_date, action: 'skip' });
      toast({
        message: `${o.name} marked not needed for ${formatCalendarDate(o.due_date)}.`,
        action: { label: 'Undo', onAction: () => void submit('occurrence.set', { schedule_id: o.schedule_id, due_date: o.due_date, action: 'unskip' }) },
      });
    } catch (err) {
      toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t skip.', tone: 'critical' });
    }
  };

  const billRow = (o: Occurrence, actionable: boolean) => {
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
          <Amount cents={income ? o.amount_cents : -o.amount_cents} kind={income || o.estimate ? 'forecast' : 'actual'} tone={income ? 'positive' : 'ink'} signDisplay={income ? 'always' : 'auto'} />
          {actionable ? (
            <div className="flex items-center gap-1.5">
              {canSkipOcc(o) && (
                <button
                  type="button"
                  onClick={() => void skipOcc(o)}
                  className="rounded-full border border-line px-2.5 py-1 type-caption text-muted hover:bg-sunken"
                >
                  Not needed
                </button>
              )}
              <button
                type="button"
                onClick={() => capture(income ? { kind: 'income', occurrence: o } : { kind: 'expense', occurrence: o })}
                className="rounded-full bg-gold-soft px-3 py-1 type-caption text-gold-ink hover:brightness-95"
              >
                {income ? 'Mark received' : 'Mark paid'}
              </button>
            </div>
          ) : (
            <span className="type-caption font-normal text-muted">{income ? 'Expected' : o.estimate ? 'Estimate · not paid' : 'Not paid yet'}</span>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Hero: safe to spend — the one gold thread on this screen */}
      <article className="rise relative mb-10 overflow-hidden rounded-card border border-line bg-surface shadow-md" style={i(1)}>
        <Aureole />
        <button type="button" onClick={() => setShowSts(true)} className="block w-full p-6 text-left sm:p-8" aria-label="Safe to spend — show how it’s worked out">
          <p className="type-overline text-gold-ink">
            Safe to spend <span className="text-muted">· until {formatCalendarDate(d.sts.horizonEnd)}</span>
          </p>
          <Amount cents={d.sts.cents} size="hero" tone={over ? 'critical' : 'ink'} className="mt-2" />
          <p className="mt-2 flex flex-wrap items-center gap-x-1.5 type-body-sm text-muted">
            {over ? (
              <span className="text-critical">Over-committed — upcoming bills need more than you have.</span>
            ) : (
              <>
                <Amount cents={d.sts.perDay} kind="forecast" size="sm" tone="muted" /> a day for {d.sts.days} {d.sts.days === 1 ? 'day' : 'days'}
                {d.sts.nextIncome && <> · then {d.sts.nextIncome.name}</>}
              </>
            )}
          </p>
          <span className="mt-4 inline-flex items-center gap-1 type-caption text-gold-ink">
            How is this worked out? <ChevronRight className="size-3.5" strokeWidth={2} aria-hidden="true" />
          </span>
        </button>
        <div className="grid grid-cols-2 border-t border-line">
          <div className="border-r border-line px-6 py-4 sm:px-8">
            <p className="type-caption font-normal text-muted">Available balance</p>
            <Amount cents={d.available} className="mt-0.5 font-semibold" />
          </div>
          <Link to="/money?tab=people" className="px-6 py-4 hover:bg-sunken/40 sm:px-8">
            <p className="type-caption font-normal text-muted">{d.owedToMe ? 'Owed to you' : d.iOwe ? 'You owe' : 'Friends'}</p>
            {d.owedToMe || d.iOwe ? <Amount cents={d.owedToMe || d.iOwe} className="mt-0.5 font-semibold" tone={d.owedToMe ? 'positive' : 'ink'} /> : <p className="mt-0.5 font-semibold text-muted">All settled</p>}
          </Link>
        </div>
      </article>

      {checkDue && (
        <button type="button" onClick={() => capture({ kind: 'balance-check' })} className="rise mb-10 flex w-full items-center gap-3.5 rounded-card border border-line bg-surface p-4 text-left shadow-sm" style={i(2)}>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sunken text-ink">
            <Scale className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <span className="flex-1">
            <span className="block text-[0.9375rem] font-medium">Balance check</span>
            <span className="block type-body-sm text-muted">Last done {checkAge} days ago — 30 seconds keeps everything accurate.</span>
          </span>
        </button>
      )}

      {backupDue && (
        <Link to="/settings#data" className="rise mb-10 flex w-full items-center gap-3.5 rounded-card border border-line bg-surface p-4 text-left shadow-sm" style={i(2)}>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gold-soft text-gold-ink">
            <Download className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <span className="flex-1">
            <span className="block text-[0.9375rem] font-medium">Monthly backup</span>
            <span className="block type-body-sm text-muted">{lastExport ? 'It’s been a month since your last backup.' : 'You haven’t saved a backup yet.'} One tap, kept in your Files.</span>
          </span>
        </Link>
      )}

      {attention.length > 0 && (
        <Section title="Needs attention" className="mb-10" style={i(2)}>
          {attention.map((o) => billRow(o, true))}
        </Section>
      )}

      {(expiring.length > 0 || low.length > 0) && S && (
        <Section title="At home" action={<Link to="/pantry" className="type-caption text-gold-ink">Pantry</Link>} className="mb-10" style={i(3)}>
          {expiring.map((l) => {
            const e = expiryLabel(l.expires_on, today)!;
            return (
              <Link key={l.id} to="/pantry" className="flex min-h-14 items-center justify-between gap-3 border-b border-line py-3 last:border-b-0">
                <span className="truncate text-[0.9375rem]">{S.productById.get(l.product_id)?.name}</span>
                <span className={e.tone === 'critical' ? 'type-body-sm text-critical' : 'type-body-sm text-attention'}>{e.text}</span>
              </Link>
            );
          })}
          {low.map((x) => {
            const p = S.productById.get(x.product_id);
            return (
              <Link key={x.product_id} to="/pantry" className="flex min-h-14 items-center justify-between gap-3 border-b border-line py-3 last:border-b-0">
                <span className="truncate text-[0.9375rem]">{p?.name}</span>
                <span className="type-body-sm text-attention">Running low{p ? ` · ${formatQty(x.stock, p.unit)} left` : ''}</span>
              </Link>
            );
          })}
        </Section>
      )}

      <Section
        title={`This period · ${formatCalendarDate(d.period.start)} – ${formatCalendarDate(d.period.end)}`}
        action={<Link to="/money?tab=budgets" className="type-caption text-gold-ink">Budgets</Link>}
        className="mb-10"
        style={i(3)}
      >
        <div className="pt-4">
          <div className="mb-4 flex items-baseline justify-between">
            <span className="type-body-sm text-muted">{d.daysLeft} {d.daysLeft === 1 ? 'day' : 'days'} left</span>
            <span className="type-body-sm">
              <Amount cents={d.summary.spent} size="sm" /> <span className="text-muted">spent{d.budgetTotal ? ` of ${formatMoney(d.budgetTotal)}` : ''}</span>
            </span>
          </div>
          {budgeted.length > 0 ? (
            <Ribbon
              segments={budgeted.map((b) => {
                const c = L.categoryById.get(b.category_id!);
                return { label: c?.name ?? b.category_id!, spent: b.spent, budget: b.budget, color: catColor(c?.color) };
              })}
            />
          ) : (
            <p className="type-body-sm text-muted">No budgets yet — set them in Money → Budgets.</p>
          )}
          {budgeted.filter((b) => b.state !== 'ok').map((b) => (
            <p key={b.category_id} className={`mt-3 type-body-sm ${b.state === 'over' ? 'text-critical' : 'text-attention'}`}>
              {L.categoryById.get(b.category_id!)?.name}: {b.state === 'over' ? `${formatMoney(-b.remaining)} over budget` : `${Math.round(b.used * 100)}% used, ${formatMoney(b.remaining)} left`}
            </p>
          ))}
        </div>
      </Section>

      <Section title="Coming up · next 14 days" className="mb-10" style={i(4)}>
        {upcoming.length === 0 ? <p className="py-6 type-body-sm text-muted">Nothing scheduled in the next two weeks.</p> : upcoming.map((o) => billRow(o, daysBetween(today, o.due_date) <= 2))}
      </Section>

      <Section title="Recent" action={<Link to="/money" className="type-caption text-gold-ink">All activity</Link>} className="mb-10" style={i(5)}>
        {recent.length === 0 ? (
          <p className="py-6 type-body-sm text-muted">Nothing recorded yet.</p>
        ) : (
          recent.map((t) => {
            const line = live(L.lines).find((l) => l.transaction_id === t.id && l.category_id);
            const cat = line ? L.categoryById.get(line.category_id!) : undefined;
            const Icon = iconFor(cat?.icon);
            const share = t.kind === 'expense' ? myShare(t, L.lines) : null;
            return (
              <ListRow
                key={t.id}
                leading={
                  <Glyph color={catColor(cat?.color)}>
                    <Icon className="size-[1.1rem]" strokeWidth={1.5} aria-hidden="true" />
                  </Glyph>
                }
                title={(t.merchant_id && L.merchants.find((m) => m.id === t.merchant_id)?.name) || t.description || cat?.name || 'Entry'}
                subtitle={formatCalendarDate(t.date)}
                trailing={<Amount cents={t.amount_cents} signDisplay="always" tone={t.amount_cents > 0 ? 'positive' : 'ink'} />}
                trailingSub={share !== null && share !== -t.amount_cents ? `your share ${formatMoney(share)}` : undefined}
              />
            );
          })
        )}
      </Section>

      <Section title="Weekly spending" style={i(6)}>
        <div className="pt-5">
          <WeeklyBars weeks={d.weekly} />
        </div>
      </Section>

      <div className="mt-10 flex justify-center">
        <Button variant="quiet" size="sm" onClick={() => capture({ kind: 'expense' })}>
          Record an expense
        </Button>
      </div>

      <SafeToSpendSheet open={showSts} onClose={() => setShowSts(false)} sts={d.sts} L={L} />
    </>
  );
}

/** Decorative halo echoing the monogram. */
function Aureole() {
  return (
    <svg className="pointer-events-none absolute -top-36 -right-36 size-72 text-gold opacity-45 sm:-top-28 sm:-right-24" viewBox="0 0 200 200" aria-hidden="true">
      <circle cx="100" cy="100" r="80" fill="none" stroke="currentColor" strokeWidth=".75" />
      <circle cx="100" cy="100" r="64" fill="none" stroke="currentColor" strokeWidth=".4" strokeDasharray="1 3" />
    </svg>
  );
}
