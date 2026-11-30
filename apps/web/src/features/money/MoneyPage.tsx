import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowLeftRight, CalendarClock, HandCoins, Landmark, Plus, Scale, Search, Wallet } from 'lucide-react';
import {
  addDays,
  formatCalendarDate,
  formatMoney,
  iouOutstanding,
  live,
  myShare,
  occurrences,
  peopleBalances,
  todayIn,
  type Occurrence,
} from '@aurelle/core';
import type { RowOf } from '@aurelle/contracts';
import { useLedger, type LedgerData } from '../../data/ledger.ts';
import { useSettings } from '../../data/hooks.ts';
import { OpRejected, submit } from '../../data/ops.ts';
import { Amount } from '../../ui/Amount.tsx';
import { Button } from '../../ui/Button.tsx';
import { EmptyState } from '../../ui/EmptyState.tsx';
import { Glyph, ListRow } from '../../ui/ListRow.tsx';
import { PageHeader } from '../../ui/PageHeader.tsx';
import { Section } from '../../ui/Section.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { Skeleton } from '../../ui/Skeleton.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { catColor, iconFor } from '../../ui/icons.ts';
import { useCapture } from '../capture/CaptureSheet.tsx';
import { initials } from './fields.tsx';
import { Budgets } from './Budgets.tsx';
import { Insights } from './Insights.tsx';
import { useDashboard } from '../../data/dashboard.ts';
import type { SettingsRow } from '@aurelle/contracts';

function InsightsTab({ L, settings }: { L: LedgerData; settings: SettingsRow }) {
  const d = useDashboard(L, settings);
  return d ? <Insights L={L} d={d} settings={settings} /> : null;
}

function BudgetsTab({ L, settings }: { L: LedgerData; settings: SettingsRow }) {
  const d = useDashboard(L, settings);
  return d ? <Budgets L={L} d={d} settings={settings} /> : null;
}

type Tab = 'activity' | 'budgets' | 'bills' | 'people' | 'insights';

export function MoneyPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'activity';
  const L = useLedger();
  const settings = useSettings();

  return (
    <>
      <PageHeader overline="Money" title="Every dollar, accounted for.">
        <Link to="/money/documents" className="type-body-sm text-gold-ink underline-offset-2 hover:underline">Receipts & bills</Link>
      </PageHeader>
      <Segmented
        label="Money view"
        value={tab}
        onChange={(t) => setParams(t === 'activity' ? {} : { tab: t }, { replace: true })}
        options={[
          { value: 'activity', label: 'Activity' },
          { value: 'budgets', label: 'Budgets' },
          { value: 'bills', label: 'Bills' },
          { value: 'people', label: 'People' },
          { value: 'insights', label: 'Insights' },
        ]}
        className="mb-8"
      />
      {!L ? (
        <Skeleton className="h-64 w-full rounded-card" />
      ) : !settings.onboarding_completed_at ? (
        <EmptyState icon={<Wallet className="size-6" strokeWidth={1.5} />} title="Finish setup first" className="rise">
          Your opening balance is the starting line for everything here. Start setup from Today.
        </EmptyState>
      ) : tab === 'activity' ? (
        <Activity L={L} />
      ) : tab === 'budgets' ? (
        <BudgetsTab L={L} settings={settings} />
      ) : tab === 'insights' ? (
        <InsightsTab L={L} settings={settings} />
      ) : tab === 'bills' ? (
        <Bills L={L} today={todayIn(settings.timezone)} />
      ) : (
        <People L={L} />
      )}
    </>
  );
}

/* Activity ----------------------------------------------------------- */

const KIND_LABEL: Record<RowOf<'transactions'>['kind'], string> = {
  opening_balance: 'Opening balance',
  income: 'Income',
  expense: 'Expense',
  refund: 'Refund',
  reimbursement_received: 'Repayment received',
  settlement_paid: 'Repayment made',
  transfer: 'Transfer',
  adjustment: 'Balance adjustment',
};

function txnTitle(L: LedgerData, t: RowOf<'transactions'>) {
  return (t.merchant_id && L.merchants.find((m) => m.id === t.merchant_id)?.name) || t.description || KIND_LABEL[t.kind];
}

