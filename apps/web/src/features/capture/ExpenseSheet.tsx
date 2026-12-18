import { useEffect, useMemo, useState } from 'react';
import { Link2, Minus, Plus, Users } from 'lucide-react';
import {
  addDays,
  formatCalendarDate,
  formatMoney,
  live,
  matchOccurrence,
  occurrences,
  parseMoney,
  splitEvenly,
  todayIn,
  uuidv7,
  type Occurrence,
} from '@aurelle/core';
import { merchantId, type LineIn } from '@aurelle/contracts';
import { useLedger } from '../../data/ledger.ts';
import { useSettings } from '../../data/hooks.ts';
import { OpRejected, submit } from '../../data/ops.ts';
import { Amount } from '../../ui/Amount.tsx';
import { Button, IconButton } from '../../ui/Button.tsx';
import { AmountField, DateField, Switch } from '../../ui/Inputs.tsx';
import { Field } from '../../ui/Field.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { AccountSelect, CategoryChips, PersonPicker, type PersonChoice } from '../money/fields.tsx';

interface Share {
  key: string;
  person: PersonChoice;
  amount: string;
}

export interface ExpenseSheetProps {
  open: boolean;
  onClose: () => void;
  /** Pay a specific scheduled bill. */
  occurrence?: Occurrence | null;
  /** Edit an existing expense. */
  editId?: string | null;
}

