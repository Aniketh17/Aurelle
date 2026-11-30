import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronRight, Monitor, Moon, Sun } from 'lucide-react';
import type { HealthResponse, Theme } from '@aurelle/contracts';
import { api } from '../../data/api.ts';
import { signOut, useAuthState } from '../../data/auth.ts';
import { useMeta, usePendingCount, useRejectedOps, useSettings } from '../../data/hooks.ts';
import { submit } from '../../data/ops.ts';
import { syncNow, useSyncStatus } from '../../data/sync.ts';
import { Button } from '../../ui/Button.tsx';
import { Field } from '../../ui/Field.tsx';
import { AmountField, Switch } from '../../ui/Inputs.tsx';
import { formatMoney, parseMoney } from '@aurelle/core';
import { PageHeader } from '../../ui/PageHeader.tsx';
import { Section } from '../../ui/Section.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { AccountsSection, CategoriesSection } from './Manage.tsx';
import { DataSection } from './DataSection.tsx';
import { useToast } from '../../ui/Toast.tsx';

const THEMES = [
  { value: 'system', label: 'Auto', icon: <Monitor className="size-4" strokeWidth={1.5} aria-hidden="true" /> },
  { value: 'light', label: 'Light', icon: <Sun className="size-4" strokeWidth={1.5} aria-hidden="true" /> },
  { value: 'dark', label: 'Dark', icon: <Moon className="size-4" strokeWidth={1.5} aria-hidden="true" /> },
] as const satisfies readonly { value: Theme; label: string; icon: ReactNode }[];

export function SettingsPage() {
  return (
    <>
      <PageHeader overline="Settings" title="Made to measure." />
      <div className="flex flex-col gap-12">
        <ProfileSection />
        <MoneySection />
        <AccountsSection />
        <CategoriesSection />
        <DataSection />
        <AppearanceSection />
        <DeviceSection />
        <SystemSection />
        <AboutSection />
      </div>
    </>
  );
}

function ProfileSection() {
  const settings = useSettings();
  const toast = useToast();
  const [name, setName] = useState(settings.display_name ?? '');
  useEffect(() => setName(settings.display_name ?? ''), [settings.display_name]);

  async function save() {
    const trimmed = name.trim();
    const next = trimmed === '' ? null : trimmed;
    if (next === settings.display_name) return;
    if (next && next.length > 60) return;
    await submit('settings.patch', { display_name: next });
    toast({ message: next ? `We’ll call you ${next}.` : 'Name cleared.' });
  }

  return (
    <Section title="You">
      <form
        className="pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field
          label="What should Fintree call you?"
          value={name}
          maxLength={60}
          autoComplete="nickname"
          enterKeyHint="done"
          placeholder="Your first name"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void save()}
          hint="Used in greetings. Stays private to you."
        />
      </form>
    </Section>
  );
}

const PERIOD_NAMES = { weekly: 'Weekly', fortnightly: 'Fortnightly', monthly: 'Monthly' } as const;

function MoneySection() {
  const settings = useSettings();
  const toast = useToast();
  const [buffer, setBuffer] = useState('');
  useEffect(() => setBuffer(settings.emergency_buffer_cents ? formatMoney(settings.emergency_buffer_cents).slice(1) : ''), [settings.emergency_buffer_cents]);
  const bufferCents = buffer.trim() === '' ? 0 : parseMoney(buffer);
  const bufferError = bufferCents === null || bufferCents < 0 ? 'Use an amount like 300.' : undefined;

  if (!settings.onboarding_completed_at) return null;
  return (
    <Section title="Money">
      <div className="flex flex-col gap-5 pt-4">
        <AmountField
          label="Emergency buffer"
          value={buffer}
          onChange={setBuffer}
          error={bufferError}
          hint="Never counted as money you can spend."
        />
        {!bufferError && bufferCents !== settings.emergency_buffer_cents && (
          <Button
            variant="primary"
            className="self-start"
            onClick={async () => {
              await submit('settings.patch', { emergency_buffer_cents: bufferCents! });
              toast({ message: 'Buffer updated.' });
            }}
          >
            Save buffer
          </Button>
        )}
        <Switch
          label="Budget warnings"
          description="A calm note as a budget nears its limit."
          checked={!!settings.warnings_enabled}
          onChange={(v) => void submit('settings.patch', { warnings_enabled: v })}
        />
        {!!settings.warnings_enabled && (
          <Segmented
            label="Warn at"
            value={String(settings.warning_threshold_pct) as '70' | '80' | '90'}
            onChange={(v) => void submit('settings.patch', { warning_threshold_pct: Number(v) })}
            options={[
              { value: '70', label: '70%' },
              { value: '80', label: '80%' },
              { value: '90', label: '90%' },
            ]}
          />
        )}
      </div>
      <div className="mt-4">
        <Row label="Budget period">{PERIOD_NAMES[settings.budget_period]}</Row>
      </div>
    </Section>
  );
}

