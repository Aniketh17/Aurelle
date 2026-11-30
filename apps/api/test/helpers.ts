import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { getPlatformProxy, unstable_splitSqlQuery, type PlatformProxy } from 'wrangler';
import app from '../src/index.ts';
import type { Env } from '../src/env.ts';

export const ROOT = join(import.meta.dirname, '..');
export const BASE = 'http://localhost:8787';
export const CREDS = { username: 'me', password: 'correct horse battery staple' };

export interface Harness {
  proxy: PlatformProxy<Env>;
  env: Env;
}

export async function startHarness(): Promise<Harness> {
  mkdirSync(join(ROOT, '../web/dist'), { recursive: true });
  const proxy = await getPlatformProxy<Env>({ configPath: join(ROOT, 'wrangler.jsonc'), persist: false });
  const env: Env = {
    ...proxy.env,
    AURELLE_USERNAME: CREDS.username,
    AURELLE_PASSWORD: CREDS.password,
    APP_ORIGINS: 'http://localhost:5173,http://localhost:8787',
  };
  return { proxy, env };
}

export const MIGRATIONS = readdirSync(join(ROOT, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort();

/** Drop everything and apply the real migration files, as `wrangler d1 migrations apply` would. */
export async function resetDb(db: D1Database) {
  const { results } = await db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'")
    .all<{ name: string }>();
  // D1 ignores PRAGMA foreign_keys; drop referencing tables first by retrying until all are gone.
  let remaining = results.map((r) => r.name);
  for (let pass = 0; remaining.length && pass < 10; pass++) {
    const next: string[] = [];
    for (const name of remaining) {
      try {
        await db.prepare(`DROP TABLE IF EXISTS "${name}"`).run();
      } catch {
        next.push(name);
      }
    }
    remaining = next;
  }
  if (remaining.length) throw new Error(`could not drop: ${remaining.join(', ')}`);
  await db.prepare('CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TEXT)').run();
  for (const file of MIGRATIONS) {
    const sql = readFileSync(join(ROOT, 'migrations', file), 'utf8');
    for (const stmt of unstable_splitSqlQuery(sql)) await db.prepare(stmt).run();
    await db.prepare('INSERT INTO d1_migrations (name, applied_at) VALUES (?, ?)').bind(file, new Date().toISOString()).run();
  }
}

export function makeClient(env: Env) {
  function call(path: string, init: RequestInit & { cookie?: string } = {}) {
    const headers = new Headers(init.headers);
    if (init.cookie) headers.set('Cookie', init.cookie);
    if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    return app.fetch(new Request(BASE + path, { ...init, headers }), env);
  }
  const post = (path: string, body: unknown, cookie?: string, extra: Record<string, string> = { 'X-Aurelle': '1' }) =>
    call(path, { method: 'POST', body: JSON.stringify(body), headers: extra, cookie });

  async function login(): Promise<string> {
    const res = await post('/api/auth/login', { ...CREDS, device_label: 'Test iPhone' });
    expect(res.status).toBe(200);
    const setCookie = res.headers.get('Set-Cookie') ?? '';
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Strict/i);
    return setCookie.split(';')[0]!;
  }

  async function push(ops: unknown[], cookie: string) {
    return (await (await post('/api/ops', { ops }, cookie)).json()) as { results: { op_id: string; status: string; error?: string }[] };
  }

  return { call, post, login, push };
}

export const opEnvelope = (type: string, payload: unknown, op_id: string = crypto.randomUUID()) => ({
  op_id,
  client_time: new Date().toISOString(),
  type,
  payload,
});

export async function maxSeq(db: D1Database): Promise<number> {
  return (await db.prepare('SELECT COALESCE(MAX(seq), 0) AS s FROM change_log').first<{ s: number }>())!.s;
}
