import { useLiveQuery } from 'dexie-react-hooks';
import type { SettingsRow } from '@aurelle/contracts';
import { db, defaultSettings } from './db.ts';

const FALLBACK = defaultSettings();

/** Current settings from the local database (live), with defaults before any row exists. */
export function useSettings(): SettingsRow {
  return useLiveQuery(() => db.settings.get('me'), []) ?? FALLBACK;
}

/** Like useSettings, but `undefined` while loading and `null` when no row exists yet. */
export function useSettingsState(): SettingsRow | null | undefined {
  return useLiveQuery(async () => (await db.settings.get('me')) ?? null, []);
}

export function usePendingCount(): number {
  return useLiveQuery(() => db.outbox.where('status').equals('pending').count(), []) ?? 0;
}

export function useRejectedOps() {
  return useLiveQuery(() => db.outbox.where('status').equals('rejected').toArray(), []) ?? [];
}

export function useMeta<T>(key: 'last_synced_at' | 'device_label'): T | undefined {
  return useLiveQuery(async () => (await db.meta.get(key))?.value as T | undefined, [key]);
}

export function useOnboardingDraft() {
  return useLiveQuery(async () => (await db.drafts.get('onboarding')) ?? null, []);
}
