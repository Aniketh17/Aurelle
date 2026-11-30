import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, Bike, Car, Home, Hourglass, Music2, Plus, ReceiptText, ShoppingBasket, Sparkles, Utensils, Zap } from 'lucide-react';
import { Amount } from '../../ui/Amount.tsx';
import { Button, IconButton } from '../../ui/Button.tsx';
import { EmptyState } from '../../ui/EmptyState.tsx';
import { Field } from '../../ui/Field.tsx';
import { Glyph, ListRow } from '../../ui/ListRow.tsx';
import { Monogram, Wordmark } from '../../ui/Monogram.tsx';
import { Ribbon } from '../../ui/Ribbon.tsx';
import { Section } from '../../ui/Section.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { Skeleton } from '../../ui/Skeleton.tsx';
import { useToast } from '../../ui/Toast.tsx';

/**
 * Living specimen of the approved design system (D-015). Uses the agreed sample data from
 * docs/05_CLAUDE_DESIGN_BRIEF.md — clearly marked, and never written to the database.
 */
export function DesignPage() {
  const toast = useToast();
  const [sheet, setSheet] = useState(false);
  const [seg, setSeg] = useState<'activity' | 'budgets' | 'bills'>('budgets');

  return (
    <>
      <Link to="/settings" className="mb-6 inline-flex items-center gap-1.5 type-body-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" strokeWidth={1.5} aria-hidden="true" />
        Settings
      </Link>
      <header className="rise mb-12">
        <p className="type-overline text-gold-ink">Design system · Atelier / Nocturne</p>
        <h1 className="mt-2 type-display-l">A private ledger, beautifully kept.</h1>
        <p className="mt-3 rounded-control border border-dashed border-line-strong px-3 py-2 type-caption font-normal text-muted">
          Specimen page — figures below are sample data for design review, not your finances.
        </p>
      </header>

      <div className="flex flex-col gap-14">
        <Section title="Mark">
          <div className="flex items-center gap-6 pt-5">
            <Monogram framed className="size-20 rounded-[1.1rem] shadow-md" />
            <Monogram className="size-16 text-ink" />
            <Wordmark className="text-xl" />
          </div>
        </Section>

        <Section title="The hero figure — actual vs forecast">
          <div className="grid gap-8 pt-5 sm:grid-cols-2">
            <div>
              <p className="type-overline text-muted">Safe to spend until Thu 10 Dec</p>
              <Amount cents={52901} size="hero" className="mt-1" />
              <p className="mt-1 flex items-center gap-1.5 type-body-sm text-muted">
                <Amount cents={5878} kind="forecast" size="sm" tone="muted" /> a day · 9 days to payday
              </p>
            </div>
            <div>
              <p className="type-overline text-muted">Available balance</p>
              <Amount cents={132460} size="lg" className="mt-1" />
              <p className="mt-1 type-body-sm text-muted">Actual · balance checked 6 days ago</p>
            </div>
          </div>
          <p className="mt-6 max-w-[52ch] type-body-sm text-muted">
            Actual money is upright. Anything estimated is <em className="font-display text-ink">italic, with ≈</em> — the
            difference is visible before you read a word.
          </p>
        </Section>

        <Section title="Colour">
          <div className="grid grid-cols-3 gap-3 pt-5 sm:grid-cols-6">
            {[
              ['Paper', 'var(--paper)'],
              ['Surface', 'var(--surface)'],
              ['Sunken', 'var(--surface-sunken)'],
              ['Ink', 'var(--ink)'],
              ['Muted', 'var(--ink-muted)'],
              ['Gold', 'var(--gold)'],
              ['Sage', 'var(--positive)'],
              ['Amber', 'var(--attention)'],
              ['Terracotta', 'var(--critical)'],
              ['Olive', 'var(--cat-olive)'],
              ['Clay', 'var(--cat-clay)'],
              ['Slate', 'var(--cat-slate)'],
            ].map(([name, color]) => (
              <figure key={name}>
                <div className="h-14 rounded-control border border-line shadow-sm" style={{ backgroundColor: color }} />
                <figcaption className="mt-1.5 type-caption font-normal text-muted">{name}</figcaption>
              </figure>
            ))}
          </div>
        </Section>

        <Section title="Type">
          <div className="flex flex-col gap-4 pt-5">
            <Specimen label="Display XL · Newsreader">
              <span className="type-display-xl">$529</span>
            </Specimen>
            <Specimen label="Display L">
              <span className="type-display-l">Good evening, Ari.</span>
            </Specimen>
            <Specimen label="Display M">
              <span className="type-display-m">Coming up this week</span>
            </Specimen>
            <Specimen label="Title · Geist">
              <span className="type-title">Weekly shop · Pak’nSave</span>
            </Specimen>
            <Specimen label="Body">
              <span className="type-body">You’ve used 82% of your groceries budget, with 5 days to go.</span>
            </Specimen>
            <Specimen label="Overline">
              <span className="type-overline text-muted">This period</span>
            </Specimen>
          </div>
        </Section>

        <Section title="Budget ribbon">
          <div className="pt-5">
            <div className="mb-4 flex items-baseline justify-between">
              <span className="type-body-sm text-muted">26 Nov – 9 Dec · 9 days left</span>
              <span className="type-body-sm">
                <Amount cents={17640} size="sm" /> <span className="text-muted">of $460</span>
              </span>
            </div>
            <Ribbon
              segments={[
                { label: 'Groceries', spent: 9640, budget: 22000, color: 'var(--cat-olive)' },
                { label: 'Transport', spent: 2200, budget: 6000, color: 'var(--cat-slate)' },
                { label: 'Eating out', spent: 4600, budget: 8000, color: 'var(--cat-clay)' },
                { label: 'Shopping', spent: 1200, budget: 6000, color: 'var(--cat-plum)' },
                { label: 'Entertainment', spent: 0, budget: 4000, color: 'var(--cat-ochre)' },
              ]}
            />
          </div>
        </Section>

        <Section title="Ledger rows — coming up">
          <ListRow
            leading={<Glyph color="var(--cat-rose)"><Home className="size-[1.1rem]" strokeWidth={1.5} /></Glyph>}
            title="Rent"
            subtitle="Fri 4 Dec · weekly"
            trailing={<Amount cents={-29000} size="md" />}
            trailingSub={<span className="text-attention">Due in 3 days</span>}
          />
          <ListRow
            leading={<Glyph color="var(--cat-plum)"><Music2 className="size-[1.1rem]" strokeWidth={1.5} /></Glyph>}
            title="Spotify"
            subtitle="Tue 8 Dec · monthly"
            trailing={<Amount cents={-1899} size="md" />}
            trailingSub="Not paid yet"
          />
          <ListRow
            leading={<Glyph color="var(--positive)"><Sparkles className="size-[1.1rem]" strokeWidth={1.5} /></Glyph>}
            title="Payday"
            subtitle="Thu 10 Dec · expected"
            trailing={<Amount cents={115000} kind="forecast" size="md" tone="positive" signDisplay="always" />}
            trailingSub="Estimate"
          />
          <ListRow
            leading={<Glyph color="var(--cat-ochre)"><Zap className="size-[1.1rem]" strokeWidth={1.5} /></Glyph>}
            title="Electricity"
            subtitle="Sat 12 Dec · monthly"
            trailing={<Amount cents={-14000} kind="forecast" size="md" />}
            trailingSub="Estimated amount"
          />
        </Section>

        <Section title="Attention">
          <div className="grid gap-3 pt-5 sm:grid-cols-2">
            <AttentionCard icon={<Hourglass className="size-4" strokeWidth={1.75} />} tone="attention" title="Spinach expires tomorrow">
              Cook it tonight — the omelette needs just feta (≈ $4.50).
            </AttentionCard>
            <AttentionCard icon={<ReceiptText className="size-4" strokeWidth={1.75} />} tone="gold" title="1 receipt to review">
              Matches Pak’nSave $84.20 on Sat 28 Nov.
            </AttentionCard>
          </div>
        </Section>

        <Section title="Controls">
          <div className="flex flex-col gap-6 pt-5">
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" icon={<Plus className="size-4.5" strokeWidth={2} />}>
                Mark paid
              </Button>
              <Button>Secondary</Button>
              <Button variant="quiet">Quiet</Button>
              <Button variant="destructive">Delete</Button>
              <Button loading>Saving</Button>
              <IconButton label="Groceries">
                <ShoppingBasket className="size-5" strokeWidth={1.5} />
              </IconButton>
            </div>
            <Segmented
              label="Money view"
              value={seg}
              onChange={setSeg}
              options={[
                { value: 'activity', label: 'Activity' },
                { value: 'budgets', label: 'Budgets' },
                { value: 'bills', label: 'Bills' },
              ]}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Merchant" placeholder="Where did you spend?" hint="Remembers category next time." />
              <Field label="Amount" defaultValue="12.345" inputMode="decimal" error="Use at most two decimal places." />
            </div>
            <div className="flex flex-wrap gap-3">
              <Button
                onClick={() =>
                  toast({ message: 'Expense recorded · Eating out $20.00', action: { label: 'Undo', onAction: () => toast({ message: 'Undone.' }) } })
                }
              >
                Show toast
              </Button>
              <Button onClick={() => setSheet(true)}>Open sheet</Button>
            </div>
          </div>
        </Section>

        <Section title="States">
          <div className="grid gap-6 pt-5 sm:grid-cols-2">
            <div className="rounded-card border border-line bg-surface p-5">
              <p className="mb-4 type-overline text-muted">Loading</p>
              <Skeleton className="h-10 w-2/3" />
              <Skeleton className="mt-3 h-4 w-1/2" />
              <Skeleton className="mt-6 h-14 w-full" />
              <Skeleton className="mt-2 h-14 w-full" />
            </div>
            <div className="rounded-card border border-line bg-surface">
              <EmptyState icon={<Utensils className="size-6" strokeWidth={1.5} />} title="Nothing to cook yet" className="py-8">
                Add a few pantry items and suggestions appear here.
              </EmptyState>
            </div>
          </div>
        </Section>

        <Section title="Category glyphs">
          <div className="flex flex-wrap gap-3 pt-5">
            {[
              [Home, 'var(--cat-rose)'],
              [ShoppingBasket, 'var(--cat-olive)'],
              [Car, 'var(--cat-slate)'],
              [Zap, 'var(--cat-ochre)'],
              [Utensils, 'var(--cat-clay)'],
              [Music2, 'var(--cat-plum)'],
              [Bike, 'var(--cat-teal)'],
            ].map(([Icon, color], i) => {
              const I = Icon as typeof Home;
              return (
                <Glyph key={i} color={color as string}>
                  <I className="size-[1.1rem]" strokeWidth={1.5} />
                </Glyph>
              );
            })}
          </div>
        </Section>
      </div>

      <Sheet open={sheet} onClose={() => setSheet(false)} title="Split $60.00" description="Dinner at Gochu · Sat 28 Nov">
        <div className="pt-3">
          <ListRow leading={<Glyph color="var(--gold-ink)">Me</Glyph>} title="Your share" subtitle="Eating out" trailing={<Amount cents={2000} />} />
          <ListRow leading={<Glyph color="var(--cat-slate)">AL</Glyph>} title="Alex" subtitle="Owes you" trailing={<Amount cents={2000} />} />
          <ListRow leading={<Glyph color="var(--cat-teal)">JO</Glyph>} title="Jordan" subtitle="Owes you" trailing={<Amount cents={2000} />} />
          <div className="mt-5 grid grid-cols-3 gap-2 rounded-control bg-sunken p-3 text-center type-caption font-normal text-muted">
            <div>
              <Amount cents={2000} size="sm" />
              <div>your spending</div>
            </div>
            <div>
              <Amount cents={4000} size="sm" />
              <div>friends owe you</div>
            </div>
            <div>
              <Amount cents={6000} size="sm" />
              <div>leaves account</div>
            </div>
          </div>
          <Button variant="primary" full className="mt-5" onClick={() => setSheet(false)}>
            Confirm split
          </Button>
        </div>
      </Sheet>
    </>
  );
}

function Specimen({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b border-line pb-4 last:border-b-0 sm:flex-row sm:items-baseline sm:gap-6">
      <span className="w-40 shrink-0 type-caption font-normal text-faint">{label}</span>
      {children}
    </div>
  );
}

function AttentionCard({ icon, title, tone, children }: { icon: ReactNode; title: string; tone: 'attention' | 'gold'; children: ReactNode }) {
  return (
    <div className="flex gap-3 rounded-card border border-line bg-surface p-4 shadow-sm">
      <span
        className={
          'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full ' +
          (tone === 'attention' ? 'bg-attention-soft text-attention' : 'bg-gold-soft text-gold-ink')
        }
        aria-hidden="true"
      >
        {icon}
      </span>
      <div>
        <p className="text-[0.9375rem] font-medium">{title}</p>
        <p className="mt-0.5 type-body-sm text-muted">{children}</p>
      </div>
    </div>
  );
}
