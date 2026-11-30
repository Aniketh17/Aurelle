import { useSyncExternalStore } from 'react';
import { ROW_SCHEMAS, type ChangesResponse, type PushResponse } from '@aurelle/contracts';
import { api, ApiError, NetworkError } from './api.ts';
import { db, getMeta, setMeta, syncedTable } from './db.ts';
import { ALL_TABLES, applyLocally } from './ops.ts';

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error';

interface Snapshot {
  state: SyncState;
  message?: string;
}

let snapshot: Snapshot = { state: 'idle' };
const listeners = new Set<() => void>();
function set(next: Snapshot) {
  snapshot = next;
  listeners.forEach((l) => l());
}

export function useSyncStatus(): Snapshot {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
}

let enabled = false;
let running: Promise<void> | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Sync runs only while signed in. */
export function setSyncEnabled(on: boolean) {
  enabled = on;
  if (on) void syncNow();
}

/** Debounced sync after local writes. */
export function scheduleSync(delayMs = 600) {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delayMs);
}

/** Push pending operations, then pull server changes. Single-flight; coalesces requests. */
export function syncNow(): Promise<void> {
  if (!enabled) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await runOnce();
    } while (again && enabled);
  })().finally(() => {
    running = null;
  });
  return running;
}

async function runOnce() {
  if (!navigator.onLine) {
    set({ state: 'offline' });
    return;
  }
  set({ state: 'syncing' });
  try {
    await push();
    await uploadFiles();
    await pull();
    await setMeta('last_synced_at', new Date().toISOString());
    set({ state: 'idle' });
  } catch (err) {
    if (err instanceof NetworkError) set({ state: 'offline' });
    else if (err instanceof ApiError && err.status === 401) set({ state: 'idle' });
    else set({ state: 'error', message: err instanceof Error ? err.message : 'Sync failed.' });
  }
}

/** Upload document images whose document record has already reached the server. */
async function uploadFiles() {
  const pending = await db.files.where('uploaded').equals(0).toArray();
  for (const f of pending) {
    const queued = await db.outbox.filter((o) => o.op.type === 'document.create' && (o.op.payload as { id: string }).id === f.id).count();
    if (queued) continue; // its document.create hasn't been accepted yet
    let res: Response;
    try {
      res = await fetch(`/api/documents/${f.id}/file`, { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': f.mime, 'X-Aurelle': '1' }, body: f.blob });
    } catch {
      throw new NetworkError();
    }
    if (res.ok) await db.files.update(f.id, { uploaded: 1 });
    else if (res.status === 401) throw new ApiError(401, 'unauthenticated', 'Signed out.');
    // 400/404: leave it for the review screen to surface; never block other sync.
  }
}

async function push() {
  for (;;) {
    const batch = await db.outbox.where('status').equals('pending').sortBy('created_at');
    if (batch.length === 0) return;
    const chunk = batch.slice(0, 50);
    const res = await api<PushResponse>('/ops', { body: { ops: chunk.map((i) => i.op) } });
    await db.transaction('rw', db.outbox, async () => {
      for (const r of res.results) {
        if (r.status === 'rejected') await db.outbox.update(r.op_id, { status: 'rejected', error: r.error });
        else await db.outbox.delete(r.op_id);
      }
    });
    if (chunk.length < 50) return;
  }
}

async function pull() {
  let cursor = (await getMeta<number>('sync_cursor')) ?? 0;
  for (;;) {
    const page = await api<ChangesResponse>(`/changes?since=${cursor}&limit=200`);
    await db.transaction('rw', [...ALL_TABLES(), db.categories, db.meta], async () => {
      for (const change of page.changes) {
        const table = syncedTable(change.table);
        if (!table) continue;
        if (!change.row) {
          await table.delete(change.row_id as never);
          continue;
        }
        const parsed = ROW_SCHEMAS[change.table].safeParse(change.row);
        if (parsed.success) await table.put(parsed.data as never);
        else console.error(`Skipped invalid ${change.table} row ${change.row_id}`, parsed.error.issues);
      }
      // Re-apply anything still queued locally so a pull never hides an unsent change.
      const pending = await db.outbox.where('status').equals('pending').sortBy('created_at');
      for (const item of pending) await applyLocally(db, item.op);
      cursor = page.cursor;
      await setMeta('sync_cursor', cursor);
    });
    if (!page.has_more) return;
  }
}

/** Wire sync to app lifecycle: coming online, returning to the app. No polling (free-tier friendly). */
export function startSyncTriggers(): () => void {
  const onOnline = () => void syncNow();
  const onOffline = () => set({ state: 'offline' });
  const onVisible = () => {
    if (document.visibilityState === 'visible') void syncNow();
  };
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisible);
  if (!navigator.onLine) set({ state: 'offline' });
  return () => {
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