function txnGlyph(L: LedgerData, t: RowOf<'transactions'>) {
  const line = live(L.lines).find((l) => l.transaction_id === t.id && l.category_id);
  const cat = line ? L.categoryById.get(line.category_id!) : undefined;
  if (cat) {
    const Icon = iconFor(cat.icon);
    return (
      <Glyph color={catColor(cat.color)}>
        <Icon className="size-[1.1rem]" strokeWidth={1.5} aria-hidden="true" />
      </Glyph>
    );
  }
  const Icon = t.kind === 'transfer' ? ArrowLeftRight : t.kind === 'adjustment' ? Scale : t.kind === 'opening_balance' ? Wallet : HandCoins;
  return (
    <Glyph>
      <Icon className="size-[1.1rem]" strokeWidth={1.5} aria-hidden="true" />
    </Glyph>
  );
}

function Activity({ L }: { L: LedgerData }) {
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = live(L.txns)
      .filter((t) => !needle || txnTitle(L, t).toLowerCase().includes(needle) || (t.description ?? '').toLowerCase().includes(needle))
      .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
    const byDay = new Map<string, RowOf<'transactions'>[]>();
    for (const t of list) byDay.set(t.date, [...(byDay.get(t.date) ?? []), t]);
    return [...byDay.entries()];
  }, [L, q]);

  return (
    <>
      <label className="mb-6 flex h-12 items-center gap-2.5 rounded-control border border-line bg-surface px-4 shadow-sm focus-within:border-gold">
        <Search className="size-4.5 text-faint" strokeWidth={1.5} aria-hidden="true" />
        <span className="sr-only">Search activity</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search activity" className="h-full flex-1 bg-transparent outline-none focus-visible:shadow-none focus-visible:outline-none" />
      </label>
      {groups.length === 0 && <p className="py-10 text-center type-body-sm text-muted">{q ? 'Nothing matches.' : 'No activity yet — tap ＋ to record your first expense.'}</p>}
      <div className="flex flex-col gap-8">
        {groups.map(([day, txns]) => {
          const dayShare = txns.filter((t) => t.kind === 'expense').reduce((s, t) => s + myShare(t, L.lines), 0);
          return (
            <Section
              key={day}
              title={formatCalendarDate(day)}
              action={dayShare > 0 ? <span className="type-caption font-normal text-muted">spent <Amount cents={dayShare} size="sm" tone="muted" /></span> : undefined}
            >
              {txns.map((t) => {
                const share = t.kind === 'expense' ? myShare(t, L.lines) : null;
                const split = share !== null && share !== -t.amount_cents;
                const category = live(L.lines).find((l) => l.transaction_id === t.id && l.category_id);
                return (
                  <ListRow
                    key={t.id}
                    onClick={() => setSelected(t.id)}
                    leading={txnGlyph(L, t)}
                    title={txnTitle(L, t)}
                    subtitle={[category ? L.categoryById.get(category.category_id!)?.name : KIND_LABEL[t.kind], L.accountById.get(t.account_id)?.name].filter(Boolean).join(' · ')}
                    trailing={<Amount cents={t.amount_cents} signDisplay="always" tone={t.amount_cents > 0 ? 'positive' : 'ink'} />}
                    trailingSub={split ? `your share ${formatMoney(share!)}` : t.kind === 'transfer' || t.kind === 'adjustment' ? 'not spending' : undefined}
                  />
                );
              })}
            </Section>
          );
        })}
      </div>
      <TxnDetail L={L} id={selected} onClose={() => setSelected(null)} />
    </>
  );
}

