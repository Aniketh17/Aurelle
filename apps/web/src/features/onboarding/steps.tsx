import { useState, type ReactNode } from 'react';
import { Banknote, CalendarRange, CircleOff, PiggyBank, Plus, Refrigerator, Sparkles, Trash2, Wallet } from 'lucide-react';
import { formatCalendarDate, parseMoney } from '@aurelle/core';
import { systemCategory, type AccountType, type BudgetPeriod, type Frequency } from '@aurelle/contracts';
import { Amount } from '../../ui/Amount.tsx';
import { Button, IconButton } from '../../ui/Button.tsx';
import { Field } from '../../ui/Field.tsx';
import { AmountField, Choice, DateField, Explain, Pill, SelectField, Switch } from '../../ui/Inputs.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { catColor, iconFor } from '../../ui/icons.ts';
import { Glyph } from '../../ui/ListRow.tsx';
import {
  BUDGET_CATEGORIES,
  COST_PRESETS,
  STEPS,
  STORE_SUGGESTIONS,
  newCost,
  newIncome,
  suggestedPeriod,
  type CostPreset,
  type Draft,
  type Errors,
} from './draft.ts';

export interface StepProps {
  d: Draft;
  set: (fn: (d: Draft) => void) => void;
  errors: Errors;
  goTo?: (step: number) => void;
}

const FREQUENCIES: { value: Frequency; label: string }[] = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'fortnightly', label: 'Fortnightly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

const PERIOD_LABEL: Record<BudgetPeriod, string> = { weekly: 'week', fortnightly: 'fortnight', monthly: 'month' };

export function StepTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="type-display-l text-balance">{title}</h1>
      {children && <p className="mt-3 max-w-[42ch] type-body text-muted">{children}</p>}
    </div>
  );
}

function Card({ children, onRemove, title, icon }: { children: ReactNode; onRemove?: () => void; title?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="rise rounded-card border border-line bg-surface p-4 shadow-sm sm:p-5">
      {(title || onRemove) && (
        <div className="mb-4 flex items-center gap-3">
          {icon}
          <div className="flex-1 text-[0.9375rem] font-medium">{title}</div>
          {onRemove && (
            <IconButton label="Remove" onClick={onRemove} className="-mr-2 text-faint hover:text-critical">
              <Trash2 className="size-4.5" strokeWidth={1.5} />
            </IconButton>
          )}
        </div>
      )}
      <div className="flex flex-col gap-4">{children}</div>
    </div>
  );
}

/* 1 ─ You ------------------------------------------------------------ */

export function StepYou({ d, set, errors }: StepProps) {
  return (
    <>
      <StepTitle title="Welcome. What should I call you?">
        A few quiet questions, one at a time. Only the next two are needed — everything else can wait.
      </StepTitle>
      <div className="flex flex-col gap-5">
        <Field
          label="Your first name (optional)"
          value={d.name}
          autoComplete="given-name"
          maxLength={60}
          placeholder="e.g. Ari"
          error={errors.name}
          onChange={(e) => set((x) => void (x.name = e.target.value))}
        />
        <div className="rounded-control border border-line bg-surface/60 p-4">
          <p className="type-overline text-muted">Region</p>
          <p className="mt-1 text-[0.9375rem]">New Zealand · NZ dollars · Auckland time</p>
          <SelectField
            className="mt-4"
            label="Date format"
            value={d.dateFormat}
            onChange={(v) => set((x) => void (x.dateFormat = v as Draft['dateFormat']))}
            options={[
              { value: 'DD/MM/YYYY', label: '01/12/2026 (day first)' },
              { value: 'MM/DD/YYYY', label: '12/01/2026 (month first)' },
              { value: 'YYYY-MM-DD', label: '2026-12-01 (ISO)' },
            ]}
          />
        </div>
      </div>
    </>
  );
}

/* 2 ─ Balance -------------------------------------------------------- */

const EXTRA_TYPES: { value: AccountType; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'savings', label: 'Savings' },
  { value: 'bank', label: 'Another bank account' },
  { value: 'other', label: 'Other' },
];

