import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SYSTEM_CATEGORIES } from '@aurelle/contracts';
import { samplePayload } from '@aurelle/contracts/testing';
import { makeClient, maxSeq, opEnvelope, resetDb, startHarness, type Harness } from './helpers.ts';

let h: Harness;
let c: ReturnType<typeof makeClient>;
let cookie: string;

beforeAll(async () => {
  h = await startHarness();
  c = makeClient(h.env);
}, 60_000);
afterAll(async () => h?.proxy.dispose());
beforeEach(async () => {
  await resetDb(h.env.DB);
  cookie = await c.login();
});

const count = async (table: string) =>
  (await h.env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;

describe('system categories', () => {
  it('are seeded by migration exactly as defined in contracts', async () => {
    const { results } = await h.env.DB.prepare('SELECT id, name, kind, grp, icon, color FROM categories ORDER BY sort_order').all();
    expect(results).toEqual(SYSTEM_CATEGORIES.map(({ id, name, kind, grp, icon, color }) => ({ id, name, kind, grp, icon, color })));
  });

  it('are delivered to a fresh device through the change feed', async () => {
    const res = (await (await c.call('/api/changes?since=0&limit=500', { cookie })).json()) as { changes: { table: string }[] };
    expect(res.changes.filter((x) => x.table === 'categories')).toHaveLength(SYSTEM_CATEGORIES.length);
  });
});

describe('onboarding.complete', () => {
  it('creates the whole baseline atomically', async () => {
    const p = samplePayload();
    const before = await maxSeq(h.env.DB);
    const res = await c.push([opEnvelope('onboarding.complete', p)], cookie);
    expect(res.results[0]!.status).toBe('applied');

    expect(await count('accounts')).toBe(2);
    expect(await count('schedules')).toBe(6);
    expect(await count('budgets')).toBe(5);
    expect(await count('stores')).toBe(1);

    // Opening balances are actual transactions; nothing else is.
    const { results: txns } = await h.env.DB.prepare('SELECT kind, amount_cents FROM transactions ORDER BY amount_cents DESC').all();
    expect(txns).toEqual([
      { kind: 'opening_balance', amount_cents: 128460 },
      { kind: 'opening_balance', amount_cents: 4000 },
    ]);

    const s = await h.env.DB.prepare(
      "SELECT display_name, budget_period, emergency_buffer_cents, onboarding_completed_at FROM settings WHERE id='me'",
    ).first<Record<string, unknown>>();
    expect(s).toMatchObject({ display_name: 'Ari', budget_period: 'fortnightly', emergency_buffer_cents: 30000 });
    expect(s!.onboarding_completed_at).toBeTruthy();

    // Every created row is in the change feed for other devices.
    const changes = (await (await c.call(`/api/changes?since=${before}&limit=500`, { cookie })).json()) as {
      changes: { table: string }[];
    };
    const tables = changes.changes.map((x) => x.table);
    expect(tables.filter((t) => t === 'transactions')).toHaveLength(2);
    expect(tables).toContain('settings');
  });

  it('can only be completed once', async () => {
    await c.push([opEnvelope('onboarding.complete', samplePayload())], cookie);
    const second = await c.push([opEnvelope('onboarding.complete', samplePayload())], cookie);
    expect(second.results[0]).toMatchObject({ status: 'rejected', error: 'Setup was already completed.' });
    expect(await count('accounts')).toBe(2);
  });

  it('is idempotent when the same op is retried', async () => {
    const env = opEnvelope('onboarding.complete', samplePayload());
    await c.push([env], cookie);
    const again = await c.push([env], cookie);
    expect(again.results[0]!.status).toBe('duplicate');
    expect(await count('transactions')).toBe(2);
  });

  it('writes nothing when any part is invalid', async () => {
    const p = samplePayload();
    p.schedules[2]!.amount_cents = -5;
    const res = await c.push([opEnvelope('onboarding.complete', p)], cookie);
    expect(res.results[0]!.status).toBe('rejected');
    expect(await count('accounts')).toBe(0);
    expect(await count('schedules')).toBe(0);
  });

  it('rolls back everything if a database rule fails mid-batch', async () => {
    const p = samplePayload();
    // Same opening transaction id twice → PK violation on the second insert.
    p.accounts[1]!.opening_txn_id = p.accounts[0]!.opening_txn_id;
    const res = await c.push([opEnvelope('onboarding.complete', p)], cookie);
    expect(res.results[0]!.status).toBe('rejected');
    expect(await count('accounts')).toBe(0);
    expect(await count('transactions')).toBe(0);
    const s = await h.env.DB.prepare("SELECT onboarding_completed_at AS at FROM settings WHERE id='me'").first<{ at: string | null }>();
    expect(s?.at ?? null).toBeNull();
  });
});
