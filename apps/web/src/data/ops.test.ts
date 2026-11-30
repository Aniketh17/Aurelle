import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Sync needs a browser; here we only verify the local, offline half of the write path.
vi.mock('./sync.ts', () => ({ scheduleSync: vi.fn() }));

const { db } = await import('./db.ts');
const { submit, applyLocally } = await import('./ops.ts');

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('submit (local-first write path)', () => {
  it('applies the change locally and queues exactly one op, atomically', async () => {
    const opId = await submit('settings.patch', { display_name: 'Ari' });

    const settings = await db.settings.get('me');
    expect(settings?.display_name).toBe('Ari');
    expect(settings?.theme).toBe('system'); // untouched fields keep defaults

    const outbox = await db.outbox.toArray();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.op_id).toBe(opId);
    expect(outbox[0]!.status).toBe('pending');
    expect(outbox[0]!.op.type).toBe('settings.patch');
  });

  it('rejects invalid payloads before touching the database', async () => {
    // @ts-expect-error — deliberately invalid theme
    await expect(submit('settings.patch', { theme: 'neon' })).rejects.toThrow();
    expect(await db.outbox.count()).toBe(0);
    expect(await db.settings.count()).toBe(0);
  });

  it('gives every op a unique, time-ordered id', async () => {
    const a = await submit('settings.patch', { theme: 'dark' });
    const b = await submit('settings.patch', { theme: 'light' });
    expect(a).not.toBe(b);
    expect(a < b).toBe(true);
    expect((await db.settings.get('me'))?.theme).toBe('light');
  });

  it('completes onboarding locally: accounts, opening balances, schedules, budgets — once only', async () => {
    const { samplePayload } = await import('@aurelle/contracts/testing');
    await submit('onboarding.complete', samplePayload());
    expect(await db.accounts.count()).toBe(2);
    expect((await db.transactions.toArray()).map((t) => t.kind)).toEqual(['opening_balance', 'opening_balance']);
    expect(await db.schedules.count()).toBe(6);
    expect(await db.budgets.count()).toBe(5);
    expect((await db.settings.get('me'))?.onboarding_completed_at).toBeTruthy();

    await expect(submit('onboarding.complete', samplePayload())).rejects.toThrow('already completed');
    expect(await db.accounts.count()).toBe(2);
    expect(await db.outbox.count()).toBe(1);
  });

  it('re-applying queued ops on top of a pulled server row preserves unsent changes', async () => {
    await submit('settings.patch', { display_name: 'Ari' });
    // Simulate a pull that overwrites the row with older server state.
    const row = (await db.settings.get('me'))!;
    await db.settings.put({ ...row, display_name: 'Old name' });
    for (const item of await db.outbox.toArray()) await applyLocally(db, item.op);
    expect((await db.settings.get('me'))?.display_name).toBe('Ari');
  });
});