export function StepBalance({ d, set, errors }: StepProps) {
  const [main, ...extras] = d.accounts;
  return (
    <>
      <StepTitle title="What does your bank app show right now?">
        Open your banking app and copy the available balance of the account you spend from.
      </StepTitle>
      <div className="flex flex-col gap-5">
        <AmountField
          label={`${main!.name || 'Everyday account'} balance`}
          large
          allowNegative
          autoFocus
          value={main!.balance}
          error={errors['account.0.balance']}
          hint="If you’re overdrawn, put a minus sign in front."
          onChange={(v) => set((x) => void (x.accounts[0]!.balance = v))}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Account name"
            value={main!.name}
            maxLength={60}
            error={errors['account.0.name']}
            onChange={(e) => set((x) => void (x.accounts[0]!.name = e.target.value))}
          />
          <DateField label="This balance is from" value={d.asOf} error={errors.asOf} onChange={(v) => set((x) => void (x.asOf = v))} />
        </div>
        <Explain>
          This becomes your <strong className="text-ink">opening balance</strong> — the starting line of your ledger. AURELLE
          never connects to your bank; from here on, your balance is this figure plus everything you record. You can
          correct it any time with a balance check.
        </Explain>

        {extras.map((a, idx) => {
          const i = idx + 1;
          return (
            <Card key={a.key} title={a.name || 'Another account'} onRemove={() => set((x) => void x.accounts.splice(i, 1))}>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Name" value={a.name} maxLength={60} error={errors[`account.${i}.name`]} onChange={(e) => set((x) => void (x.accounts[i]!.name = e.target.value))} />
                <SelectField
                  label="Type"
                  value={a.type}
                  options={EXTRA_TYPES}
                  onChange={(v) =>
                    set((x) => {
                      x.accounts[i]!.type = v as AccountType;
                      x.accounts[i]!.spendable = v !== 'savings';
                    })
                  }
                />
              </div>
              <AmountField label="Balance" allowNegative value={a.balance} error={errors[`account.${i}.balance`]} onChange={(v) => set((x) => void (x.accounts[i]!.balance = v))} />
              <Switch
                label="Counts as spending money"
                description="Turn off for savings you don’t want included in what’s safe to spend."
                checked={a.spendable}
                onChange={(v) => set((x) => void (x.accounts[i]!.spendable = v))}
              />
            </Card>
          );
        })}
        {d.accounts.length < 6 && (
          <Button
            variant="quiet"
            icon={<Plus className="size-4.5" strokeWidth={1.75} />}
            className="self-start"
            onClick={() =>
              set((x) => void x.accounts.push({ key: crypto.randomUUID(), name: x.accounts.length === 1 ? 'Cash' : '', type: 'cash', balance: '', spendable: true }))
            }
          >
            Add cash or savings
          </Button>
        )}
      </div>
    </>
  );
}

/* 3 ─ Income --------------------------------------------------------- */

export function StepIncome({ d, set, errors }: StepProps) {
  return (
    <>
      <StepTitle title="How does money come in?">Knowing your paydays lets AURELLE plan spending until the next one.</StepTitle>
      <div role="radiogroup" aria-label="Income" className="flex flex-col gap-2.5">
        <Choice
          icon={<CalendarRange className="size-5" strokeWidth={1.5} />}
          selected={d.incomeMode === 'regular'}
          description="Wages or salary on a schedule"
          onClick={() =>
            set((x) => {
              x.incomeMode = 'regular';
              if (x.incomes.length === 0) x.incomes.push(newIncome());
            })
          }
        >
          Regular pay
        </Choice>
        <Choice icon={<Sparkles className="size-5" strokeWidth={1.5} />} selected={d.incomeMode === 'irregular'} description="Contract, casual or freelance — you’ll record it as it arrives" onClick={() => set((x) => void (x.incomeMode = 'irregular'))}>
          It varies
        </Choice>
        <Choice icon={<CircleOff className="size-5" strokeWidth={1.5} />} selected={d.incomeMode === 'none'} description="Living on savings for now" onClick={() => set((x) => void (x.incomeMode = 'none'))}>
          No income right now
        </Choice>
      </div>

      {d.incomeMode === 'regular' && (
        <div className="mt-6 flex flex-col gap-4">
          {d.incomes.map((inc, i) => (
            <Card
              key={inc.key}
              icon={<Glyph color="var(--positive)"><Banknote className="size-[1.1rem]" strokeWidth={1.5} /></Glyph>}
              title={inc.name || 'Income'}
              onRemove={d.incomes.length > 1 ? () => set((x) => void x.incomes.splice(i, 1)) : undefined}
            >
              <Field label="Name" value={inc.name} maxLength={60} placeholder="e.g. Salary" error={errors[`income.${i}.name`]} onChange={(e) => set((x) => void (x.incomes[i]!.name = e.target.value))} />
              <AmountField label="Amount you receive (after tax)" value={inc.amount} error={errors[`income.${i}.amount`]} onChange={(v) => set((x) => void (x.incomes[i]!.amount = v))} />
              <div className="grid grid-cols-2 gap-3">
                <SelectField label="How often" value={inc.frequency} options={FREQUENCIES.slice(0, 3)} onChange={(v) => set((x) => void (x.incomes[i]!.frequency = v as Frequency))} />
                <DateField label="Next payday" value={inc.next} min={d.asOf} error={errors[`income.${i}.next`]} onChange={(v) => set((x) => void (x.incomes[i]!.next = v))} />
              </div>
            </Card>
          ))}
          <Button variant="quiet" className="self-start" icon={<Plus className="size-4.5" strokeWidth={1.75} />} onClick={() => set((x) => void x.incomes.push({ ...newIncome(), name: '' }))}>
            Add another income
          </Button>
          <Explain summary="Is expected pay counted as money I have?">
            No. Expected income is a forecast until it actually arrives and you record it. AURELLE uses paydays to know
            how long your money has to last — never to spend money you don’t have yet.
          </Explain>
        </div>
      )}
    </>
  );
}

