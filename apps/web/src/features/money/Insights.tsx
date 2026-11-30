import { useMemo, useState, type ReactNode } from 'react';
import {
  addDays,
  affordability,
  categoryWeekly,
  comparePeriods,
  formatCalendarDate,
  formatMoney,
  monthOf,
  monthlyTrend,
  parseMoney,
  periodContaining,
  projectBalance,
  reimbursementSummary,
  wasteCost,
  weeklySurvival,
  type ProjectionPoint,
  type Traced,
} from '@aurelle/core';
import type { SettingsRow } from '@aurelle/contracts';
import type { Dashboard } from '../../data/dashboard.ts';
import type { LedgerData } from '../../data/ledger.ts';
import { useShopping } from '../../data/shopping.ts';
import { cn } from '../../lib/cn.ts';
import { Amount } from '../../ui/Amount.tsx';
import { AmountField, Explain } from '../../ui/Inputs.tsx';
import { Section } from '../../ui/Section.tsx';
import { catColor } from '../../ui/icons.ts';

/** Every insight shows where it came from (Phase 9 gate). */
function HowCalculated({ t }: { t: Traced<unknown> }) {
  return (
    <div className="mt-4">
      <Explain summary="How is this calculated?">
        <p className="font-medium text-ink">From your records</p>
        <ul className="mt-1 list-disc pl-5">{t.sources.map((s) => <li key={s}>{s}</li>)}</ul>
        <p className="mt-2 font-medium text-ink">Assumptions</p>
        <ul className="mt-1 list-disc pl-5">{t.assumptions.map((s) => <li key={s}>{s}</li>)}</ul>
      </Explain>
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Section title={title}>
      <div className="pt-4">{children}</div>
    </Section>
  );
}

