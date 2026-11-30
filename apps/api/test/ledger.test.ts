/**
 * Every Phase 3 operation through the real API and real D1 (constraints, foreign keys,
 * batch atomicity), then the books are re-computed with the core engine from D1 rows.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { balance, peopleBalances, totalIncome, totalSpending } from '@aurelle/core';
import { iouIdForLine, merchantId } from '@aurelle/contracts';
import { samplePayload } from '@aurelle/contracts/testing';
import { makeClient, opEnvelope, resetDb, startHarness, type Harness } from './helpers.ts';

let h: Harness;
let c: ReturnType<typeof makeClient>;
let cookie: string;
const p = samplePayload();
const bank = p.accounts[0]!.id;
const cash = p.accounts[1]!.id;
const rent = p.schedules.find((s) => s.name === 'Rent')!.id;
const uuid = () => crypto.randomUUID();

beforeAll(async () => {
  h = await startHarness();
  c = makeClient(h.env);
  await resetDb(h.env.DB);
  cookie = await c.login();
  const r = await c.push([opEnvelope('onboarding.complete', p)], cookie);
  expect(r.results[0]!.status).toBe('applied');
}, 60_000);
afterAll(async () => h?.proxy.dispose());

const all = async (table: string) => (await h.env.DB.prepare(`SELECT * FROM ${table}`).all()).results as never[];
async function books() {
  return { txns: await all('transactions'), lines: await all('transaction_lines'), ious: await all('ious'), settlements: await all('settlements') };
}
async function ok(type: string, payload: unknown) {
  const res = await c.push([opEnvelope(type, payload)], cookie);
  expect(res.results[0], JSON.stringify(res.results[0])).toMatchObject({ status: 'applied' });
}

describe('a month of real life, end to end on D1', () => {
  const meal = uuid();
  const alexLine = uuid();
  const rentTxn = uuid();

  it('records a split dinner with a new friend and merchant memory', async () => {
    await ok('txn.record', {
      txn: { id: meal, account_id: bank, date: '2026-12-05', kind: 'expense', amount_cents: -6000, description: null, refund_of_id: null },
      lines: [
        { id: uuid(), category_id: 'eating-out', person_id: null, amount_cents: 2000 },
        { id: alexLine, category_id: null, person_id: 'alex', amount_cents: 2000 },
        { id: uuid(), category_id: null, person_id: 'jo', amount_cents: 2000 },
      ],
      merchant: { id: merchantId('Gochu')!, name: 'Gochu' },
      new_people: [{ id: 'alex', name: 'Alex' }, { id: 'jo', name: 'Jo' }],
      occurrence: null,
    });
  });

  it('pays rent against its scheduled occurrence, and refuses paying it twice', async () => {
    const pay = (id: string) => ({
      txn: { id, account_id: bank, date: '2026-12-04', kind: 'expense', amount_cents: -29000, description: 'Rent', refund_of_id: null },
      lines: [{ id: uuid(), category_id: 'rent', person_id: null, amount_cents: 29000 }],
      merchant: null,
      new_people: [],
      occurrence: { schedule_id: rent, due_date: '2026-12-04' },
    });
    await ok('txn.record', pay(rentTxn));
    const again = await c.push([opEnvelope('txn.record', pay(uuid()))], cookie);
    expect(again.results[0]).toMatchObject({ status: 'rejected', error: expect.stringMatching(/already marked paid/) });
  });

  it('withdraws cash, gets repaid, records that a friend paid, and checks the balance', async () => {
    await ok('transfer.record', { group_id: uuid(), out_id: uuid(), in_id: uuid(), from_account_id: bank, to_account_id: cash, amount_cents: 4000, date: '2026-12-06', description: null });
    await ok('settle.record', { txn_id: uuid(), account_id: bank, date: '2026-12-08', person_id: 'alex', direction: 'owed_to_me', allocations: [{ id: uuid(), iou_id: iouIdForLine(alexLine), amount_cents: 2000 }] });
    await ok('iou.record', { iou: { id: uuid(), person_id: 'sam', amount_cents: 2500, date: '2026-12-09', description: 'Lunch', category_id: 'eating-out' }, new_people: [{ id: 'sam', name: 'Sam' }] });
    await ok('occurrence.set', { schedule_id: rent, due_date: '2026-12-11', action: 'skip' });
    await ok('category.upsert', { id: 'pets', name: 'Pets', kind: 'expense', grp: 'lifestyle', icon: 'CircleDashed', color: 'clay' });
    await ok('account.create', { id: 'sav', name: 'Savings', type: 'savings', is_spendable: false, opening_balance_cents: 100000, opening_date: '2026-12-01', opening_txn_id: uuid() });

    // Bank: 1284.60 − 60 − 290 − 40 + 20 = 914.60. Stated 910.00 → −4.60 adjustment.
    const b = await books();
    const computed = balance(b.txns, new Set([bank]), '2026-12-31');
    expect(computed).toBe(91460);
    await ok('balance.check', { id: uuid(), account_id: bank, date: '2026-12-10', stated_balance_cents: 91000, computed_balance_cents: computed, adjustment_txn_id: uuid() });
  });

  it('the books add up exactly', async () => {
    const b = await books();
    expect(balance(b.txns, new Set([bank]), '2026-12-31')).toBe(91000);
    expect(balance(b.txns, new Set([cash]), '2026-12-31')).toBe(8000);
    expect(totalIncome(b, '2026-12-01', '2026-12-31')).toBe(0);
    // My spending: dinner share 20 + rent 290 + Sam's lunch for me 25.
    expect(totalSpending(b, '2026-12-01', '2026-12-31')).toBe(2000 + 29000 + 2500);
    const people = peopleBalances(b.ious, b.settlements);
    expect(people.get('alex')!.net).toBe(0);
    expect(people.get('jo')!.net).toBe(2000);
    expect(people.get('sam')!.net).toBe(-2500);
  });

  it('delete and undo round-trip through D1 and the change feed', async () => {
    await ok('txn.delete', { id: rentTxn });
    let b = await books();
    expect(totalSpending(b, '2026-12-01', '2026-12-31')).toBe(4500);
    await ok('txn.restore', { id: rentTxn });
    b = await books();
    expect(totalSpending(b, '2026-12-01', '2026-12-31')).toBe(33500);
    const feed = (await (await c.call('/api/changes?since=0&limit=500', { cookie })).json()) as { changes: { table: string }[] };
    const tables = new Set(feed.changes.map((x) => x.table));
    for (const t of ['transaction_lines', 'ious', 'settlements', 'occurrence_states', 'balance_checks', 'people', 'merchants']) expect(tables).toContain(t);
  });

  it('a shopping checkout writes one expense and every related row on D1, exactly once', async () => {
    await ok('product.upsert', { id: 'milk', name: 'Milk 2L', brand: null, barcode: '9414111000016', product_category: 'dairy', expense_category_id: 'groceries', unit: 'l', pack_qty: 2, pack_unit: 'l', external_source: null });
    await ok('list.upsert', { id: 'L1', name: 'Weekly', store_id: p.shopping.stores[0]!.id, budget_cents: 9000, status: 'active' });
    await ok('list_item.upsert', { id: 'li1', list_id: 'L1', product_id: 'milk', name: 'Milk 2L', quantity: 2, unit: 'l', priority: 'low', status: 'in_cart', expected_price_cents: 450, actual_price_cents: null, source: 'manual' });
    const checkout = {
      purchase_id: 'P1',
      txn_id: 'T-shop',
      list_id: 'L1',
      store_id: p.shopping.stores[0]!.id,
      merchant: { id: merchantId('Pak’nSave')!, name: 'Pak’nSave' },
      account_id: bank,
      date: '2026-12-12',
      items: [{ id: 'pi1', list_item_id: 'li1', product_id: 'milk', name: 'Milk 2L', quantity: 2, unit: 'l', line_total_cents: 450, category_id: 'groceries', price_observation_id: 'po1' }],
      adjustment_cents: 0,
      adjustment_category_id: null,
      total_cents: 450,
    };
    const before = ((await all('transactions')) as { id: string }[]).length;
    await ok('checkout', checkout);
    const again = await c.push([opEnvelope('checkout', checkout)], cookie);
    expect(again.results[0]!.status).toBe('rejected');
    expect(((await all('transactions')) as { id: string }[]).length).toBe(before + 1);
    expect(await all('purchases')).toHaveLength(1);
    expect(((await all('list_items')) as { status: string }[])[0]!.status).toBe('bought');
    expect(await all('price_observations')).toHaveLength(1);
  });

  it('refuses deleting an expense whose shares were repaid', async () => {
    const res = await c.push([opEnvelope('txn.delete', { id: meal })], cookie);
    expect(res.results[0]).toMatchObject({ status: 'rejected', error: expect.stringMatching(/paid back/) });
  });
});