export function ExpenseSheet({ open, onClose, occurrence, editId }: ExpenseSheetProps) {
  const L = useLedger();
  const settings = useSettings();
  const toast = useToast();
  const today = todayIn(settings.timezone);

  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [account, setAccount] = useState('');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [split, setSplit] = useState(false);
  const [shares, setShares] = useState<Share[]>([]);
  const [link, setLink] = useState<Occurrence | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Reset / prefill whenever the sheet opens.
  useEffect(() => {
    if (!open || !L) return;
    const firstAccount = live(L.accounts).find((a) => !a.archived_at && a.is_spendable)?.id ?? L.accounts[0]?.id ?? '';
    setErrors({});
    setShowSuggestions(false);
    if (editId) {
      const t = L.txns.find((x) => x.id === editId)!;
      const ls = live(L.lines).filter((l) => l.transaction_id === editId);
      const mine = ls.filter((l) => l.category_id);
      setAmount(formatMoney(-t.amount_cents).slice(1));
      setMerchant(t.merchant_id ? (L.merchants.find((m) => m.id === t.merchant_id)?.name ?? '') : '');
      setCategory(mine[0]?.category_id ?? null);
      setAccount(t.account_id);
      setDate(t.date);
      setNote(t.description ?? '');
      const people = ls.filter((l) => l.person_id);
      setSplit(people.length > 0);
      setShares(people.map((l) => ({ key: uuidv7(), person: { id: l.person_id, newName: '' }, amount: formatMoney(l.amount_cents).slice(1) })));
      setLink(null);
      return;
    }
    setAmount(occurrence ? formatMoney(occurrence.amount_cents).slice(1) : '');
    setMerchant(occurrence ? occurrence.name : '');
    setCategory(occurrence?.category_id ?? null);
    setAccount(occurrence?.account_id ?? firstAccount);
    setDate(occurrence && occurrence.due_date < today ? occurrence.due_date : today);
    setNote('');
    setSplit(false);
    setShares([]);
    setLink(occurrence ?? null);
  }, [open, editId, occurrence, L === undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = parseMoney(amount) ?? 0;
  const shareCents = shares.map((s) => parseMoney(s.amount) ?? 0);
  const othersTotal = split ? shareCents.reduce((a, b) => a + b, 0) : 0;
  const mine = total - othersTotal;

  // Suggest a matching scheduled bill (asked, never linked silently).
  const suggestion = useMemo(() => {
    if (!L || editId || occurrence || total <= 0) return null;
    const occ = occurrences(L.schedules, L.states, addDays(today, -45), addDays(today, 10), today);
    return matchOccurrence({ category_id: category, amount_cents: total, date }, occ);
  }, [L, editId, occurrence, total, category, date, today]);

  const merchantMatches = useMemo(() => {
    if (!L || !merchant.trim()) return [];
    const q = merchant.trim().toLowerCase();
    return live(L.merchants)
      .filter((m) => m.name.toLowerCase().includes(q) && m.name.toLowerCase() !== q)
      .sort((a, b) => (b.last_used_on ?? '').localeCompare(a.last_used_on ?? ''))
      .slice(0, 4);
  }, [L, merchant]);

  if (!L) return null;

  function chooseMerchant(name: string) {
    setMerchant(name);
    setShowSuggestions(false);
    const m = L!.merchants.find((x) => x.id === merchantId(name));
    if (m?.default_category_id && !category) setCategory(m.default_category_id);
    if (m?.default_account_id && L!.accountById.get(m.default_account_id) && !L!.accountById.get(m.default_account_id)!.archived_at) setAccount(m.default_account_id);
  }

  function evenSplit() {
    if (total <= 0 || shares.length === 0) return;
    const parts = splitEvenly(total, shares.length + 1);
    setShares((xs) => xs.map((s, i) => ({ ...s, amount: formatMoney(parts[i + 1]!).slice(1) })));
  }

  async function save() {
    const e: Record<string, string> = {};
    if (total <= 0) e.amount = 'Enter what you paid.';
    if (mine > 0 && !category) e.category = 'Choose a category for your share.';
    if (mine < 0) e.shares = 'Shares are more than the total.';
    shares.forEach((s, i) => {
      if (!(shareCents[i]! > 0)) e[`share.${i}`] = 'Enter their share.';
      if (!s.person.id && !s.person.newName.trim()) e[`person.${i}`] = 'Choose or name someone.';
    });
    setErrors(e);
    if (Object.keys(e).length) return;

    const newPeople: { id: string; name: string }[] = [];
    const lines: LineIn[] = [];
    if (mine > 0) lines.push({ id: uuidv7(), category_id: category, person_id: null, amount_cents: mine });
    if (split)
      shares.forEach((s, i) => {
        let pid = s.person.id;
        if (!pid) {
          const existing = newPeople.find((p) => p.name.toLowerCase() === s.person.newName.trim().toLowerCase());
          pid = existing?.id ?? uuidv7();
          if (!existing) newPeople.push({ id: pid, name: s.person.newName.trim() });
        }
        lines.push({ id: uuidv7(), category_id: null, person_id: pid, amount_cents: shareCents[i]! });
      });
    const mname = merchant.trim();
    const mid = mname ? merchantId(mname) : null;
    const txn = { account_id: account, date, kind: 'expense' as const, amount_cents: -total, description: note.trim() || null, refund_of_id: null };

    setBusy(true);
    try {
      if (editId) {
        await submit('txn.update', { txn: { ...txn, id: editId }, lines, merchant: mid ? { id: mid, name: mname } : null, new_people: newPeople });
        toast({ message: 'Expense updated.' });
      } else {
        const id = uuidv7();
        await submit('txn.record', {
          txn: { ...txn, id },
          lines,
          merchant: mid ? { id: mid, name: mname } : null,
          new_people: newPeople,
          occurrence: link ? { schedule_id: link.schedule_id, due_date: link.due_date } : null,
        });
        toast({
          message: `${link ? `${link.name} paid` : 'Expense recorded'} · ${formatMoney(mine > 0 ? mine : total)}${split && othersTotal ? ` your share` : ''}`,
          action: { label: 'Undo', onAction: () => void submit('txn.delete', { id }) },
        });
      }
      onClose();
    } catch (err) {
      toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t save. Please try again.', tone: 'critical' });
      if (!(err instanceof OpRejected)) console.error(err);
    } finally {
      setBusy(false);
    }
  }

  const title = editId ? 'Edit expense' : occurrence ? `Pay ${occurrence.name}` : 'Expense';
  return (
    <Sheet open={open} onClose={onClose} title={title} description={occurrence ? `Due ${formatCalendarDate(occurrence.due_date)}` : undefined}>
      <div className="flex flex-col gap-5 pt-3 pb-2">
        <AmountField label="Amount paid" large autoFocus={!occurrence} value={amount} onChange={setAmount} error={errors.amount} />

        <div className="relative">
          <Field
            label="Where"
            value={merchant}
            maxLength={80}
            placeholder="Shop, place or person"
            autoComplete="off"
            onFocus={() => setShowSuggestions(true)}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
            onChange={(e) => {
              setMerchant(e.target.value);
              setShowSuggestions(true);
            }}
          />
          {showSuggestions && merchantMatches.length > 0 && (
            <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-control border border-line bg-surface shadow-lg" role="listbox" aria-label="Recent places">
              {merchantMatches.map((m) => (
                <li key={m.id}>
                  <button type="button" role="option" aria-selected={false} onMouseDown={(e) => e.preventDefault()} onClick={() => chooseMerchant(m.name)} className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-sunken">
                    <span>{m.name}</span>
                    {m.default_category_id && <span className="type-caption font-normal text-muted">{L.categoryById.get(m.default_category_id)?.name}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <CategoryChips categories={L.categories} kind="expense" value={category} onChange={setCategory} error={errors.category} />

        <div className="grid grid-cols-2 gap-3">
          <AccountSelect accounts={L.accounts} value={account} onChange={setAccount} />
          <DateField label="Date" value={date} max={addDays(today, 0)} onChange={setDate} />
        </div>

        {suggestion && !link && (
          <div className="rise flex items-start gap-3 rounded-control border border-gold/40 bg-gold-soft/50 p-4">
            <Link2 className="mt-0.5 size-4.5 shrink-0 text-gold-ink" strokeWidth={1.75} aria-hidden="true" />
            <div className="flex-1">
              <p className="text-[0.9375rem]">
                Is this <strong>{suggestion.name}</strong>, due {formatCalendarDate(suggestion.due_date)}?
              </p>
              <p className="type-caption font-normal text-muted">Marking it paid stops it being counted again.</p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="primary" onClick={() => setLink(suggestion)}>
                  Yes, mark it paid
                </Button>
              </div>
            </div>
          </div>
        )}
        {link && (
          <div className="flex items-center gap-3 rounded-control border border-line bg-surface p-3.5">
            <Link2 className="size-4.5 shrink-0 text-positive" strokeWidth={1.75} aria-hidden="true" />
            <p className="flex-1 type-body-sm">
              Marks <strong>{link.name}</strong> for {formatCalendarDate(link.due_date)} as paid
            </p>
            {!occurrence && (
              <button type="button" className="type-body-sm text-muted underline" onClick={() => setLink(null)}>
                Unlink
              </button>
            )}
          </div>
        )}

        <div className="rounded-card border border-line bg-surface p-4">
          <Switch label="Split with friends" description="You paid; others owe you their share." checked={split} onChange={(v) => {
            setSplit(v);
            if (v && shares.length === 0) setShares([{ key: uuidv7(), person: { id: null, newName: '' }, amount: '' }]);
          }} />
          {split && (
            <div className="mt-4 flex flex-col gap-4">
              {shares.map((s, i) => (
                <div key={s.key} className="rise flex flex-col gap-3 border-t border-line pt-4">
                  <PersonPicker
                    people={L.people}
                    value={s.person}
                    label={`Person ${i + 1}`}
                    exclude={shares.filter((_, j) => j !== i).flatMap((x) => (x.person.id ? [x.person.id] : []))}
                    onChange={(p) => setShares((xs) => xs.map((x, j) => (j === i ? { ...x, person: p } : x)))}
                  />
                  {errors[`person.${i}`] && <p className="type-caption text-critical">{errors[`person.${i}`]}</p>}
                  <div className="flex items-end gap-2">
                    <AmountField className="flex-1" label="Their share" value={s.amount} error={errors[`share.${i}`]} onChange={(v) => setShares((xs) => xs.map((x, j) => (j === i ? { ...x, amount: v } : x)))} />
                    <IconButton label="Remove person" className="mb-1 text-faint" onClick={() => setShares((xs) => xs.filter((_, j) => j !== i))}>
                      <Minus className="size-4.5" strokeWidth={1.75} />
                    </IconButton>
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" icon={<Plus className="size-4" strokeWidth={2} />} onClick={() => setShares((xs) => [...xs, { key: uuidv7(), person: { id: null, newName: '' }, amount: '' }])}>
                  Add person
                </Button>
                <Button size="sm" variant="quiet" icon={<Users className="size-4" strokeWidth={1.75} />} onClick={evenSplit} disabled={total <= 0 || shares.length === 0}>
                  Split evenly
                </Button>
              </div>
              {errors.shares && <p className="type-caption text-critical">{errors.shares}</p>}
              <div className="grid grid-cols-3 gap-2 rounded-control bg-sunken p-3 text-center type-caption font-normal text-muted">
                <div>
                  <Amount cents={Math.max(0, mine)} size="sm" />
                  <div>your spending</div>
                </div>
                <div>
                  <Amount cents={othersTotal} size="sm" />
                  <div>owed to you</div>
                </div>
                <div>
                  <Amount cents={total} size="sm" />
                  <div>leaves account</div>
                </div>
              </div>
            </div>
          )}
        </div>

        <Field label="Note (optional)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />

        <Button variant="primary" size="lg" full loading={busy} onClick={save}>
          {editId ? 'Save changes' : link ? 'Record payment' : 'Record expense'}
        </Button>
        {!editId && occurrence && (occurrence.estimate || !['rent', 'phone', 'internet', 'electricity', 'insurance'].includes(occurrence.category_id ?? '')) && (
          <Button
            variant="quiet"
            full
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await submit('occurrence.set', { schedule_id: occurrence.schedule_id, due_date: occurrence.due_date, action: 'skip' });
                toast({
                  message: `${occurrence.name} marked not needed for ${formatCalendarDate(occurrence.due_date)}.`,
                  action: { label: 'Undo', onAction: () => void submit('occurrence.set', { schedule_id: occurrence.schedule_id, due_date: occurrence.due_date, action: 'unskip' }) },
                });
                onClose();
              } catch (err) {
                toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t skip.', tone: 'critical' });
              } finally {
                setBusy(false);
              }
            }}
          >
            Not needed this time (skip)
          </Button>
        )}
      </div>
    </Sheet>
  );
}