export function Insights({ L, d, settings }: { L: LedgerData; d: Dashboard; settings: SettingsRow }) {
  const S = useShopping();
  const today = d.today;
  const prevPeriod = periodContaining(addDays(d.period.start, -1), settings.budget_period, settings.period_anchor_date);
  const compare = useMemo(() => comparePeriods(L, d.period, prevPeriod), [L, d.period, prevPeriod]);
  const trend = useMemo(() => monthlyTrend(L, today, 6), [L, today]);
  const groceries = useMemo(() => categoryWeekly(L, 'groceries', today, 8), [L, today]);
  const month = monthOf(today);
  const projection = useMemo(
    () => projectBalance(L, { spendable: L.spendable, today, until: month.end > d.sts.horizonEnd ? month.end : d.sts.horizonEnd, occurrences: d.occ, planned: L.planned }),
    [L, today, month.end, d],
  );
  const owed = useMemo(() => reimbursementSummary(L.ious, L.settlements, today), [L, today]);
  const survival = weeklySurvival(d.sts);
  const waste = S ? wasteCost(S.lots, S.movements, month.start, month.end) : 0;
  const [amount, setAmount] = useState('');
  const cents = parseMoney(amount);
  const afford = cents && cents > 0 ? affordability(cents, d.sts) : null;

  return (
    <div className="flex flex-col gap-12">
      <Card title="Can I afford it?">
        <AmountField label="Something you’re thinking of buying" value={amount} onChange={setAmount} placeholder="e.g. 180" />
        {afford && (
          <div className={cn('rise mt-4 rounded-card border p-5', afford.value.verdict === 'comfortable' ? 'border-positive/40 bg-positive-soft' : afford.value.verdict === 'tight' ? 'border-attention/40 bg-attention-soft' : 'border-critical/40 bg-critical-soft')}>
            <p className="type-display-m">{afford.value.verdict === 'comfortable' ? 'Comfortable' : afford.value.verdict === 'tight' ? 'Tight' : 'Not right now'}</p>
            <p className="mt-2 type-body-sm text-ink">
              {afford.value.verdict === 'not-now'
                ? `It’s ${formatMoney(-afford.value.leftAfter)} more than is safe to spend before ${formatCalendarDate(d.sts.horizonEnd)}. Waiting until after ${d.sts.nextIncome ? d.sts.nextIncome.name : 'your next pay'} would be safer.`
                : `You’d have ${formatMoney(afford.value.leftAfter)} left to spend until ${formatCalendarDate(d.sts.horizonEnd)} — about ${formatMoney(afford.value.perDayAfter)} a day.`}
            </p>
            <HowCalculated t={afford} />
          </div>
        )}
        <p className="mt-4 type-body-sm text-muted">
          Weekly allowance until payday: <Amount cents={survival.value} kind="forecast" size="sm" tone="ink" /> a week
        </p>
      </Card>

      <Card title={`End of ${formatCalendarDate(month.start).split(' ').at(-1)} — projected`}>
        <ProjectionChart points={projection.value.points} />
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div>
            <p className="type-caption font-normal text-muted">Projected on {formatCalendarDate(projection.value.points.at(-1)!.date)}</p>
            <Amount cents={projection.value.end} kind="forecast" size="lg" className="!text-[1.75rem]" tone={projection.value.end < 0 ? 'critical' : 'ink'} />
          </div>
          <div>
            <p className="type-caption font-normal text-muted">Lowest point · {formatCalendarDate(projection.value.lowest.date)}</p>
            <Amount cents={projection.value.lowest.balance} kind="forecast" size="lg" className="!text-[1.75rem]" tone={projection.value.lowest.balance < settings.emergency_buffer_cents ? 'attention' : 'ink'} />
          </div>
        </div>
        <HowCalculated t={projection} />
      </Card>

      <Card title="This period vs last">
        <p className="flex items-baseline gap-2">
          <Amount cents={compare.value.current} size="lg" className="!text-[1.75rem]" />
          <span className={cn('type-body-sm', compare.value.current > compare.value.previous ? 'text-attention' : 'text-positive')}>
            {compare.value.previous ? `${compare.value.current > compare.value.previous ? '▲' : '▼'} ${formatMoney(Math.abs(compare.value.current - compare.value.previous))} vs ${formatMoney(compare.value.previous)}` : 'first period'}
          </span>
        </p>
        <div className="mt-4">
          {compare.value.byCategory.slice(0, 6).map((c) => {
            const cat = L.categoryById.get(c.category_id);
            const max = Math.max(1, ...compare.value.byCategory.map((x) => Math.max(x.current, x.previous)));
            return (
              <div key={c.category_id} className="border-b border-line py-2.5 last:border-b-0">
                <div className="flex items-baseline justify-between type-body-sm">
                  <span>{cat?.name ?? c.category_id}</span>
                  <span className="tabular">
                    {formatMoney(c.current)} <span className={c.delta > 0 ? 'text-attention' : c.delta < 0 ? 'text-positive' : 'text-faint'}>({c.delta >= 0 ? '+' : '−'}{formatMoney(Math.abs(c.delta))})</span>
                  </span>
                </div>
                <div className="mt-1.5 flex flex-col gap-0.5" aria-hidden="true">
                  <div className="h-1.5 rounded-full" style={{ width: `${(c.current / max) * 100}%`, backgroundColor: catColor(cat?.color) }} />
                  <div className="h-1 rounded-full bg-line-strong" style={{ width: `${(c.previous / max) * 100}%` }} />
                </div>
              </div>
            );
          })}
        </div>
        <HowCalculated t={compare} />
      </Card>

      <Card title="Month by month">
        <MonthBars months={trend.value} />
        <HowCalculated t={trend} />
      </Card>

      <Card title="Groceries">
        <div className="flex items-end gap-1.5" style={{ height: 96 }} role="img" aria-label={groceries.value.weeks.map((w) => `Week of ${formatCalendarDate(w.start)}: ${formatMoney(w.cents)}`).join('; ')}>
          {groceries.value.weeks.map((w, k) => {
            const max = Math.max(1, ...groceries.value.weeks.map((x) => x.cents));
            return <div key={w.start} className="flex-1 rounded-t-[4px]" style={{ height: `${Math.max(3, (w.cents / max) * 100)}%`, backgroundColor: k === groceries.value.weeks.length - 1 ? 'var(--cat-olive)' : 'color-mix(in oklab, var(--cat-olive) 40%, transparent)' }} />;
          })}
        </div>
        <p className="mt-3 type-body-sm text-muted">
          About <Amount cents={groceries.value.average} size="sm" tone="ink" /> a week on groceries
          {waste > 0 && (
            <>
              {' '}· <Amount cents={waste} size="sm" tone="attention" /> thrown out this month
            </>
          )}
        </p>
        <HowCalculated t={groceries} />
      </Card>

      <Card title="Owed between friends">
        <p className="type-body">
          {owed.value.owedToMe ? (
            <>
              <Amount cents={owed.value.owedToMe} tone="positive" /> owed to you
              {owed.value.oldestOwedDays !== null && <span className="text-muted"> · oldest {owed.value.oldestOwedDays} days</span>}
            </>
          ) : (
            'Nobody owes you anything.'
          )}
          {owed.value.iOwe > 0 && (
            <>
              <br />
              <Amount cents={owed.value.iOwe} /> you owe
            </>
          )}
        </p>
        <HowCalculated t={owed} />
      </Card>
    </div>
  );
}