function TxnDetail({ L, id, onClose }: { L: LedgerData; id: string | null; onClose: () => void }) {
  const toast = useToast();
  const capture = useCapture();
  const t = id ? L.txns.find((x) => x.id === id) : undefined;
  if (!t) return <Sheet open={false} onClose={onClose} title="" children={null} />;
  const lines = live(L.lines).filter((l) => l.transaction_id === t.id);
  const state = live(L.states).find((s) => s.transaction_id === t.id);
  const bill = state ? L.schedules.find((s) => s.id === state.schedule_id) : undefined;

  async function remove() {
    try {
      await submit('txn.delete', { id: t!.id });
      toast({ message: 'Deleted.', action: { label: 'Undo', onAction: () => void submit('txn.restore', { id: t!.id }) } });
      onClose();
    } catch (err) {
      toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t delete.', tone: 'critical' });
    }
  }

  return (
    <Sheet open={!!id} onClose={onClose} title={txnTitle(L, t)} description={`${KIND_LABEL[t.kind]} · ${formatCalendarDate(t.date, 'long')}`}>
      <div className="flex flex-col gap-5 pt-3 pb-2">
        <div>
          <Amount cents={t.amount_cents} size="lg" signDisplay="always" />
          <p className="mt-1 type-body-sm text-muted">{t.amount_cents < 0 ? 'Left' : 'Came into'} {L.accountById.get(t.account_id)?.name}</p>
        </div>
        {lines.length > 0 && (
          <div>
            {lines.map((l) => {
              const person = l.person_id ? L.personById.get(l.person_id) : undefined;
              const iou = person ? L.ious.find((i) => i.origin_line_id === l.id && !i.deleted_at) : undefined;
              const left = iou ? iouOutstanding(iou, L.settlements) : 0;
              return (
                <ListRow
                  key={l.id}
                  leading={person ? <Glyph color="var(--cat-slate)">{initials(person.name)}</Glyph> : txnGlyph(L, t)}
                  title={person ? person.name : 'Your share'}
                  subtitle={person ? (left > 0 ? `owes you ${formatMoney(left)}` : 'settled') : L.categoryById.get(l.category_id!)?.name}
                  trailing={<Amount cents={l.amount_cents} />}
                />
              );
            })}
          </div>
        )}
        {bill && <p className="rounded-control bg-positive-soft px-4 py-3 type-body-sm text-positive">Paid {bill.name} due {formatCalendarDate(state!.due_date)}.</p>}
        {t.description && t.merchant_id && <p className="type-body-sm text-muted">{t.description}</p>}
        <div className="flex gap-3">
          {(t.kind === 'expense') && (
            <Button
              full
              onClick={() => {
                onClose();
                capture({ kind: 'expense', editId: t.id });
              }}
            >
              Edit
            </Button>
          )}
          {t.kind !== 'opening_balance' && (
            <Button variant="destructive" full onClick={remove}>
              Delete
            </Button>
          )}
        </div>
        {t.kind === 'opening_balance' && <p className="type-caption font-normal text-muted">To correct your opening balance, use a Balance check — it records the difference transparently.</p>}
      </div>
    </Sheet>
  );
}

/* Bills -------------------------------------------------------------- */

const FREQ: Record<string, string> = { weekly: 'weekly', fortnightly: 'fortnightly', monthly: 'monthly', yearly: 'yearly' };

