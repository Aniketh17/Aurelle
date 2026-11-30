import { useEffect, useMemo, useState } from 'react';
import { Link2 } from 'lucide-react';
import {
  addDays,
  allocateSettlement,
  balance,
  formatCalendarDate,
  formatMoney,
  live,
  matchOccurrence,
  occurrences,
  parseMoney,
  peopleBalances,
  todayIn,
  uuidv7,
  type Occurrence,
} from '@aurelle/core';
import type { Frequency } from '@aurelle/contracts';
import { useLedger } from '../../data/ledger.ts';
import { useSettings } from '../../data/hooks.ts';
import { OpRejected, submit } from '../../data/ops.ts';
import { Amount } from '../../ui/Amount.tsx';
import { Button } from '../../ui/Button.tsx';
import { Field } from '../../ui/Field.tsx';
import { AmountField, DateField, SelectField, Switch } from '../../ui/Inputs.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { AccountSelect, CategoryChips, PersonPicker, type PersonChoice } from '../money/fields.tsx';

interface SheetProps {
  open: boolean;
  onClose: () => void;
}

function useSave(onClose: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return {
    busy,
    async run(fn: () => Promise<string | void>) {
      setBusy(true);
      try {
        const msg = await fn();
        if (msg) toast({ message: msg });
        onClose();
      } catch (err) {
        toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t save. Please try again.', tone: 'critical' });
        if (!(err instanceof OpRejected)) console.error(err);
      } finally {
        setBusy(false);
      }
    },
  };
}

const firstSpendable = (L: NonNullable<ReturnType<typeof useLedger>>) =>
  live(L.accounts).find((a) => !a.archived_at && a.is_spendable)?.id ?? L.accounts[0]?.id ?? '';

/* Income ------------------------------------------------------------- */

export function IncomeSheet({ open, onClose, occurrence }: SheetProps & { occurrence?: Occurrence | null }) {
  const L = useLedger();
  const s = useSettings();
  const today = todayIn(s.timezone);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string | null>('salary');
  const [account, setAccount] = useState('');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [link, setLink] = useState<Occurrence | null>(null);
  const [error, setError] = useState<string>();
  const save = useSave(onClose);

  useEffect(() => {
    if (!open || !L) return;
    setAmount(occurrence ? formatMoney(occurrence.amount_cents).slice(1) : '');
    setCategory(occurrence?.category_id ?? 'salary');
    setAccount(occurrence?.account_id ?? firstSpendable(L));
    setDate(today);
    setNote(occurrence?.name ?? '');
    setLink(occurrence ?? null);
    setError(undefined);
  }, [open, occurrence, L === undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  const cents = parseMoney(amount) ?? 0;
  const suggestion = useMemo(() => {
    if (!L || occurrence || cents <= 0) return null;
    const occ = occurrences(L.schedules, L.states, addDays(today, -20), addDays(today, 7), today);
    return matchOccurrence({ category_id: category, amount_cents: cents, date, kind: 'income' }, occ);
  }, [L, occurrence, cents, category, date, today]);

  if (!L) return null;
  return (
    <Sheet open={open} onClose={onClose} title={occurrence ? `Received ${occurrence.name}` : 'Income'}>
      <div className="flex flex-col gap-5 pt-3 pb-2">
        <AmountField label="Amount received" large autoFocus={!occurrence} value={amount} onChange={setAmount} error={error} />
        <CategoryChips categories={L.categories} kind="income" value={category} onChange={setCategory} />
        <div className="grid grid-cols-2 gap-3">
          <AccountSelect label="Into" accounts={L.accounts} value={account} onChange={setAccount} />
          <DateField label="Date" value={date} max={today} onChange={setDate} />
        </div>
        <Field label="Description (optional)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        {suggestion && !link && (
          <button type="button" onClick={() => setLink(suggestion)} className="flex items-center gap-3 rounded-control border border-gold/40 bg-gold-soft/50 p-4 text-left">
            <Link2 className="size-4.5 text-gold-ink" strokeWidth={1.75} aria-hidden="true" />
            <span className="flex-1 text-[0.9375rem]">
              Is this your expected <strong>{suggestion.name}</strong> ({formatCalendarDate(suggestion.due_date)})? Tap to mark it received.
            </span>
          </button>
        )}
        {link && <p className="type-body-sm text-positive">Marks {link.name} for {formatCalendarDate(link.due_date)} as received.</p>}
        <p className="type-caption font-normal text-muted">Money friends pay back isn’t income — use Settle up in People.</p>
        <Button
          variant="primary"
          size="lg"
          full
          loading={save.busy}
          onClick={() => {
            if (cents <= 0) return setError('Enter the amount.');
            void save.run(async () => {
              await submit('txn.record', {
                txn: { id: uuidv7(), account_id: account, date, kind: 'income', amount_cents: cents, description: note.trim() || null, refund_of_id: null },
                lines: [{ id: uuidv7(), category_id: category ?? 'other-income', person_id: null, amount_cents: cents }],
                merchant: null,
                new_people: [],
                occurrence: link ? { schedule_id: link.schedule_id, due_date: link.due_date } : null,
              });
              return `Income recorded · ${formatMoney(cents)}`;
            });
          }}
        >
          Record income
        </Button>
      </div>
    </Sheet>
  );
}