/** Actual (solid dot) then forecast (dashed line); the lowest point is marked. Values labelled for screen readers. */
function ProjectionChart({ points }: { points: ProjectionPoint[] }) {
  const W = 320;
  const H = 120;
  const vals = points.map((p) => p.balance);
  const min = Math.min(0, ...vals);
  const max = Math.max(...vals, 1);
  const x = (k: number) => (k / Math.max(1, points.length - 1)) * (W - 8) + 4;
  const y = (v: number) => H - 6 - ((v - min) / (max - min || 1)) * (H - 16);
  const path = points.map((p, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)},${y(p.balance).toFixed(1)}`).join(' ');
  const low = points.reduce((a, b, k) => (b.balance < a.v ? { v: b.balance, k } : a), { v: Infinity, k: 0 });
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Balance forecast from ${formatMoney(points[0]!.balance)} today to ${formatMoney(points.at(-1)!.balance)} on ${points.at(-1)!.date}`}>
        {min < 0 && <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="var(--critical)" strokeWidth="0.75" strokeDasharray="2 3" />}
        <path d={path} fill="none" stroke="var(--ink)" strokeWidth="1.5" strokeDasharray="4 3" strokeLinejoin="round" />
        <circle cx={x(0)} cy={y(points[0]!.balance)} r="4" fill="var(--ink)" />
        <circle cx={x(low.k)} cy={y(low.v)} r="3.5" fill="var(--surface)" stroke="var(--attention)" strokeWidth="1.5" />
      </svg>
      <figcaption className="mt-1 flex justify-between type-caption font-normal text-faint">
        <span>● Today (actual)</span>
        <span>– – forecast</span>
        <span>○ lowest</span>
      </figcaption>
    </figure>
  );
}

function MonthBars({ months }: { months: { month: { start: string }; spent: number; income: number }[] }) {
  const max = Math.max(1, ...months.flatMap((m) => [m.spent, m.income]));
  return (
    <figure>
      <div className="flex items-end gap-3" style={{ height: 110 }} role="img" aria-label={months.map((m) => `${m.month.start.slice(0, 7)}: spent ${formatMoney(m.spent)}, income ${formatMoney(m.income)}`).join('; ')}>
        {months.map((m) => (
          <div key={m.month.start} className="flex h-full flex-1 items-end justify-center gap-1">
            <div className="w-1/2 rounded-t-[3px] bg-gold/80" style={{ height: `${Math.max(2, (m.spent / max) * 100)}%` }} />
            <div className="w-1/2 rounded-t-[3px] bg-positive/60" style={{ height: `${Math.max(2, (m.income / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      <figcaption className="mt-2 flex justify-between type-caption font-normal text-faint">
        {months.map((m) => (
          <span key={m.month.start} className="flex-1 text-center">{new Date(`${m.month.start}T00:00:00Z`).toLocaleString('en-NZ', { month: 'short', timeZone: 'UTC' })}</span>
        ))}
      </figcaption>
      <p className="mt-2 type-caption font-normal text-muted">
        <span className="mr-1 inline-block size-2 rounded-full bg-gold/80" /> spent <span className="mr-1 ml-3 inline-block size-2 rounded-full bg-positive/60" /> income
      </p>
    </figure>
  );
}
