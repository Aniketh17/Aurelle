/**
 * Integration tests: the real Hono app against a real (in-memory) local D1 via wrangler's
 * platform proxy, with the actual migration files applied.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CREDS, MIGRATIONS, makeClient, maxSeq, opEnvelope, resetDb, startHarness, type Harness } from './helpers.ts';

let h: Harness;
let c: ReturnType<typeof makeClient>;
let base = 0;

const op = (payload: Record<string, unknown>, id?: string) => opEnvelope('settings.patch', payload, id);

beforeAll(async () => {
  h = await startHarness();
  c = makeClient(h.env);
}, 60_000);

afterAll(async () => {
  await h?.proxy.dispose();
});

beforeEach(async () => {
  await resetDb(h.env.DB);
  base = await maxSeq(h.env.DB);
});

describe('health', () => {
  it('reports a working database with every migration applied', async () => {
    const res = await c.call('/api/health');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; db: { migrations: string[] } };
    expect(body.ok).toBe(true);
    expect(body.db.migrations).toEqual(MIGRATIONS);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('returns JSON 404 for unknown endpoints', async () => {
    const res = await c.call('/api/nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: 'not_found', message: 'No such endpoint.' } });
  });
});

describe('sign-in', () => {
  it('starts signed out', async () => {
    expect(await (await c.call('/api/auth/status')).json()).toEqual({ authenticated: false });
  });

  it('rejects wrong credentials without creating a device', async () => {
    const res = await c.post('/api/auth/login', { username: 'me', password: 'nope' });
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('invalid_credentials');
    const n = await h.env.DB.prepare('SELECT COUNT(*) AS n FROM devices').first<{ n: number }>();
    expect(n?.n).toBe(0);
  });

  it('signs in once and stays signed in; stores only a hash of the token', async () => {
    const cookie = await c.login();
    expect(await (await c.call('/api/auth/status', { cookie })).json()).toEqual({ authenticated: true });
    const token = cookie.split('=')[1]!;
    const row = await h.env.DB.prepare('SELECT id, label FROM devices').first<{ id: string; label: string }>();
    expect(row?.label).toBe('Test iPhone');
    expect(row?.id).not.toContain(token);
    expect(row?.id).toMatch(/^[0-9a-f]{64}$/);
  });

  it('signs out and the old cookie stops working', async () => {
    const cookie = await c.login();
    expect((await c.post('/api/auth/logout', {}, cookie)).status).toBe(200);
    expect(await (await c.call('/api/auth/status', { cookie })).json()).toEqual({ authenticated: false });
  });

  it('rate-limits repeated attempts', async () => {
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await c.post('/api/auth/login', { username: 'me', password: `bad${i}` })).status;
    expect(last).toBe(429);
    expect((await c.post('/api/auth/login', CREDS)).status).toBe(429);
  });

  it('refuses to work when credentials are not configured', async () => {
    const saved = h.env.AURELLE_PASSWORD;
    h.env.AURELLE_PASSWORD = undefined;
    try {
      const res = await c.post('/api/auth/login', CREDS);
      expect(res.status).toBe(500);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe('not_configured');
    } finally {
      h.env.AURELLE_PASSWORD = saved;
    }
  });
});

describe('CSRF defences', () => {
  it('requires the X-Aurelle header on writes', async () => {
    expect((await c.post('/api/auth/login', CREDS, undefined, {})).status).toBe(403);
  });

  it('rejects foreign origins', async () => {
    const res = await c.post('/api/auth/login', CREDS, undefined, { 'X-Aurelle': '1', Origin: 'https://evil.example' });
    expect(res.status).toBe(403);
  });
});

describe('ops & sync', () => {
  it('requires sign-in', async () => {
    expect((await c.post('/api/ops', { ops: [op({ theme: 'dark' })] })).status).toBe(401);
    expect((await c.call('/api/changes')).status).toBe(401);
  });

  it('applies an op, is idempotent on retry, and exposes the change', async () => {
    const cookie = await c.login();
    const first = op({ display_name: 'Ari', theme: 'dark' });

    expect(await c.push([first], cookie)).toEqual({ results: [{ op_id: first.op_id, status: 'applied' }] });
    expect(await c.push([first], cookie)).toEqual({ results: [{ op_id: first.op_id, status: 'duplicate' }] });

    const settings = await h.env.DB.prepare("SELECT display_name, theme FROM settings WHERE id='me'").first();
    expect(settings).toEqual({ display_name: 'Ari', theme: 'dark' });
    const applied = await h.env.DB.prepare('SELECT COUNT(*) AS n FROM sync_ops').first<{ n: number }>();
    expect(applied?.n).toBe(1);

    const changes = (await (await c.call(`/api/changes?since=${base}`, { cookie })).json()) as {
      cursor: number;
      changes: { table: string; row: { display_name: string } }[];
      has_more: boolean;
    };
    expect(changes.cursor).toBe(base + 1);
    expect(changes.has_more).toBe(false);
    expect(changes.changes).toHaveLength(1);
    expect(changes.changes[0]!.table).toBe('settings');
    expect(changes.changes[0]!.row.display_name).toBe('Ari');

    const none = (await (await c.call(`/api/changes?since=${changes.cursor}`, { cookie })).json()) as { changes: unknown[] };
    expect(none.changes).toEqual([]);
  });

  it('only patches the fields sent, mapping booleans to flags', async () => {
    const cookie = await c.login();
    await c.push([op({ display_name: 'Ari' })], cookie);
    await c.push([op({ theme: 'light', warnings_enabled: false, emergency_buffer_cents: 30000 })], cookie);
    const row = await h.env.DB.prepare("SELECT display_name, theme, warnings_enabled, emergency_buffer_cents FROM settings WHERE id='me'").first();
    expect(row).toEqual({ display_name: 'Ari', theme: 'light', warnings_enabled: 0, emergency_buffer_cents: 30000 });
  });

  it('rejects invalid ops individually without blocking valid ones', async () => {
    const cookie = await c.login();
    const res = await c.push([op({ theme: 'neon' }), op({ theme: 'dark' })], cookie);
    expect(res.results.map((r) => r.status)).toEqual(['rejected', 'applied']);
  });

  it('paginates the change feed and collapses repeated rows', async () => {
    const cookie = await c.login();
    for (const t of ['dark', 'light', 'system'] as const) await c.push([op({ theme: t })], cookie);
    const page1 = (await (await c.call(`/api/changes?since=${base}&limit=2`, { cookie })).json()) as {
      cursor: number;
      changes: unknown[];
      has_more: boolean;
    };
    expect(page1.has_more).toBe(true);
    expect(page1.cursor).toBe(base + 2);
    expect(page1.changes).toHaveLength(1); // two entries for the same row → one change
    const page2 = (await (await c.call(`/api/changes?since=${page1.cursor}&limit=2`, { cookie })).json()) as {
      has_more: boolean;
      changes: { row: { theme: string } }[];
    };
    expect(page2.has_more).toBe(false);
    expect(page2.changes[0]!.row.theme).toBe('system');
  });
});
