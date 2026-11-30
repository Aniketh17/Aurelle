/**
 * Operation-level tests: every scenario runs through the shared planner (exactly as on the
 * phone and the server) and is then checked with the core financial engine.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { balance, peopleBalances, spendingByCategory, totalIncome, totalSpending, type Ledger } from '@aurelle/core';
import { Operation, type OpOf, type OperationType } from './ops.ts';
import { Rejection, iouIdForLine, merchantId, occurrenceStateId, planOp } from './planner.ts';
import { MemoryStore, samplePayload } from './testing.ts';

let db: MemoryStore;
let n = 0;
const uid = () => `01937a2b-${String(++n).padStart(4, '0')}-7000-8000-000000000000`;
const NOW = '2026-12-01T09:00:00.000Z';

async function run<T extends OperationType>(type: T, payload: OpOf<T>['payload']) {
  const op = Operation.parse({ op_id: uid(), client_time: NOW, type, payload });
  const muts = await planOp(op, db, NOW);
  db.apply(muts);
  return muts;
}
async function rejects<T extends OperationType>(type: T, payload: OpOf<T>['payload'], msg: RegExp) {
  const op = Operation.parse({ op_id: uid(), client_time: NOW, type, payload });
  await expect(planOp(op, db, NOW)).rejects.toThrow(msg);
  await expect(planOp(op, db, NOW)).rejects.toBeInstanceOf(Rejection);
}

const ledger = (): Ledger => ({
  txns: db.all('transactions'),
  lines: db.all('transaction_lines'),
  ious: db.all('ious'),
  settlements: db.all('settlements'),
});
const DEC = ['2026-12-01', '2026-12-31'] as const;

let bank: string;
let cash: string;
let rent: string;

beforeEach(async () => {
  db = new MemoryStore();
  for (const c of (await import('./categories.ts')).SYSTEM_CATEGORIES)
    db.apply([{ table: 'categories', row: { ...c, sort_order: 0, is_system: 1, archived_at: null, created_at: NOW, updated_at: NOW, deleted_at: null, version: 1 } } as never]);
  const p = samplePayload();
  await run('onboarding.complete', p);
  bank = p.accounts[0]!.id;
  cash = p.accounts[1]!.id;
  rent = p.schedules.find((s) => s.name === 'Rent')!.id;
});

const expense = (amount: number, lines: { cat?: string; person?: string; amount: number }[], extra: Partial<OpOf<'txn.record'>['payload']> = {}) => {
  const id = uid();
  return {
    id,
    payload: {
      txn: { id, account_id: bank, date: '2026-12-05', kind: 'expense' as const, amount_cents: -amount, description: null, refund_of_id: null },
      lines: lines.map((l) => ({ id: uid().replace(/^.{8}/, 'aaaaaaaa'), category_id: l.cat ?? null, person_id: l.person ?? null, amount_cents: l.amount })),
      merchant: null,
      new_people: [],
      occurrence: null,
      ...extra,
    },
  };
};

describe('onboarding baseline through the planner', () => {
  it('starts from the opening balances only', () => {
    expect(balance(ledger().txns, null, '2026-12-31')).toBe(128460 + 4000);
    expect(totalSpending(ledger(), ...DEC)).toBe(0);
  });
});

describe('expenses, merchants and splits', () => {
  it('records a simple expense and remembers the merchant’s category', async () => {
    const e = expense(8420, [{ cat: 'groceries', amount: 8420 }], { merchant: { id: merchantId('Pak’nSave')!, name: 'Pak’nSave' } });
    await run('txn.record', e.payload);
    expect(balance(ledger().txns, new Set([bank]), '2026-12-31')).toBe(128460 - 8420);
    expect(spendingByCategory(ledger(), ...DEC).get('groceries')).toBe(8420);
    expect(db.live('merchants')[0]).toMatchObject({ id: 'm-paknsave', default_category_id: 'groceries', default_account_id: bank });
  });

  it('a shared meal creates IOUs for friends, including a person added on the spot', async () => {
    const alex = uid();
    const e = expense(6000, [{ cat: 'eating-out', amount: 2000 }, { person: alex, amount: 2000 }, { person: 'sam', amount: 2000 }], {
      new_people: [{ id: alex, name: 'Alex' }, { id: 'sam', name: 'Sam' }],
    });
    await run('txn.record', e.payload);
    expect(totalSpending(ledger(), ...DEC)).toBe(2000);
    const pb = peopleBalances(db.all('ious'), db.all('settlements'));
    expect(pb.get(alex)!.owedToMe).toBe(2000);
    expect(db.live('people').map((p) => p.name).sort()).toEqual(['Alex', 'Sam']);
  });

  it('rejects unknown people, wrong totals, income categories and duplicates', async () => {
    await rejects('txn.record', expense(1000, [{ person: 'ghost', amount: 1000 }]).payload, /no longer exists/);
    await rejects('txn.record', expense(1000, [{ cat: 'groceries', amount: 900 }]).payload, /add up/);
    await rejects('txn.record', expense(1000, [{ cat: 'salary', amount: 1000 }]).payload, /income category/);
    const e = expense(1000, [{ cat: 'groceries', amount: 1000 }]);
    await run('txn.record', e.payload);
    await rejects('txn.record', e.payload, /already recorded/);
  });

  it('rejects a merchant id that does not match its name', async () => {
    await rejects('txn.record', expense(1000, [{ cat: 'groceries', amount: 1000 }], { merchant: { id: 'm-other', name: 'Pak’nSave' } }).payload, /does not match/);
  });
});

describe('bills: paying a scheduled obligation', () => {
  it('links the payment to the occurrence atomically and refuses paying it twice', async () => {
    const e = expense(29000, [{ cat: 'rent', amount: 29000 }], { occurrence: { schedule_id: rent, due_date: '2026-12-04' } });
    await run('txn.record', e.payload);
    const st = await db.get('occurrence_states', occurrenceStateId(rent, '2026-12-04'));
    expect(st).toMatchObject({ status: 'paid', transaction_id: e.id });
    expect(totalSpending(ledger(), ...DEC)).toBe(29000);

    const again = expense(29000, [{ cat: 'rent', amount: 29000 }], { occurrence: { schedule_id: rent, due_date: '2026-12-04' } });
    await rejects('txn.record', again.payload, /already marked paid/);
  });

  it('refuses dates that are not due dates and mismatched kinds', async () => {
    await rejects('txn.record', expense(29000, [{ cat: 'rent', amount: 29000 }], { occurrence: { schedule_id: rent, due_date: '2026-12-05' } }).payload, /not one of this bill/);
  });

  it('deleting the payment re-opens the bill; undo restores both', async () => {
    const e = expense(29000, [{ cat: 'rent', amount: 29000 }], { occurrence: { schedule_id: rent, due_date: '2026-12-04' } });
    await run('txn.record', e.payload);
    await run('txn.delete', { id: e.id });
    expect((await db.get('occurrence_states', occurrenceStateId(rent, '2026-12-04')))!.deleted_at).toBeTruthy();
    expect(totalSpending(ledger(), ...DEC)).toBe(0);
    await run('txn.restore', { id: e.id });
    expect((await db.get('occurrence_states', occurrenceStateId(rent, '2026-12-04')))!.deleted_at).toBeNull();
    expect(totalSpending(ledger(), ...DEC)).toBe(29000);
  });

  it('skip, unskip and a known bill amount', async () => {
    await run('occurrence.set', { schedule_id: rent, due_date: '2026-12-11', action: 'skip' });
    expect((await db.get('occurrence_states', occurrenceStateId(rent, '2026-12-11')))!.status).toBe('skipped');
    await run('occurrence.set', { schedule_id: rent, due_date: '2026-12-11', action: 'unskip' });
    expect((await db.get('occurrence_states', occurrenceStateId(rent, '2026-12-11')))!.deleted_at).toBeTruthy();
    await run('occurrence.set', { schedule_id: rent, due_date: '2026-12-18', action: 'set_amount', expected_amount_cents: 31000 });
    expect(await db.get('occurrence_states', occurrenceStateId(rent, '2026-12-18'))).toMatchObject({ status: 'pending', expected_amount_cents: 31000 });
  });
});

describe('friends & settlements', () => {
  let iouA: string;
  beforeEach(async () => {
    const e = expense(6000, [{ cat: 'eating-out', amount: 2000 }, { person: 'alex', amount: 2000 }, { person: 'alex', amount: 2000 }], { new_people: [{ id: 'alex', name: 'Alex' }] });
    await run('txn.record', e.payload);
    iouA = iouIdForLine(e.payload.lines[1]!.id);
  });

  it('a repayment is a reimbursement: balance up, income and spending unchanged', async () => {
    const before = balance(ledger().txns, null, '2026-12-31');
    await run('settle.record', { txn_id: uid(), account_id: bank, date: '2026-12-08', person_id: 'alex', direction: 'owed_to_me', allocations: [{ id: uid(), iou_id: iouA, amount_cents: 2000 }] });
    expect(balance(ledger().txns, null, '2026-12-31')).toBe(before + 2000);
    expect(totalIncome(ledger(), ...DEC)).toBe(0);
    expect(totalSpending(ledger(), ...DEC)).toBe(2000);
    expect(peopleBalances(db.all('ious'), db.all('settlements')).get('alex')!.owedToMe).toBe(2000);
  });

  it('refuses over-payment of a single debt', async () => {
    await rejects('settle.record', { txn_id: uid(), account_id: bank, date: '2026-12-08', person_id: 'alex', direction: 'owed_to_me', allocations: [{ id: uid(), iou_id: iouA, amount_cents: 2001 }] }, /more than Alex has outstanding/);
  });

  it('an expense with repayments can’t be edited or deleted until the repayment is removed', async () => {
    const pay = uid();
    await run('settle.record', { txn_id: pay, account_id: bank, date: '2026-12-08', person_id: 'alex', direction: 'owed_to_me', allocations: [{ id: uid(), iou_id: iouA, amount_cents: 500 }] });
    const meal = db.live('transactions').find((t) => t.kind === 'expense')!;
    await rejects('txn.delete', { id: meal.id }, /paid back/);
    await run('txn.delete', { id: pay });
    await run('txn.delete', { id: meal.id });
    expect(totalSpending(ledger(), ...DEC)).toBe(0);
    expect(peopleBalances(db.all('ious'), db.all('settlements')).get('alex')?.owedToMe ?? 0).toBe(0);
  });

  it('someone paid for me, then I paid them back', async () => {
    await run('iou.record', { iou: { id: 'sam-dinner', person_id: 'sam', amount_cents: 2500, date: '2026-12-06', description: 'Sam paid', category_id: 'eating-out' }, new_people: [{ id: 'sam', name: 'Sam' }] });
    expect(spendingByCategory(ledger(), ...DEC).get('eating-out')).toBe(2000 + 2500);
    const before = balance(ledger().txns, null, '2026-12-31');
    await run('settle.record', { txn_id: uid(), account_id: bank, date: '2026-12-09', person_id: 'sam', direction: 'i_owe', allocations: [{ id: uid(), iou_id: 'sam-dinner', amount_cents: 2500 }] });
    expect(balance(ledger().txns, null, '2026-12-31')).toBe(before - 2500);
    expect(totalSpending(ledger(), ...DEC)).toBe(4500);
    expect(peopleBalances(db.all('ious'), db.all('settlements')).get('sam')!.net).toBe(0);
  });

  it('writing off a debt makes the unpaid part my spending', async () => {
    await run('iou.write_off', { iou_id: iouA, date: '2026-12-20', category_id: 'eating-out' });
    expect(spendingByCategory(ledger(), ...DEC).get('eating-out')).toBe(4000);
    await rejects('iou.write_off', { iou_id: iouA, date: '2026-12-21', category_id: 'eating-out' }, /Already/);
  });
});

describe('editing transactions', () => {
  it('replaces lines and IOUs when unsettled', async () => {
    const e = expense(6000, [{ cat: 'eating-out', amount: 3000 }, { person: 'alex', amount: 3000 }], { new_people: [{ id: 'alex', name: 'Alex' }] });
    await run('txn.record', e.payload);
    await run('txn.update', {
      txn: { ...e.payload.txn, amount_cents: -6000 },
      lines: [{ id: uid(), category_id: 'eating-out', person_id: null, amount_cents: 6000 }],
      merchant: null,
      new_people: [],
    });
    expect(totalSpending(ledger(), ...DEC)).toBe(6000);
    expect(peopleBalances(db.all('ious'), db.all('settlements')).get('alex')?.owedToMe ?? 0).toBe(0);
    expect(db.live('transaction_lines')).toHaveLength(1);
  });

  it('can change the opening balance, but not delete it', async () => {
    const opening = db.live('transactions').find((t) => t.kind === 'opening_balance' && t.account_id === bank)!;
    await rejects('txn.delete', { id: opening.id }, /edited, but not deleted/);
    const { id, account_id, date, description, refund_of_id } = opening;
    await run('txn.update', {
      txn: { id, account_id, date, description, refund_of_id, kind: 'opening_balance', amount_cents: 130000 },
      lines: [],
      merchant: null,
      new_people: [],
    });
    expect(balance(ledger().txns, new Set([bank]), '2026-12-31')).toBe(130000);
  });
});

describe('refunds, income, transfers and balance checks', () => {
  it('refund linked to the purchase', async () => {
    const e = expense(12000, [{ cat: 'shopping', amount: 12000 }]);
    await run('txn.record', e.payload);
    const r = uid();
    await run('txn.record', {
      txn: { id: r, account_id: bank, date: '2026-12-10', kind: 'refund', amount_cents: 12000, description: null, refund_of_id: e.id },
      lines: [{ id: uid(), category_id: 'shopping', person_id: null, amount_cents: 12000 }],
      merchant: null,
      new_people: [],
      occurrence: null,
    });
    expect(spendingByCategory(ledger(), ...DEC).get('shopping')).toBe(0);
  });

  it('receiving expected pay marks the payday occurrence', async () => {
    const pay = db.live('schedules').find((s) => s.kind === 'income')!;
    const id = uid();
    await run('txn.record', {
      txn: { id, account_id: bank, date: '2026-12-10', kind: 'income', amount_cents: 115000, description: 'Salary', refund_of_id: null },
      lines: [{ id: uid(), category_id: 'salary', person_id: null, amount_cents: 115000 }],
      merchant: null,
      new_people: [],
      occurrence: { schedule_id: pay.id, due_date: '2026-12-10' },
    });
    expect(totalIncome(ledger(), ...DEC)).toBe(115000);
    expect((await db.get('occurrence_states', occurrenceStateId(pay.id, '2026-12-10')))!.status).toBe('paid');
  });

  it('a cash withdrawal moves money between accounts; deleting removes both legs', async () => {
    await run('transfer.record', { group_id: 'g1', out_id: 'out1', in_id: 'in1', from_account_id: bank, to_account_id: cash, amount_cents: 4000, date: '2026-12-02', description: null });
    expect(balance(ledger().txns, new Set([cash]), '2026-12-31')).toBe(8000);
    expect(balance(ledger().txns, null, '2026-12-31')).toBe(132460);
    expect(totalSpending(ledger(), ...DEC)).toBe(0);
    await run('txn.delete', { id: 'in1' });
    expect(balance(ledger().txns, new Set([bank]), '2026-12-31')).toBe(128460);
  });

  it('a balance check records the difference as a labelled adjustment', async () => {
    await run('balance.check', { id: 'bc1', account_id: bank, date: '2026-12-07', stated_balance_cents: 127000, computed_balance_cents: 128460, adjustment_txn_id: 'adj1' });
    expect(balance(ledger().txns, new Set([bank]), '2026-12-31')).toBe(127000);
    expect(totalSpending(ledger(), ...DEC)).toBe(0);
    expect((await db.get('transactions', 'adj1'))!.source).toBe('reconciliation');
    await rejects('balance.check', { id: 'bc2', account_id: bank, date: '2026-12-07', stated_balance_cents: 1, computed_balance_cents: 1, adjustment_txn_id: 'adj2' }, /no difference/);
  });
});

describe('budgets and planned purchases', () => {
  it('a budget change applies from its period on; earlier periods keep theirs', async () => {
    const { budgetsInForce } = await import('@aurelle/core');
    await run('budget.set', { category_id: 'groceries', amount_cents: 25000, period_type: 'fortnightly', effective_from: '2026-12-10' });
    const all = db.all('budgets');
    expect(budgetsInForce(all, { start: '2026-11-26', end: '2026-12-09' }).get('groceries')!.amount_cents).toBe(22000);
    expect(budgetsInForce(all, { start: '2026-12-10', end: '2026-12-23' }).get('groceries')!.amount_cents).toBe(25000);
    // Setting again for the same period updates in place; 0 removes it.
    await run('budget.set', { category_id: 'groceries', amount_cents: 0, period_type: 'fortnightly', effective_from: '2026-12-10' });
    expect(db.all('budgets').filter((b) => b.category_id === 'groceries')).toHaveLength(2);
    expect(budgetsInForce(db.all('budgets'), { start: '2026-12-10', end: '2026-12-23' }).has('groceries')).toBe(false);
  });

  it('refuses budgets on income categories', async () => {
    await rejects('budget.set', { category_id: 'salary', amount_cents: 100, period_type: 'fortnightly', effective_from: '2026-12-10' }, /spending categories/);
  });

  it('plans and completes a purchase', async () => {
    await run('planned.upsert', { id: 'p1', name: 'Headphones', amount_cents: 18000, date: '2026-12-08', category_id: 'shopping', status: 'planned' });
    await run('planned.upsert', { id: 'p1', name: 'Headphones', amount_cents: 18000, date: '2026-12-08', category_id: 'shopping', status: 'done' });
    expect((await db.get('planned_expenses', 'p1'))).toMatchObject({ status: 'done', version: 2 });
  });
});

describe('shopping: list → checkout (Phase 5 gate)', () => {
  async function setup() {
    const store = db.live('stores')[0]!.id;
    await run('product.upsert', { id: 'milk', name: 'Milk 2L', brand: null, barcode: '9414111000016', product_category: 'dairy', expense_category_id: 'groceries', unit: 'l', pack_qty: 2, pack_unit: 'l', external_source: null });
    await run('product.upsert', { id: 'soap', name: 'Dish soap', brand: null, barcode: null, product_category: 'household', expense_category_id: 'household', unit: 'each', pack_qty: null, pack_unit: null, external_source: null });
    await run('list.upsert', { id: 'L1', name: 'Weekly shop', store_id: store, budget_cents: 9000, status: 'active' });
    const item = (id: string, product: string | null, name: string, qty: number, unit: 'l' | 'each' | 'kg') =>
      run('list_item.upsert', { id, list_id: 'L1', product_id: product, name, quantity: qty, unit, priority: 'need', status: 'in_cart', expected_price_cents: null, actual_price_cents: null, source: 'manual' });
    await item('i1', 'milk', 'Milk 2L', 2, 'l');
    await item('i2', 'soap', 'Dish soap', 1, 'each');
    await item('i3', null, 'Bananas', 1, 'kg');
    return store;
  }
  const payload = (store: string, extra: Partial<OpOf<'checkout'>['payload']> = {}): OpOf<'checkout'>['payload'] => ({
    purchase_id: 'P1',
    txn_id: 'T1',
    list_id: 'L1',
    store_id: store,
    merchant: { id: merchantId('Pak’nSave')!, name: 'Pak’nSave' },
    account_id: bank,
    date: '2026-12-05',
    items: [
      { id: 'pi1', list_item_id: 'i1', product_id: 'milk', name: 'Milk 2L', quantity: 2, unit: 'l', line_total_cents: 450, category_id: 'groceries', price_observation_id: 'po1' },
      { id: 'pi2', list_item_id: 'i2', product_id: 'soap', name: 'Dish soap', quantity: 1, unit: 'each', line_total_cents: 399, category_id: 'household', price_observation_id: 'po2' },
      { id: 'pi3', list_item_id: 'i3', product_id: null, name: 'Bananas', quantity: 1, unit: 'kg', line_total_cents: 349, category_id: 'groceries', price_observation_id: null },
    ],
    adjustment_cents: 0,
    adjustment_category_id: null,
    total_cents: 1198,
    ...extra,
  });

  it('creates exactly one expense, split by category, and marks the list bought', async () => {
    const store = await setup();
    const before = db.live('transactions').length;
    await run('checkout', payload(store));
    const txns = db.live('transactions');
    expect(txns.length).toBe(before + 1);
    expect((await db.get('transactions', 'T1'))!).toMatchObject({ kind: 'expense', amount_cents: -1198, source: 'checkout' });
    const s = spendingByCategory(ledger(), ...DEC);
    expect(s.get('groceries')).toBe(450 + 349);
    expect(s.get('household')).toBe(399);
    expect(db.live('list_items').every((i) => i.status === 'bought')).toBe(true);
    expect(db.live('price_observations').map((p) => p.product_id).sort()).toEqual(['milk', 'soap']);
    expect(db.live('purchase_items')).toHaveLength(3);
  });

  it('a retried or repeated checkout can never record the shop twice', async () => {
    const store = await setup();
    await run('checkout', payload(store));
    await rejects('checkout', payload(store), /already recorded/);
    await rejects('checkout', payload(store, { purchase_id: 'P2', txn_id: 'T2' }), /already bought/);
    expect(db.live('transactions').filter((t) => t.source === 'checkout')).toHaveLength(1);
  });

  it('a bag fee or discount is folded in so the expense equals the receipt', async () => {
    const store = await setup();
    await run('checkout', payload(store, { adjustment_cents: -100, adjustment_category_id: null, total_cents: 1098 }));
    expect((await db.get('transactions', 'T1'))!.amount_cents).toBe(-1098);
    expect(totalSpending(ledger(), ...DEC)).toBe(1098);
  });

  it('rejects totals that don’t add up', async () => {
    const store = await setup();
    expect(() => Operation.parse({ op_id: uid(), client_time: NOW, type: 'checkout', payload: payload(store, { total_cents: 999 }) })).toThrow(/add up/);
  });

  it('barcodes are unique per product', async () => {
    await setup();
    await rejects('product.upsert', { id: 'milk2', name: 'Other', brand: null, barcode: '9414111000016', product_category: 'dairy', expense_category_id: 'groceries', unit: 'l', pack_qty: null, pack_unit: null, external_source: null }, /already belongs/);
  });
});

describe('inventory (Phase 6 gate): purchases and consumption update quantities correctly', async () => {
  const { lotsConsistent, planConsumption, stockOf, wasteCost } = await import('@aurelle/core');
  const lots = () => db.all('inventory_lots');
  const moves = () => db.all('inventory_movements');

  async function stockMilk() {
    db.apply([{ table: 'locations', row: { id: 'fridge', name: 'Fridge', icon: 'Refrigerator', sort_order: 1, created_at: NOW, updated_at: NOW, deleted_at: null, version: 1 } } as never]);
    await run('product.upsert', { id: 'milk', name: 'Milk', brand: null, barcode: null, product_category: 'dairy', expense_category_id: 'groceries', unit: 'l', pack_qty: 2, pack_unit: 'l', external_source: null });
    // A checkout that stocks the pantry: 2 × 2 L with different expiry dates.
    await run('checkout', {
      purchase_id: 'P1', txn_id: 'T1', list_id: null, store_id: null, merchant: null, account_id: bank, date: '2026-12-01',
      items: [
        { id: 'pi1', list_item_id: null, product_id: 'milk', name: 'Milk', quantity: 2, unit: 'l', line_total_cents: 450, category_id: 'groceries', price_observation_id: null, stock: { lot_id: 'lotA', movement_id: 'mA', location_id: 'fridge', expires_on: '2026-12-09' } },
        { id: 'pi2', list_item_id: null, product_id: 'milk', name: 'Milk', quantity: 2, unit: 'l', line_total_cents: 450, category_id: 'groceries', price_observation_id: null, stock: { lot_id: 'lotB', movement_id: 'mB', location_id: 'fridge', expires_on: '2026-12-04' } },
      ],
      adjustment_cents: 0, adjustment_category_id: null, total_cents: 900,
    });
  }

  it('a checkout puts exactly what was bought into the pantry (and records one expense)', async () => {
    await stockMilk();
    expect(stockOf(lots(), 'milk', 'l')).toBe(4);
    expect(db.live('transactions').filter((t) => t.source === 'checkout')).toHaveLength(1);
    expect(lotsConsistent(lots(), moves())).toEqual([]);
  });

  it('using some takes from the earliest-expiring lot first, across units', async () => {
    await stockMilk();
    const plan = planConsumption(lots(), 'milk', 2500, 'ml')!;
    expect(plan.map((a) => [a.lot_id, a.quantity])).toEqual([['lotB', 2], ['lotA', 0.5]]);
    await run('inventory.consume', { product_id: 'milk', reason: 'consume', date: '2026-12-03', allocations: plan.map((a, i) => ({ movement_id: `c${i}`, ...a })) });
    expect(stockOf(lots(), 'milk', 'l')).toBe(1.5);
    expect((await db.get('inventory_lots', 'lotB'))!.status).toBe('depleted');
    expect(lotsConsistent(lots(), moves())).toEqual([]);
  });

  it('refuses to take more than a lot holds', async () => {
    await stockMilk();
    await rejects('inventory.consume', { product_id: 'milk', reason: 'consume', date: '2026-12-03', allocations: [{ movement_id: 'x', lot_id: 'lotB', quantity: 2.5 }] }, /isn’t that much/);
  });

  it('discarding records waste cost; adjusting corrects a count — both audited', async () => {
    await stockMilk();
    await run('inventory.consume', { product_id: 'milk', reason: 'discard', date: '2026-12-05', allocations: [{ movement_id: 'd1', lot_id: 'lotB', quantity: 2 }] });
    expect((await db.get('inventory_lots', 'lotB'))!.status).toBe('discarded');
    expect(wasteCost(lots(), moves(), '2026-12-01', '2026-12-31')).toBe(450);
    await run('inventory.adjust', { lot_id: 'lotA', movement_id: 'adj1', quantity: 1.75, expires_on: '2026-12-10', location_id: 'fridge', date: '2026-12-06' });
    expect(stockOf(lots(), 'milk', 'l')).toBe(1.75);
    expect(lotsConsistent(lots(), moves())).toEqual([]);
  });

  it('manual add and low-stock threshold', async () => {
    await stockMilk();
    await run('inventory.add', { lot_id: 'lotC', movement_id: 'mC', product_id: 'milk', location_id: null, quantity: 1, unit: 'l', purchased_on: '2026-12-02', expires_on: null, cost_cents: null });
    await run('product.stock', { id: 'milk', low_stock_threshold: 1, default_location_id: 'fridge' });
    expect(stockOf(lots(), 'milk', 'l')).toBe(5);
    expect((await db.get('products', 'milk'))!.low_stock_threshold).toBe(1);
  });
});

describe('documents (Phase 7 gate): attaching never creates money; duplicates refused', () => {
  const sha = (c: string) => c.repeat(64);
  const create = (id: string, s = sha('a')) => run('document.create', { id, doc_type: 'receipt', mime: 'image/webp', byte_size: 180_000, sha256: s, captured_on: '2026-12-05' });

  it('attaching a receipt to an existing expense creates no new expense', async () => {
    const e = expense(8420, [{ cat: 'groceries', amount: 8420 }]);
    await run('txn.record', e.payload);
    const txnsBefore = db.live('transactions').length;
    const spentBefore = totalSpending(ledger(), ...DEC);
    await create('d1');
    await run('document.review', { id: 'd1', doc_type: 'receipt', merchant_text: 'Pak’nSave', doc_date: '2026-12-05', total_cents: 8420, gst_cents: 1098, extraction_json: null });
    await run('document.link', { id: 'd1', target_type: 'transaction', target_id: e.id });
    expect(db.live('transactions').length).toBe(txnsBefore);
    expect(totalSpending(ledger(), ...DEC)).toBe(spentBefore);
    expect((await db.get('documents', 'd1'))!.status).toBe('linked');
    // Linking twice is a no-op, not a second link.
    expect(await planOp(Operation.parse({ op_id: uid(), client_time: NOW, type: 'document.link', payload: { id: 'd1', target_type: 'transaction', target_id: e.id } }), db, NOW)).toEqual([]);
  });

  it('the same image can’t be filed twice', async () => {
    await create('d1');
    await rejects('document.create', { id: 'd2', doc_type: 'receipt', mime: 'image/webp', byte_size: 1, sha256: sha('a'), captured_on: '2026-12-05' }, /already filed/);
  });

  it('a bill can be attached to its scheduled occurrence', async () => {
    await create('d3', sha('b'));
    await run('document.link', { id: 'd3', target_type: 'occurrence', target_id: `${rent}:2026-12-04` });
    await rejects('document.link', { id: 'd3', target_type: 'occurrence', target_id: `${rent}:2026-12-05` }, /not one of this bill/);
  });

  it('learns receipt wording for products', async () => {
    await run('product.upsert', { id: 'paneer', name: 'Paneer', brand: null, barcode: null, product_category: 'dairy', expense_category_id: 'groceries', unit: 'g', pack_qty: 200, pack_unit: 'g', external_source: null });
    await run('alias.set', { alias_text: 'paneer  blk 200g', product_id: 'paneer' });
    expect(db.live('product_aliases')[0]).toMatchObject({ alias_text: 'PANEER BLK 200G', product_id: 'paneer' });
  });
});

describe('recipes', () => {
  const recipe = (extra: Partial<OpOf<'recipe.upsert'>['payload']> = {}): OpOf<'recipe.upsert'>['payload'] => ({
    id: 'r1', title: 'Toast', summary: null, servings: 1, minutes: 5, difficulty: 'easy',
    ingredients: [{ ingredient_id: 'bread', qty: 1, unit: 'each', optional: false }], steps: ['Toast it.'], ...extra,
  });

  it('saves your own recipe and refuses unknown ingredients', async () => {
    await run('recipe.upsert', recipe());
    expect(JSON.parse((await db.get('user_recipes', 'r1'))!.ingredients_json)[0].ingredient_id).toBe('bread');
    await rejects('recipe.upsert', recipe({ id: 'r2', ingredients: [{ ingredient_id: 'unicorn', qty: 1, unit: 'each', optional: false }] }), /Unknown ingredient/);
  });

  it('favourites toggle on and off', async () => {
    await run('recipe.favourite', { recipe_id: 'egg-fried-rice', favourite: true });
    expect(db.live('recipe_favourites').map((f) => f.id)).toEqual(['egg-fried-rice']);
    await run('recipe.favourite', { recipe_id: 'egg-fried-rice', favourite: false });
    expect(db.live('recipe_favourites')).toEqual([]);
  });

  it('maps a product to an ingredient explicitly', async () => {
    await run('product.upsert', { id: 'p1', name: 'House block', brand: null, barcode: null, product_category: 'dairy', expense_category_id: 'groceries', unit: 'g', pack_qty: null, pack_unit: null, external_source: null });
    await run('product.ingredient', { id: 'p1', ingredient_id: 'cheese' });
    expect((await db.get('products', 'p1'))!.ingredient_id).toBe('cheese');
  });
});

describe('categories, schedules and accounts', () => {
  it('creates and renames categories; built-ins keep their kind', async () => {
    await run('category.upsert', { id: 'pets', name: 'Pets', kind: 'expense', grp: 'lifestyle', icon: 'CircleDashed', color: 'clay' });
    await rejects('category.upsert', { id: 'pets2', name: 'pets', kind: 'expense', grp: 'lifestyle', icon: 'x', color: 'x' }, /already exists/);
    await rejects('category.upsert', { id: 'rent', name: 'Rent', kind: 'income', grp: 'income', icon: 'Home', color: 'rose' }, /can’t change/);
    await run('category.upsert', { id: 'eating-out', name: 'Dining', kind: 'expense', grp: 'lifestyle', icon: 'Utensils', color: 'clay' });
    expect((await db.get('categories', 'eating-out'))!.name).toBe('Dining');
  });

  it('edits and archives a bill', async () => {
    const s = (await db.get('schedules', rent))!;
    await run('schedule.upsert', { id: rent, name: 'Rent', kind: 'expense', amount_cents: 30000, amount_is_estimate: false, category_id: 'rent', account_id: bank, frequency: 'weekly', anchor_date: s.anchor_date, end_date: null });
    expect((await db.get('schedules', rent))!.amount_cents).toBe(30000);
    await run('schedule.archive', { id: rent });
    expect((await db.get('schedules', rent))!.active).toBe(0);
  });

  it('adds an account with its own opening balance', async () => {
    await run('account.create', { id: 'sav', name: 'Savings', type: 'savings', is_spendable: false, opening_balance_cents: 500000, opening_date: '2026-12-01', opening_txn_id: 'sav-open' });
    expect(balance(ledger().txns, new Set(['sav']), '2026-12-31')).toBe(500000);
    await run('account.update', { id: 'sav', archived: true });
    await rejects('transfer.record', { group_id: 'g', out_id: 'o', in_id: 'i', from_account_id: bank, to_account_id: 'sav', amount_cents: 1, date: '2026-12-02', description: null }, /archived/);
  });
});
