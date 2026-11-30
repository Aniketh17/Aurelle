import { useSyncExternalStore } from 'react';
import type { AuthStatus } from '@aurelle/contracts';
import { api, NetworkError, onUnauthorized } from './api.ts';
import { db, getMeta, setMeta } from './db.ts';
import { setSyncEnabled } from './sync.ts';

/**
 * checking   – asking the server
 * signed-in  – server confirmed this device
 * offline    – server unreachable, but this device signed in before: local data is usable
 * signed-out – needs the one-time sign-in
 */
export type AuthState = 'checking' | 'signed-in' | 'offline' | 'signed-out';

let state: AuthState = 'checking';
const listeners = new Set<() => void>();
function set(next: AuthState) {
  state = next;
  setSyncEnabled(next === 'signed-in');
  listeners.forEach((l) => l());
}

export function useAuthState(): AuthState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

onUnauthorized(() => {
  void setMeta('signed_in', false);
  set('signed-out');
});

export async function checkAuth(): Promise<void> {
  try {
    const status = await api<AuthStatus>('/auth/status');
    await setMeta('signed_in', status.authenticated);
    set(status.authenticated ? 'signed-in' : 'signed-out');
  } catch (err) {
    const before = await getMeta<boolean>('signed_in');
    if (err instanceof NetworkError && before) set('offline');
    else set('signed-out');
  }
}

export function guessDeviceLabel(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Mac OS X/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows PC';
  return 'Browser';
}

export async function signIn(username: string, password: string): Promise<void> {
  const device_label = guessDeviceLabel();
  await api<AuthStatus>('/auth/login', { body: { username, password, device_label } });
  await setMeta('signed_in', true);
  await setMeta('device_label', device_label);
  set('signed-in');
}

/** Signs this device out on the server. Local data stays on the device. */
export async function signOut(): Promise<void> {
  await api<AuthStatus>('/auth/logout', { body: {} });
  await db.meta.bulkPut([
    { key: 'signed_in', value: false },
    { key: 'sync_cursor', value: 0 },
  ]);
  set('signed-out');
}