/* 4 ─ Bills ---------------------------------------------------------- */

const MULTI: CostPreset[] = ['subscriptions', 'insurance', 'other'];

export function StepBills({ d, set, errors }: StepProps) {
  const has = (p: CostPreset) => d.costs.some((c) => c.preset === p);
  return (
    <>
      <StepTitle title="Which bills come around regularly?">Tap the ones you have. You can add more later.</StepTitle>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(COST_PRESETS) as CostPreset[]).map((p) => {
          const Icon = iconFor(COST_PRESETS[p].icon);
          const multi = MULTI.includes(p);
          return (
            <Pill
              key={p}
              selected={!multi && has(p)}
              icon={multi ? <Plus className="size-4" strokeWidth={1.75} /> : <Icon className="size-4" strokeWidth={1.5} />}
              onClick={() =>
                set((x) => {
                  if (!multi && has(p)) x.costs = x.costs.filter((c) => c.preset !== p);
                  else x.costs.push(newCost(p));
                })
              }
            >
              {COST_PRESETS[p].label}
            </Pill>
          );
        })}
      </div>

      <div className="mt-6 flex flex-col gap-4">
        {d.costs.map((c, i) => {
          const preset = COST_PRESETS[c.preset];
          const cat = systemCategory(preset.category);
          const Icon = iconFor(preset.icon);
          return (
            <Card
              key={c.key}
              icon={<Glyph color={catColor(cat?.color)}><Icon className="size-[1.1rem]" strokeWidth={1.5} /></Glyph>}
              title={c.name || preset.label}
              onRemove={() => set((x) => void x.costs.splice(i, 1))}
            >
              {(MULTI.includes(c.preset) || c.preset === 'transport') && (
                <Field
                  label="Name"
                  value={c.name}
                  maxLength={60}
                  placeholder={c.preset === 'subscriptions' ? 'e.g. Spotify' : 'e.g. Gym'}
                  error={errors[`cost.${i}.name`]}
                  onChange={(e) => set((x) => void (x.costs[i]!.name = e.target.value))}
                />
              )}
              <AmountField
                label={c.estimate ? 'Usual amount (estimate)' : 'Amount'}
                value={c.amount}
                error={errors[`cost.${i}.amount`]}
                onChange={(v) => set((x) => void (x.costs[i]!.amount = v))}
              />
              <Switch
                label="The amount varies"
                description="AURELLE will show it as an estimate (≈) until the real bill arrives."
                checked={c.estimate}
                onChange={(v) => set((x) => void (x.costs[i]!.estimate = v))}
              />
              <div className="grid grid-cols-2 gap-3">
                <SelectField label="How often" value={c.frequency} options={FREQUENCIES} onChange={(v) => set((x) => void (x.costs[i]!.frequency = v as Frequency))} />
                <DateField label="Next due" value={c.next} min={d.asOf} error={errors[`cost.${i}.next`]} onChange={(v) => set((x) => void (x.costs[i]!.next = v))} />
              </div>
            </Card>
          );
        })}
      </div>
      {d.costs.length > 0 && (
        <div className="mt-6">
          <Explain summary="Will these be counted as spent?">
            Not until you pay them. These are <strong className="text-ink">scheduled obligations</strong>. AURELLE reminds
            you, sets the money aside in “safe to spend”, and only records an expense when you mark a bill as paid — so
            nothing is ever counted twice.
          </Explain>
        </div>
      )}
    </>
  );
}