function AppearanceSection() {
  const settings = useSettings();
  return (
    <Section title="Appearance">
      <div className="pt-4">
        <Segmented
          label="Theme"
          value={settings.theme}
          options={THEMES}
          onChange={(theme) => void submit('settings.patch', { theme })}
        />
        <p className="mt-2 type-caption font-normal text-muted">Auto follows your phone’s light and dark setting.</p>
      </div>
    </Section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-4 border-b border-line py-3 last:border-b-0">
      <span className="text-[0.9375rem] text-ink">{label}</span>
      <span className="text-right type-body-sm text-muted">{children}</span>
    </div>
  );
}

function DeviceSection() {
  const auth = useAuthState();
  const sync = useSyncStatus();
  const pending = usePendingCount();
  const rejected = useRejectedOps();
  const lastSynced = useMeta<string>('last_synced_at');
  const deviceLabel = useMeta<string>('device_label');
  const toast = useToast();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [busy, setBusy] = useState(false);

  const status =
    auth === 'offline' || sync.state === 'offline'
      ? 'Offline'
      : sync.state === 'syncing'
        ? 'Syncing…'
        : sync.state === 'error'
          ? 'Needs attention'
          : 'Up to date';

  return (
    <Section title="This device">
      <Row label="Signed in as">{deviceLabel ?? 'This device'}</Row>
      <Row label="Sync">
        <span className="inline-flex items-center gap-2">
          <span
            className={
              'size-1.5 rounded-full ' +
              (status === 'Up to date' ? 'bg-positive' : status === 'Needs attention' ? 'bg-critical' : 'bg-attention')
            }
            aria-hidden="true"
          />
          {status}
        </span>
      </Row>
      <Row label="Waiting to sync">{pending === 0 ? 'Nothing' : `${pending} ${pending === 1 ? 'change' : 'changes'}`}</Row>
      {rejected.length > 0 && (
        <Row label="Refused by server">
          <span className="text-critical">{rejected.length}</span>
        </Row>
      )}
      <Row label="Last synced">{lastSynced ? new Date(lastSynced).toLocaleString('en-NZ', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not yet'}</Row>
      <div className="flex flex-wrap gap-3 pt-5">
        <Button
          loading={sync.state === 'syncing'}
          onClick={async () => {
            await syncNow();
            toast({ message: 'Synced.' });
          }}
        >
          Sync now
        </Button>
        <Button variant="destructive" onClick={() => setConfirmSignOut(true)}>
          Sign out
        </Button>
      </div>

      <Sheet
        open={confirmSignOut}
        onClose={() => setConfirmSignOut(false)}
        title="Sign out of this device?"
        description="You’ll need the username and password to sign back in. Data saved on this device stays here."
      >
        <div className="flex flex-col gap-3 pt-4 sm:flex-row-reverse">
          <Button
            variant="destructive"
            loading={busy}
            full
            onClick={async () => {
              setBusy(true);
              try {
                await syncNow();
                await signOut();
              } catch {
                toast({ message: 'Couldn’t reach the server to sign out. Try again when online.', tone: 'critical' });
              } finally {
                setBusy(false);
                setConfirmSignOut(false);
              }
            }}
          >
            Sign out
          </Button>
          <Button full onClick={() => setConfirmSignOut(false)}>
            Stay signed in
          </Button>
        </div>
      </Sheet>
    </Section>
  );
}

function SystemSection() {
  const [health, setHealth] = useState<HealthResponse | 'error' | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    api<HealthResponse>('/health', { signal: ctrl.signal })
      .then(setHealth)
      .catch(() => {
        if (!ctrl.signal.aborted) setHealth('error');
      });
    return () => ctrl.abort();
  }, []);

  return (
    <Section title="System">
      <Row label="Server">
        {health === null ? 'Checking…' : health === 'error' ? <span className="text-critical">Unreachable</span> : 'Connected'}
      </Row>
      <Row label="Database">
        {health && health !== 'error'
          ? health.db.ok
            ? `${health.db.migrations.length} ${health.db.migrations.length === 1 ? 'migration' : 'migrations'} · ${health.db.latency_ms} ms`
            : 'Not responding'
          : '—'}
      </Row>
    </Section>
  );
}

function AboutSection() {
  return (
    <Section title="About">
      <Link
        to="/settings/design"
        className="flex min-h-14 items-center justify-between border-b border-line py-3 text-[0.9375rem] hover:text-gold-ink"
      >
        Design system
        <ChevronRight className="size-4.5 text-faint" strokeWidth={1.5} aria-hidden="true" />
      </Link>
      <Row label="Version">{__APP_VERSION__}</Row>
    </Section>
  );
}