function Bills({ L, today }: { L: LedgerData; today: string }) {
  const capture = useCapture();
  const toast = useToast();
  const occ = occurrences(L.schedules, L.states, addDays(today, -60), addDays(today, 31), today);
  const attention = occ.filter((o) => o.status === 'overdue' || o.status === 'due');
  const upcoming = occ.filter((o) => o.status === 'upcoming');
  const active = live(L.schedules).filter((s) => s.active);
  const stopped = live(L.schedules).filter((s) => !s.active);

  const pay = (o: Occurrence) => capture(o.kind === 'income' ? { kind: 'income', occurrence: o } : { kind: 'expense', occurrence: o });
  const skip = async (o: Occurrence) => {
    await submit('occurrence.set', { schedule_id: o.schedule_id, due_date: o.due_date, action: 'skip' });
    toast({ message: `${o.name} skipped for ${formatCalendarDate(o.due_date)}.`, action: { label: 'Undo', onAction: () => void submit('occurrence.set', { schedule_id: o.schedule_id, due_date: o.due_date, action: 'unskip' }) } });
  };

  const row = (o: Occurrence, actions: boolean) => {
    const cat = L.categoryById.get(o.category_id ?? '');
    const Icon = iconFor(cat?.icon);
    const income = o.kind === 'income';
    return (
      <div key={o.key} className="border-b border-line py-3 last:border-b-0">
        <div className="flex items-center gap-3.5">
          <Glyph color={income ? 'var(--positive)' : catColor(cat?.color)}>
            <Icon className="size-[1.1rem]" strokeWidth={1.5} aria-hidden="true" />
          </Glyph>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[0.9375rem] font-medium">{o.name}</div>
            <div className={o.status === 'overdue' ? 'type-body-sm text-critical' : o.status === 'due' ? 'type-body-sm text-attention' : 'type-body-sm text-muted'}>
              {o.status === 'overdue' ? 'Overdue · ' : o.status === 'due' ? 'Due today · ' : ''}
              {formatCalendarDate(o.due_date)}
            </div>
          </div>
          <Amount cents={income ? o.amount_cents : -o.amount_cents} kind={income || o.estimate ? 'forecast' : 'actual'} tone={income ? 'positive' : 'ink'} signDisplay={income ? 'always' : 'auto'} />
        </div>
        {actions && (
          <div className="mt-3 flex gap-2 pl-[3.375rem]">
            <Button size="sm" variant="primary" onClick={() => pay(o)}>
              {income ? 'Mark received' : 'Mark paid'}
            </Button>
            <Button size="sm" variant="quiet" onClick={() => void skip(o)}>
              Skip
            </Button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-10">
      {attention.length > 0 && <Section title="Needs attention">{attention.map((o) => row(o, true))}</Section>}
      <Section title="Next 30 days">{upcoming.length ? upcoming.map((o) => row(o, true)) : <p className="py-6 type-body-sm text-muted">Nothing scheduled.</p>}</Section>
      <Section
        title="All bills & income"
        action={
          <div className="flex gap-1">
            <Button size="sm" variant="quiet" icon={<Landmark className="size-4" strokeWidth={1.75} />} onClick={() => capture({ kind: 'bill', billKind: 'income' })}>
              Income
            </Button>
            <Button size="sm" variant="quiet" icon={<Plus className="size-4" strokeWidth={2} />} onClick={() => capture({ kind: 'bill', billKind: 'expense' })}>
              Bill
            </Button>
          </div>
        }
      >
        {active.length === 0 ? (
          <EmptyState icon={<CalendarClock className="size-6" strokeWidth={1.5} />} title="No bills yet" className="py-8">
            Add rent, power or subscriptions so Fintree can set money aside before they’re due.
          </EmptyState>
        ) : (
          active.map((s) => {
            const cat = L.categoryById.get(s.category_id ?? '');
            const Icon = iconFor(cat?.icon);
            const next = occ.find((o) => o.schedule_id === s.id && o.status !== 'paid' && o.status !== 'skipped' && o.due_date >= today);
            return (
              <ListRow
                key={s.id}
                onClick={() => capture({ kind: 'bill', scheduleId: s.id })}
                leading={
                  <Glyph color={s.kind === 'income' ? 'var(--positive)' : catColor(cat?.color)}>
                    <Icon className="size-[1.1rem]" strokeWidth={1.5} aria-hidden="true" />
                  </Glyph>
                }
                title={s.name}
                subtitle={`${FREQ[s.frequency]}${next ? ` · next ${formatCalendarDate(next.due_date)}` : ''}`}
                trailing={<Amount cents={s.amount_cents} kind={s.amount_is_estimate || s.kind === 'income' ? 'forecast' : 'actual'} tone={s.kind === 'income' ? 'positive' : 'ink'} />}
              />
            );
          })
        )}
        {stopped.length > 0 && <p className="pt-4 type-caption font-normal text-faint">{stopped.length} stopped · tap a bill to edit or stop it</p>}
      </Section>
    </div>
  );
}

/* People ------------------------------------------------------------- */

function People({ L }: { L: LedgerData }) {
  const capture = useCapture();
  const [selected, setSelected] = useState<string | null>(null);
  const balances = peopleBalances(L.ious, L.settlements);
  const people = live(L.people)
    .filter((p) => !p.archived_at)
    .sort((a, b) => Math.abs(balances.get(b.id)?.net ?? 0) - Math.abs(balances.get(a.id)?.net ?? 0) || a.name.localeCompare(b.name));
  const owedToMe = [...balances.values()].reduce((s, b) => s + b.owedToMe, 0);
  const iOwe = [...balances.values()].reduce((s, b) => s + b.iOwe, 0);

  return (
    <>
      <div className="mb-8 grid grid-cols-2 gap-3">
        <div className="rounded-card border border-line bg-surface p-4 shadow-sm">
          <p className="type-overline text-muted">Owed to you</p>
          <Amount cents={owedToMe} size="lg" tone={owedToMe ? 'positive' : 'muted'} className="mt-1 !text-[1.875rem]" />
        </div>
        <div className="rounded-card border border-line bg-surface p-4 shadow-sm">
          <p className="type-overline text-muted">You owe</p>
          <Amount cents={iOwe} size="lg" tone={iOwe ? 'ink' : 'muted'} className="mt-1 !text-[1.875rem]" />
        </div>
      </div>
      <Section title="People" action={<Button size="sm" variant="quiet" icon={<HandCoins className="size-4" strokeWidth={1.75} />} onClick={() => capture({ kind: 'someone-paid' })}>Someone paid for me</Button>}>
        {people.length === 0 ? (
          <p className="py-8 type-body-sm text-muted">Split an expense, or record that someone paid for you, and they’ll appear here.</p>
        ) : (
          people.map((p) => {
            const b = balances.get(p.id);
            const net = b?.net ?? 0;
            return (
              <ListRow
                key={p.id}
                onClick={() => setSelected(p.id)}
                leading={<Glyph color="var(--cat-slate)">{initials(p.name)}</Glyph>}
                title={p.name}
                subtitle={net > 0 ? `owes you` : net < 0 ? 'you owe' : 'all settled'}
                trailing={net !== 0 ? <Amount cents={Math.abs(net)} tone={net > 0 ? 'positive' : 'ink'} /> : undefined}
              />
            );
          })
        )}
      </Section>
      <PersonSheet L={L} id={selected} onClose={() => setSelected(null)} />
    </>
  );
}

function PersonSheet({ L, id, onClose }: { L: LedgerData; id: string | null; onClose: () => void }) {
  const capture = useCapture();
  const toast = useToast();
  const settings = useSettings();
  const person = id ? L.personById.get(id) : undefined;
  if (!person) return <Sheet open={false} onClose={onClose} title="" children={null} />;
  const b = peopleBalances(L.ious, L.settlements).get(person.id);
  const ious = live(L.ious)
    .filter((i) => i.person_id === person.id)
    .sort((a, c) => c.date.localeCompare(a.date));

  return (
    <Sheet open={!!id} onClose={onClose} title={person.name} description={b?.net ? (b.net > 0 ? `Owes you ${formatMoney(b.net)}` : `You owe ${formatMoney(-b.net)}`) : 'All settled'}>
      <div className="flex flex-col gap-5 pt-3 pb-2">
        {(b?.owedToMe || b?.iOwe) ? (
          <Button
            variant="primary"
            size="lg"
            full
            onClick={() => {
              onClose();
              capture({ kind: 'settle', personId: person.id });
            }}
          >
            Settle up
          </Button>
        ) : null}
        <div>
          {ious.map((i) => {
            const left = iouOutstanding(i, L.settlements);
            return (
              <div key={i.id} className="border-b border-line py-3 last:border-b-0">
                <div className="flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-[0.9375rem]">{i.description ?? (i.direction === 'owed_to_me' ? 'Their share' : 'They paid for you')}</div>
                    <div className="type-body-sm text-muted">
                      {formatCalendarDate(i.date)} · {i.direction === 'owed_to_me' ? 'they owe you' : 'you owe them'}
                      {i.written_off_on ? ' · written off' : left === 0 ? ' · settled' : left < i.amount_cents ? ` · ${formatMoney(left)} left` : ''}
                    </div>
                  </div>
                  <Amount cents={i.amount_cents} tone={left === 0 ? 'muted' : 'ink'} />
                </div>
                {i.direction === 'owed_to_me' && left > 0 && (
                  <button
                    type="button"
                    className="mt-2 type-caption text-muted underline underline-offset-2 hover:text-ink"
                    onClick={async () => {
                      try {
                        await submit('iou.write_off', { iou_id: i.id, date: todayIn(settings.timezone), category_id: 'other' });
                        toast({ message: `Written off ${formatMoney(left)} — counted as your spending.` });
                      } catch (err) {
                        toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t write off.', tone: 'critical' });
                      }
                    }}
                  >
                    Forgive this (counts as your spending)
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </Sheet>
  );
}
