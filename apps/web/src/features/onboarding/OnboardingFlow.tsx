import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { todayIn } from '@aurelle/core';
import { db } from '../../data/db.ts';
import { useSettingsState } from '../../data/hooks.ts';
import { OpRejected, submit } from '../../data/ops.ts';
import { cn } from '../../lib/cn.ts';
import { Button, IconButton } from '../../ui/Button.tsx';
import { Monogram } from '../../ui/Monogram.tsx';
import { Skeleton } from '../../ui/Skeleton.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { ESSENTIAL_STEPS, STEPS, buildPayload, newDraft, validateStep, type Draft, type Errors } from './draft.ts';
import { STEP_COMPONENTS } from './steps.tsx';

const LAST = STEPS.length - 1;

/** Clears what a skipped step collected, so skipping never submits half-filled data. */
function skip(d: Draft, step: number) {
  switch (STEPS[step]) {
    case 'Income':
      d.incomeMode = null;
      d.incomes = [];
      break;
    case 'Bills':
      d.costs = [];
      break;
    case 'Budgets':
      d.budgets = {};
      d.period = null;
      break;
    case 'Buffer':
      d.buffer = '';
      break;
    case 'Pantry':
      d.pantry = null;
      break;
    case 'Shopping':
      d.stores = [];
      d.shoppingFrequency = null;
      break;
  }
}

export function OnboardingFlow() {
  const navigate = useNavigate();
  const toast = useToast();
  const settings = useSettingsState();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  // Load a saved draft (resume) or start fresh.
  useEffect(() => {
    void db.drafts.get('onboarding').then((saved) => {
      setDraft((saved?.value as Draft | undefined) ?? newDraft(todayIn('Pacific/Auckland')));
    });
  }, []);

  // Save progress on every change (brief §5: "Save progress").
  useEffect(() => {
    if (!draft || done) return;
    const t = setTimeout(() => void db.drafts.put({ key: 'onboarding', value: draft, updated_at: new Date().toISOString() }), 250);
    return () => clearTimeout(t);
  }, [draft, done]);

  // Already set up (e.g. completed on another device): nothing to do here.
  useEffect(() => {
    if (settings?.onboarding_completed_at && !done) navigate('/', { replace: true });
  }, [settings, done, navigate]);

  if (done) return <Complete name={draft?.name.trim() || null} onContinue={() => navigate('/', { replace: true })} />;
  if (!draft) {
    return (
      <div className="mx-auto max-w-xl px-5 pt-20">
        <Skeleton className="h-12 w-3/4" />
        <Skeleton className="mt-4 h-5 w-1/2" />
        <Skeleton className="mt-10 h-16 w-full" />
      </div>
    );
  }

  const step = draft.step;
  const StepView = STEP_COMPONENTS[step]!;
  const optional = step >= ESSENTIAL_STEPS && step < LAST;

  const set = (fn: (d: Draft) => void) => {
    setDraft((prev) => {
      const next = structuredClone(prev!);
      fn(next);
      return next;
    });
    if (Object.keys(errors).length) setErrors({});
  };

  const goTo = (s: number) => {
    setErrors({});
    setDraft((prev) => ({ ...prev!, step: s }));
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0 });
      topRef.current?.focus({ preventScroll: true });
    });
  };

  const next = () => {
    const e = validateStep(draft, step);
    if (Object.keys(e).length) {
      setErrors(e);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    goTo(step + 1);
  };

  const finish = async () => {
    for (let s = 0; s < LAST; s++) {
      if (Object.keys(validateStep(draft, s)).length) {
        toast({ message: `Something needs a look in “${STEPS[s]}”.`, tone: 'critical' });
        goTo(s);
        return;
      }
    }
    setBusy(true);
    try {
      await submit('onboarding.complete', buildPayload(draft));
      await db.drafts.delete('onboarding');
      setDone(true);
    } catch (err) {
      toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t save your setup. Please try again.', tone: 'critical' });
      console.error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 bg-paper/95 pt-(--safe-top) backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-xl items-center gap-2 px-3 sm:px-5">
          {step > 0 ? (
            <IconButton label="Back" onClick={() => goTo(step - 1)}>
              <ArrowLeft className="size-5" strokeWidth={1.5} />
            </IconButton>
          ) : (
            <Monogram framed className="ml-2 size-8 rounded-[0.55rem]" />
          )}
          <p className="flex-1 text-center type-overline text-muted" aria-live="polite">
            {STEPS[step]} · {step + 1} of {STEPS.length}
          </p>
          <button type="button" onClick={() => navigate('/')} className="rounded-lg px-3 py-2 type-body-sm text-muted hover:text-ink">
            Finish later
          </button>
        </div>
        <div className="mx-auto h-[2px] max-w-xl bg-line" role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1}>
          <div className="h-full bg-gold transition-[width] duration-(--dur-sheet) ease-aurelle" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
        </div>
      </header>

      <main className="mx-auto w-full max-w-xl flex-1 px-5 pt-8 pb-40 sm:px-6">
        <div ref={topRef} tabIndex={-1} key={step} className="rise outline-none">
          <StepView d={draft} set={set} errors={errors} goTo={goTo} />
        </div>
      </main>

      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 pb-[calc(var(--safe-bottom)+0.75rem)] backdrop-blur-sm">
        <div className="mx-auto flex max-w-xl flex-col gap-1 px-5 pt-3 sm:px-6">
          {step < LAST ? (
            <Button variant="primary" size="lg" full onClick={next}>
              Continue
            </Button>
          ) : (
            <Button variant="primary" size="lg" full loading={busy} onClick={finish}>
              Create my ledger
            </Button>
          )}
          <div className={cn('flex min-h-11 items-center', optional ? 'justify-between' : 'justify-center')}>
            {optional && (
              <button
                type="button"
                className="rounded-lg px-2 py-2 type-body-sm text-muted hover:text-ink"
                onClick={() => {
                  set((d) => skip(d, step));
                  goTo(step + 1);
                }}
              >
                Skip for now
              </button>
            )}
            {step >= ESSENTIAL_STEPS && step < LAST && (
              <button type="button" className="rounded-lg px-2 py-2 type-body-sm font-medium text-gold-ink hover:text-ink" onClick={() => {
                const e = validateStep(draft, step);
                if (Object.keys(e).length) return setErrors(e);
                goTo(LAST);
              }}>
                Review & finish
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}

function Complete({ name, onContinue }: { name: string | null; onContinue: () => void }) {
  useEffect(() => {
    const t = setTimeout(onContinue, 2600);
    return () => clearTimeout(t);
  }, [onContinue]);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center" role="status">
      <div aria-hidden="true" className="pointer-events-none absolute top-1/4 left-1/2 size-[30rem] -translate-x-1/2 rounded-full opacity-60" style={{ background: 'radial-gradient(closest-side, var(--gold-soft), transparent)' }} />
      <Monogram framed className="rise relative size-20 rounded-[1.1rem] shadow-lg" />
      <h1 className="rise relative mt-8 type-display-l" style={{ animationDelay: '120ms' }}>
        Your ledger is ready{name ? `, ${name}` : ''}.
      </h1>
      <p className="rise relative mt-3 max-w-[32ch] type-body text-muted" style={{ animationDelay: '240ms' }}>
        Everything from here is built on what you just told me — nothing guessed.
      </p>
      <Button variant="secondary" className="rise relative mt-8" style={{ animationDelay: '360ms' }} onClick={onContinue}>
        Open Today
      </Button>
    </div>
  );
}
