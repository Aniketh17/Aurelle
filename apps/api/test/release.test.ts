/**
 * Phase 10: backup round-trip and a security sweep of every API route.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { balance, totalSpending } from '@aurelle/core';
import { samplePayload } from '@aurelle/contracts/testing';
import { makeClient, opEnvelope, resetDb, startHarness, type Harness } from './helpers.ts';

let h: Harness;
let c: ReturnType<typeof makeClient>;
beforeAll(async () => {
  h = await startHarness();
  c = makeClient(h.env);
}, 60_000);
afterAll(async () => h?.proxy.dispose());

const books = async () => {
  const q = async (t: string) => (await h.env.DB.prepare(`SELECT * FROM ${t}`).all()).results as never[];
  return { txns: await q('transactions'), lines: await q('transaction_lines'), ious: await q('ious'), settlements: await q('settlements') };
};

describe('backup & restore', () => {
  it('exports everything and restores it into an empty AURELLE with identical books', async () => {
    await resetDb(h.env.DB);
    let cookie = await c.login();
    const p = samplePayload();
    await c.push([opEnvelope('onboarding.complete', p)], cookie);
    await c.push([opEnvelope('txn.record', {
      txn: { id: 'T1', account_id: p.accounts[0]!.id, date: '2026-12-05', kind: 'expense', amount_cents: -6000, description: null, refund_of_id: null },
      lines: [{ id: crypto.randomUUID(), category_id: 'eating-out', person_id: null, amount_cents: 2000 }, { id: crypto.randomUUID(), category_id: null, person_id: 'alex', amount_cents: 4000 }],
      merchant: null, new_people: [{ id: 'alex', name: 'Alex' }], occurrence: null,
    })], cookie);
    const before = await books();
    const res = await c.call('/api/backup/export', { cookie });
    expect(res.headers.get('Content-Disposition')).toMatch(/fintree-backup-\d{4}-\d{2}-\d{2}\.json/);
    const dump = (await res.json()) as { format: string; tables: Record<string, unknown[]> };
    expect(dump.format).toBe('aurelle-export');
    expect(dump.tables.transactions).toHaveLength(3);

    // Restore into a fresh database.
    await resetDb(h.env.DB);
    cookie = await c.login();
    const restored = await c.post('/api/backup/restore', dump, cookie);
    expect(restored.status).toBe(200);
    const after = await books();
    expect(balance(after.txns, null, '2026-12-31')).toBe(balance(before.txns, null, '2026-12-31'));
    expect(totalSpending(after, '2026-12-01', '2026-12-31')).toBe(2000);
    expect(after.ious).toHaveLength(1);

    // A second restore is refused — it would duplicate.
    expect((await c.post('/api/backup/restore', dump, cookie)).status).toBe(409);
  });

  it('rejects files that are not AURELLE backups, atomically', async () => {
    await resetDb(h.env.DB);
    const cookie = await c.login();
    expect((await c.post('/api/backup/restore', { hello: 'world' }, cookie)).status).toBe(400);
    const bad = { format: 'aurelle-export', tables: { accounts: [{ id: 'x', name: 'Broken' }] } };
    expect((await c.post('/api/backup/restore', bad, cookie)).status).toBe(400);
    const n = await h.env.DB.prepare('SELECT COUNT(*) AS n FROM accounts').first<{ n: number }>();
    expect(n?.n).toBe(0);
  });
});

describe('security sweep', () => {
  const protectedRoutes: [string, string][] = [
    ['GET', '/api/changes'],
    ['POST', '/api/ops'],
    ['GET', '/api/lookup/barcode/9414111000016'],
    ['GET', '/api/documents/x/file'],
    ['PUT', '/api/documents/x/file'],
    ['GET', '/api/backup/export'],
    ['POST', '/api/backup/restore'],
  ];

  it.each(protectedRoutes)('%s %s refuses anyone not signed in', async (method, path) => {
    const res = await c.call(path, { method, headers: method === 'GET' ? {} : { 'X-Aurelle': '1', 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : '{}' });
    expect(res.status).toBe(401);
  });

  it('only health and sign-in are public, and API responses are never cached or framed', async () => {
    const res = await c.call('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    const health = JSON.stringify(await res.json());
    expect(health).not.toMatch(/password|username|aurelle_device/i);
  });

  it('every write needs the CSRF header even when signed in', async () => {
    await resetDb(h.env.DB);
    const cookie = await c.login();
    for (const path of ['/api/ops', '/api/backup/restore', '/api/auth/logout']) {
      const res = await c.call(path, { method: 'POST', cookie, body: '{}', headers: { 'Content-Type': 'application/json' } });
      expect(res.status, path).toBe(403);
    }
  });
});