/* Someone paid for me ------------------------------------------------ */

export function SomeonePaidSheet({ open, onClose }: SheetProps) {
  const L = useLedger();
  const s = useSettings();
  const today = todayIn(s.timezone);
  const [person, setPerson] = useState<PersonChoice>({ id: null, newName: '' });
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string | null>('eating-out');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const save = useSave(onClose);

  useEffect(() => {
    if (!open) return;
    setPerson({ id: null, newName: '' });
    setAmount('');
    setCategory('eating-out');
    setDate(today);
    setNote('');
    setError(undefined);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!L) return null;
  const cents = parseMoney(amount) ?? 0;
  return (
    <Sheet open={open} onClose={onClose} title="Someone paid for me" description="Your share counts as your spending now; your balance changes only when you pay them back.">
      <div className="flex flex-col gap-5 pt-3 pb-2">
        <PersonPicker people={L.people} value={person} onChange={setPerson} label="Who paid" />
        <AmountField label="Your share" large value={amount} onChange={setAmount} error={error} />
        <CategoryChips categories={L.categories} kind="expense" value={category} onChange={setCategory} />
        <div className="grid grid-cols-2 gap-3">
          <DateField label="Date" value={date} max={today} onChange={setDate} />
          <Field label="What for" value={note} maxLength={200} placeholder="e.g. Dinner" onChange={(e) => setNote(e.target.value)} />
        </div>
        <Button
          variant="primary"
          size="lg"
          full
          loading={save.busy}
          onClick={() => {
            if (!person.id && !person.newName.trim()) return setError('Choose who paid.');
            if (cents <= 0) return setError('Enter your share.');
            if (!category) return setError('Choose a category.');
            const pid = person.id ?? uuidv7();
            void save.run(async () => {
              await submit('iou.record', {
                iou: { id: uuidv7(), person_id: pid, amount_cents: cents, date, description: note.trim() || null, category_id: category },
                new_people: person.id ? [] : [{ id: pid, name: person.newName.trim() }],
              });
              return `You owe ${person.id ? L.personById.get(person.id)?.name : person.newName.trim()} ${formatMoney(cents)}`;
            });
          }}
        >
          Record what I owe
        </Button>
      </div>
    </Sheet>
  );
}

/* Transfer ----------------------------------------------------------- */

export function TransferSheet({ open, onClose }: SheetProps) {
  const L = useLedger();
  const s = useSettings();
  const today = todayIn(s.timezone);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string>();
  const save = useSave(onClose);

  useEffect(() => {
    if (!open || !L) return;
    const accts = live(L.accounts).filter((a) => !a.archived_at);
    setFrom(accts[0]?.id ?? '');
    setTo(accts[1]?.id ?? '');
    setAmount('');
    setDate(today);
    setError(undefined);
  }, [open, L === undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!L) return null;
  const accts = live(L.accounts).filter((a) => !a.archived_at);
  const cents = parseMoney(amount) ?? 0;
  return (
    <Sheet open={open} onClose={onClose} title="Transfer" description="Moving money between your accounts isn’t spending.">
      {accts.length < 2 ? (
        <p className="py-6 type-body-sm text-muted">Add a second account (e.g. Cash) in Settings → Accounts to move money between them.</p>
      ) : (
        <div className="flex flex-col gap-5 pt-3 pb-2">
          <AmountField label="Amount" large value={amount} onChange={setAmount} error={error} />
          <div className="grid grid-cols-2 gap-3">
            <AccountSelect label="From" accounts={L.accounts} value={from} onChange={setFrom} />
            <AccountSelect label="To" accounts={L.accounts} value={to} onChange={setTo} exclude={from} />
          </div>
          <DateField label="Date" value={date} max={today} onChange={setDate} />
          <Button
            variant="primary"
            size="lg"
            full
            loading={save.busy}
            onClick={() => {
              if (cents <= 0) return setError('Enter the amount.');
              if (!to || to === from) return setError('Choose two different accounts.');
              void save.run(async () => {
                await submit('transfer.record', { group_id: uuidv7(), out_id: uuidv7(), in_id: uuidv7(), from_account_id: from, to_account_id: to, amount_cents: cents, date, description: null });
                return `Moved ${formatMoney(cents)}`;
              });
            }}
          >
            Record transfer
          </Button>
        </div>
      )}
    </Sheet>
  );
}

/* Balance check (R2) ------------------------------------------------- */

export function BalanceCheckSheet({ open, onClose }: SheetProps) {
  const L = useLedger();
  const s = useSettings();
  const today = todayIn(s.timezone);
  const [account, setAccount] = useState('');
  const [stated, setStated] = useState('');
  const save = useSave(onClose);

  useEffect(() => {
    if (!open || !L) return;
    setAccount(firstSpendable(L));
    setStated('');
  }, [open, L === undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!L) return null;
  const computed = balance(L.txns, new Set([account]), today);
  const statedCents = stated.trim() === '' ? null : parseMoney(stated);
  const diff = statedCents === null ? null : statedCents - computed;

  const record = (adjust: boolean) =>
    save.run(async () => {
      await submit('balance.check', { id: uuidv7(), account_id: account, date: today, stated_balance_cents: statedCents!, computed_balance_cents: computed, adjustment_txn_id: adjust ? uuidv7() : null });
      return adjust ? `Balance corrected by ${formatMoney(diff!, { signDisplay: 'always' })}` : 'Balance check saved.';
    });

  return (
    <Sheet open={open} onClose={onClose} title="Balance check" description="Keep Fintree in step with your bank app.">
      <div className="flex flex-col gap-5 pt-3 pb-2">
        <AccountSelect label="Account" accounts={L.accounts} value={account} onChange={setAccount} />
        <div className="flex items-baseline justify-between rounded-control bg-sunken px-4 py-3">
          <span className="type-body-sm text-muted">Fintree says</span>
          <Amount cents={computed} />
        </div>
        <AmountField label="Your bank app says" large allowNegative autoFocus value={stated} onChange={setStated} error={stated && statedCents === null ? 'Use a number like 912.40.' : undefined} />
        {diff !== null && (
          <div className="rise rounded-control border border-line bg-surface p-4">
            {diff === 0 ? (
              <p className="text-[0.9375rem] text-positive">Perfectly in step.</p>
            ) : (
              <>
                <p className="text-[0.9375rem]">
                  Difference of <Amount cents={diff} signDisplay="always" tone={diff < 0 ? 'critical' : 'positive'} />
                </p>
                <p className="mt-1 type-body-sm text-muted">
                  {diff < 0 ? 'Something may not have been recorded yet — a coffee, a fee.' : 'Perhaps money came in that isn’t recorded yet.'} You can find it, or record the difference as a labelled adjustment (not spending, not income).
                </p>
              </>
            )}
          </div>
        )}
        {diff === 0 && (
          <Button variant="primary" size="lg" full loading={save.busy} onClick={() => void record(false)}>
            Save check
          </Button>
        )}
        {diff !== null && diff !== 0 && (
          <div className="flex flex-col gap-2">
            <Button variant="primary" size="lg" full loading={save.busy} onClick={() => void record(true)}>
              Record difference as adjustment
            </Button>
            <Button full onClick={onClose}>
              I’ll find it first
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/* Settle up ---------------------------------------------------------- */

export function SettleSheet({ open, onClose, personId }: SheetProps & { personId: string | null }) {
  const L = useLedger();
  const s = useSettings();
  const today = todayIn(s.timezone);
  const [direction, setDirection] = useState<'owed_to_me' | 'i_owe'>('owed_to_me');
  const [amount, setAmount] = useState('');
  const [account, setAccount] = useState('');
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string>();
  const save = useSave(onClose);

  const pb = L && personId ? peopleBalances(L.ious, L.settlements).get(personId) : undefined;
  useEffect(() => {
    if (!open || !L || !personId) return;
    const dir = (pb?.owedToMe ?? 0) > 0 ? 'owed_to_me' : 'i_owe';
    setDirection(dir);
    setAmount(formatMoney(dir === 'owed_to_me' ? (pb?.owedToMe ?? 0) : (pb?.iOwe ?? 0)).slice(1));
    setAccount(firstSpendable(L));
    setDate(today);
    setError(undefined);
  }, [open, personId, L === undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!L || !personId) return null;
  const person = L.personById.get(personId);
  const outstanding = direction === 'owed_to_me' ? (pb?.owedToMe ?? 0) : (pb?.iOwe ?? 0);
  const cents = parseMoney(amount) ?? 0;
  const both = (pb?.owedToMe ?? 0) > 0 && (pb?.iOwe ?? 0) > 0;

  return (
    <Sheet open={open} onClose={onClose} title={`Settle up with ${person?.name ?? ''}`} description="Repayments move money but are never income or spending.">
      <div className="flex flex-col gap-5 pt-3 pb-2">
        {both && (
          <Segmented
            label="Direction"
            value={direction}
            onChange={(d) => {
              setDirection(d);
              setAmount(formatMoney(d === 'owed_to_me' ? pb!.owedToMe : pb!.iOwe).slice(1));
            }}
            options={[
              { value: 'owed_to_me', label: `${person?.name} paid me` },
              { value: 'i_owe', label: `I paid ${person?.name}` },
            ]}
          />
        )}
        <p className="type-body-sm text-muted">
          {direction === 'owed_to_me' ? `${person?.name} owes you ` : `You owe ${person?.name} `}
          <Amount cents={outstanding} size="sm" tone="ink" />
        </p>
        <AmountField label={direction === 'owed_to_me' ? 'Amount received' : 'Amount paid'} large value={amount} onChange={setAmount} error={error} hint="Part-payments are fine." />
        <div className="grid grid-cols-2 gap-3">
          <AccountSelect label={direction === 'owed_to_me' ? 'Into' : 'From'} accounts={L.accounts} value={account} onChange={setAccount} />
          <DateField label="Date" value={date} max={today} onChange={setDate} />
        </div>
        <Button
          variant="primary"
          size="lg"
          full
          loading={save.busy}
          onClick={() => {
            const alloc = allocateSettlement(L.ious, L.settlements, personId, direction, cents);
            if (cents <= 0) return setError('Enter the amount.');
            if (!alloc) return setError(`That’s more than the ${formatMoney(outstanding)} outstanding.`);
            void save.run(async () => {
              await submit('settle.record', {
                txn_id: uuidv7(),
                account_id: account,
                date,
                person_id: personId,
                direction,
                allocations: alloc.map((a) => ({ id: uuidv7(), ...a })),
              });
              return direction === 'owed_to_me' ? `${person?.name} paid you ${formatMoney(cents)}` : `You paid ${person?.name} ${formatMoney(cents)}`;
            });
          }}
        >
          Record repayment
        </Button>
      </div>
    </Sheet>
  );
}

/* Bill / expected income editor -------------------------------------- */

const FREQS: { value: Frequency; label: string }[] = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'fortnightly', label: 'Fortnightly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

export function BillSheet({ open, onClose, scheduleId, kind = 'expense' }: SheetProps & { scheduleId: string | null; kind?: 'expense' | 'income' }) {
  const L = useLedger();
  const s = useSettings();
  const today = todayIn(s.timezone);
  const toast = useToast();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [estimate, setEstimate] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const [frequency, setFrequency] = useState<Frequency>('monthly');
  const [anchor, setAnchor] = useState(today);
  const [account, setAccount] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useSave(onClose);
  const existing = L && scheduleId ? L.schedules.find((x) => x.id === scheduleId) : undefined;
  const k = existing?.kind ?? kind;

  useEffect(() => {
    if (!open || !L) return;
    setErrors({});
    setName(existing?.name ?? '');
    setAmount(existing ? formatMoney(existing.amount_cents).slice(1) : '');
    setEstimate(!!existing?.amount_is_estimate);
    setCategory(existing?.category_id ?? (k === 'income' ? 'salary' : null));
    setFrequency(existing?.frequency ?? (k === 'income' ? 'fortnightly' : 'monthly'));
    setAnchor(existing?.anchor_date ?? today);
    setAccount(existing?.account_id ?? firstSpendable(L));
  }, [open, scheduleId, L === undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!L) return null;
  return (
    <Sheet open={open} onClose={onClose} title={existing ? `Edit ${existing.name}` : k === 'income' ? 'Expected income' : 'New bill'}>
      <div className="flex flex-col gap-5 pt-3 pb-2">
        <Field label="Name" value={name} maxLength={60} error={errors.name} placeholder={k === 'income' ? 'e.g. Salary' : 'e.g. Internet'} onChange={(e) => setName(e.target.value)} />
        <AmountField label={estimate ? 'Usual amount (estimate)' : 'Amount'} value={amount} error={errors.amount} onChange={setAmount} />
        {k === 'expense' && <Switch label="The amount varies" description="Shown as an estimate (≈) until the real bill is known." checked={estimate} onChange={setEstimate} />}
        <CategoryChips categories={L.categories} kind={k} value={category} onChange={setCategory} error={errors.category} />
        <div className="grid grid-cols-2 gap-3">
          <SelectField label="How often" value={frequency} options={FREQS} onChange={(v) => setFrequency(v as Frequency)} />
          <DateField label={existing ? 'Series starts' : 'Next due'} value={anchor} onChange={setAnchor} />
        </div>
        <AccountSelect label={k === 'income' ? 'Paid into' : 'Paid from'} accounts={L.accounts} value={account} onChange={setAccount} />
        <Button
          variant="primary"
          size="lg"
          full
          loading={save.busy}
          onClick={() => {
            const cents = parseMoney(amount) ?? 0;
            const e: Record<string, string> = {};
            if (!name.trim()) e.name = 'Give it a name.';
            if (cents <= 0) e.amount = 'Enter the amount.';
            if (!category) e.category = 'Choose a category.';
            setErrors(e);
            if (Object.keys(e).length) return;
            void save.run(async () => {
              await submit('schedule.upsert', {
                id: existing?.id ?? uuidv7(),
                name: name.trim(),
                kind: k,
                amount_cents: cents,
                amount_is_estimate: k === 'expense' && estimate,
                category_id: category,
                account_id: account || null,
                frequency,
                anchor_date: anchor,
                end_date: existing?.end_date ?? null,
              });
              return existing ? 'Saved.' : `${name.trim()} scheduled.`;
            });
          }}
        >
          {existing ? 'Save' : 'Add'}
        </Button>
        {existing?.active ? (
          <Button
            variant="destructive"
            full
            onClick={async () => {
              await submit('schedule.archive', { id: existing.id });
              toast({ message: `${existing.name} stopped. Past payments are kept.` });
              onClose();
            }}
          >
            Stop this {k === 'income' ? 'income' : 'bill'}
          </Button>
        ) : null}
      </div>
    </Sheet>
  );
}