/* 5 ─ Budgets -------------------------------------------------------- */

export function StepBudgets({ d, set, errors }: StepProps) {
  const period = d.period ?? suggestedPeriod(d);
  return (
    <>
      <StepTitle title="Roughly how much for everyday spending?">Rough is fine. Leave any blank to keep it unbudgeted.</StepTitle>
      <Segmented
        label="Budget period"
        value={period}
        onChange={(v) => set((x) => void (x.period = v))}
        options={[
          { value: 'weekly', label: 'Per week' },
          { value: 'fortnightly', label: 'Per fortnight' },
          { value: 'monthly', label: 'Per month' },
        ]}
      />
      {d.incomeMode === 'regular' && d.incomes[0]?.frequency === period && (
        <p className="mt-2 type-caption font-normal text-muted">Matches your pay cycle — each period starts on payday.</p>
      )}
      <div className="mt-6 flex flex-col">
        {BUDGET_CATEGORIES.map((id) => {
          const cat = systemCategory(id)!;
          const Icon = iconFor(cat.icon);
          return (
            <div key={id} className="flex items-center gap-3.5 border-b border-line py-3 last:border-b-0">
              <Glyph color={catColor(cat.color)}>
                <Icon className="size-[1.1rem]" strokeWidth={1.5} />
              </Glyph>
              <span className="flex-1 text-[0.9375rem] font-medium">{cat.name}</span>
              <AmountField
                label={`${cat.name} per ${PERIOD_LABEL[period]}`}
                className="w-36 [&_label]:sr-only"
                placeholder="—"
                value={d.budgets[id] ?? ''}
                error={errors[`budget.${id}`]}
                onChange={(v) => set((x) => void (x.budgets[id] = v))}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-6">
        <Explain>
          A budget is a limit you set for a category over each {PERIOD_LABEL[period]}. AURELLE shows how much is left and
          warns you gently as you approach it. Rent and bills are handled separately as fixed costs.
        </Explain>
      </div>
    </>
  );
}

/* 6 ─ Buffer & warnings ---------------------------------------------- */

export function StepBuffer({ d, set, errors }: StepProps) {
  return (
    <>
      <StepTitle title="How much should always stay untouched?">Your emergency buffer is never counted as money you can spend.</StepTitle>
      <div className="flex flex-col gap-6">
        <AmountField label="Emergency buffer" large value={d.buffer} placeholder="0" error={errors.buffer} onChange={(v) => set((x) => void (x.buffer = v))} />
        <Explain>
          “Safe to spend” subtracts this amount first. If your balance ever dips into the buffer, AURELLE tells you plainly
          rather than pretending the money is free.
        </Explain>
        <div className="rounded-card border border-line bg-surface p-5">
          <Switch label="Warn me near my budget limits" checked={d.warnings} onChange={(v) => set((x) => void (x.warnings = v))} />
          {d.warnings && (
            <div className="mt-4">
              <Segmented
                label="Warn when a budget reaches"
                value={String(d.threshold) as '70' | '80' | '90'}
                onChange={(v) => set((x) => void (x.threshold = Number(v)))}
                options={[
                  { value: '70', label: '70%' },
                  { value: '80', label: '80%' },
                  { value: '90', label: '90%' },
                ]}
              />
              <p className="mt-2 type-caption font-normal text-muted">A calm note, never an alarm.</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* 7 ─ Pantry --------------------------------------------------------- */

export function StepPantry({ d, set }: StepProps) {
  return (
    <>
      <StepTitle title="Your pantry">AURELLE can keep track of food and household supplies, and suggest meals from what you have.</StepTitle>
      <div role="radiogroup" aria-label="Pantry" className="flex flex-col gap-2.5">
        <Choice icon={<Refrigerator className="size-5" strokeWidth={1.5} />} selected={d.pantry === 'empty'} description="Items are added as you shop" onClick={() => set((x) => void (x.pantry = 'empty'))}>
          Start with an empty pantry
        </Choice>
        <Choice icon={<CalendarRange className="size-5" strokeWidth={1.5} />} selected={d.pantry === 'later'} description="Skip this for now" onClick={() => set((x) => void (x.pantry = 'later'))}>
          I’ll set it up later
        </Choice>
      </div>
      <p className="mt-5 type-body-sm text-muted">
        Adding common essentials in one tap and filling the pantry from a receipt photo arrive with the Pantry and Receipts
        features.
      </p>
    </>
  );
}

/* 8 ─ Shopping ------------------------------------------------------- */

export function StepShopping({ d, set }: StepProps) {
  const [custom, setCustom] = useState('');
  const toggle = (name: string) =>
    set((x) => {
      x.stores = x.stores.includes(name) ? x.stores.filter((s) => s !== name) : [...x.stores, name];
    });
  const extras = d.stores.filter((s) => !(STORE_SUGGESTIONS as readonly string[]).includes(s));
  return (
    <>
      <StepTitle title="Where do you usually shop?">Used to organise lists and remember prices. Pick any, or add your own.</StepTitle>
      <div className="flex flex-wrap gap-2">
        {[...STORE_SUGGESTIONS, ...extras].map((s) => (
          <Pill key={s} selected={d.stores.includes(s)} onClick={() => toggle(s)}>
            {s}
          </Pill>
        ))}
      </div>
      <form
        className="mt-4 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const name = custom.trim();
          if (name && !d.stores.includes(name)) set((x) => void x.stores.push(name));
          setCustom('');
        }}
      >
        <Field className="flex-1" label="Another store" value={custom} maxLength={60} placeholder="e.g. local market" onChange={(e) => setCustom(e.target.value)} />
        <Button type="submit" className="mb-0.5" disabled={!custom.trim()}>
          Add
        </Button>
      </form>
      <p className="mt-8 mb-3 type-overline text-muted">How often do you shop?</p>
      <Segmented
        label="Shopping frequency"
        value={d.shoppingFrequency ?? 'weekly'}
        onChange={(v) => set((x) => void (x.shoppingFrequency = v))}
        options={[
          { value: 'weekly', label: 'Weekly' },
          { value: 'fortnightly', label: 'Fortnightly' },
          { value: 'as_needed', label: 'As needed' },
        ]}
      />
    </>
  );
}

/* 9 ─ Review --------------------------------------------------------- */

function Group({ title, step, goTo, children, tag }: { title: string; step: number; goTo?: (s: number) => void; children: ReactNode; tag?: ReactNode }) {
  return (
    <section className="border-b border-line py-5 first:pt-0 last:border-b-0">
      <header className="mb-3 flex items-center gap-3">
        <h2 className="type-overline text-muted">{title}</h2>
        {tag}
        <button type="button" onClick={() => goTo?.(step)} className="ml-auto rounded-lg px-2 py-1 type-body-sm font-medium text-gold-ink hover:bg-gold-soft" aria-label={`Edit ${title}`}>
          Edit
        </button>
      </header>
      {children}
    </section>
  );
}

function Tag({ children, tone }: { children: ReactNode; tone: 'actual' | 'forecast' }) {
  return (
    <span className={tone === 'actual' ? 'rounded-full bg-positive-soft px-2 py-0.5 type-caption text-positive' : 'rounded-full bg-sunken px-2 py-0.5 type-caption text-muted italic'}>
      {children}
    </span>
  );
}

function Line({ label, sub, children }: { label: ReactNode; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <div className="min-w-0">
        <div className="truncate text-[0.9375rem]">{label}</div>
        {sub && <div className="type-caption font-normal text-muted">{sub}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

const cents = (s: string) => parseMoney(s) ?? 0;
const freqLabel = (f: Frequency) => FREQUENCIES.find((x) => x.value === f)!.label.toLowerCase();

export function StepReview({ d, goTo }: StepProps) {
  const period = d.period ?? suggestedPeriod(d);
  const budgets = Object.entries(d.budgets).filter(([, v]) => v.trim() !== '' && cents(v) > 0);
  const total = d.accounts.filter((a) => a.spendable).reduce((s, a) => s + cents(a.balance), 0);
  return (
    <>
      <StepTitle title="Here’s your starting point.">Check everything — tap Edit to change anything before AURELLE creates your ledger.</StepTitle>
      <div className="rounded-card border border-line bg-surface p-5 shadow-sm sm:p-6">
        <Group title="Opening balance" step={1} goTo={goTo} tag={<Tag tone="actual">Actual</Tag>}>
          {d.accounts.map((a) => (
            <Line key={a.key} label={a.name} sub={`${a.spendable ? 'Spending money' : 'Not counted as spending money'} · as of ${formatCalendarDate(d.asOf)}`}>
              <Amount cents={cents(a.balance)} />
            </Line>
          ))}
          {d.accounts.length > 1 && (
            <Line label={<span className="font-medium">Available to spend</span>}>
              <Amount cents={total} className="font-semibold" />
            </Line>
          )}
        </Group>

        <Group title="Income" step={2} goTo={goTo} tag={d.incomeMode === 'regular' ? <Tag tone="forecast">Expected</Tag> : undefined}>
          {d.incomeMode === 'regular' ? (
            d.incomes.map((i) => (
              <Line key={i.key} label={i.name} sub={`${freqLabel(i.frequency)} · next ${i.next ? formatCalendarDate(i.next) : '—'}`}>
                <Amount cents={cents(i.amount)} kind="forecast" tone="positive" />
              </Line>
            ))
          ) : (
            <p className="type-body-sm text-muted">{d.incomeMode === 'irregular' ? 'Varies — recorded as it arrives.' : d.incomeMode === 'none' ? 'No regular income.' : 'Skipped.'}</p>
          )}
        </Group>

        <Group title="Bills" step={3} goTo={goTo} tag={d.costs.length ? <Tag tone="forecast">Scheduled · not yet paid</Tag> : undefined}>
          {d.costs.length ? (
            d.costs.map((c) => (
              <Line key={c.key} label={c.name || COST_PRESETS[c.preset].label} sub={`${freqLabel(c.frequency)} · next ${c.next ? formatCalendarDate(c.next) : '—'}`}>
                <Amount cents={cents(c.amount)} kind={c.estimate ? 'forecast' : 'actual'} tone="muted" />
              </Line>
            ))
          ) : (
            <p className="type-body-sm text-muted">None added yet.</p>
          )}
        </Group>

        <Group title={`Budgets · per ${PERIOD_LABEL[period]}`} step={4} goTo={goTo}>
          {budgets.length ? (
            budgets.map(([id, v]) => (
              <Line key={id} label={systemCategory(id)?.name ?? id}>
                <Amount cents={cents(v)} tone="muted" />
              </Line>
            ))
          ) : (
            <p className="type-body-sm text-muted">Unbudgeted for now.</p>
          )}
        </Group>

        <Group title="Buffer & warnings" step={5} goTo={goTo}>
          <Line label="Emergency buffer">
            <Amount cents={d.buffer.trim() ? cents(d.buffer) : 0} tone="muted" />
          </Line>
          <Line label="Budget warnings">
            <span className="type-body-sm text-muted">{d.warnings ? `At ${d.threshold}%` : 'Off'}</span>
          </Line>
        </Group>

        <Group title="Shopping" step={7} goTo={goTo}>
          <p className="type-body-sm text-muted">
            {d.stores.length ? d.stores.join(', ') : 'No stores yet'}
            {d.shoppingFrequency ? ` · ${d.shoppingFrequency === 'as_needed' ? 'as needed' : d.shoppingFrequency}` : ''}
          </p>
        </Group>
      </div>
      <p className="mt-4 flex items-start gap-2 type-caption font-normal text-muted">
        <Wallet className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        Only your opening balance is recorded as money. Bills and pay stay scheduled until they actually happen.
      </p>
    </>
  );
}

export const STEP_COMPONENTS = [StepYou, StepBalance, StepIncome, StepBills, StepBudgets, StepBuffer, StepPantry, StepShopping, StepReview];

export const STEP_ICONS = [Sparkles, Wallet, Banknote, CalendarRange, PiggyBank, PiggyBank, Refrigerator, Plus, Wallet];

export function stepName(i: number) {
  return STEPS[i];
}
