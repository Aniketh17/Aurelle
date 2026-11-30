import { describe, expect, it } from 'vitest';
import {
  adjustmentsTotal,
  allocateSettlement,
  balance,
  checkTransaction,
  iouOutstanding,
  myShare,
  peopleBalances,
  spendingByCategory,
  totalIncome,
  totalSpending,
  type LIou,
  type LLine,
  type LSettlement,
  type LTxn,
  type Ledger,
} from './ledger.ts';

const BANK = 'bank';
const CASH = 'cash';
const DEC = ['2026-12-01', '2026-12-31'] as const;

let seq = 0;
const id = (p: string) => `${p}${++seq}`;
const txn = (kind: LTxn['kind'], amount: number, date = '2026-12-05', account = BANK, extra: Partial<LTxn> = {}): LTxn => ({
  id: id('t'),
  account_id: account,
  date,
  kind,
  amount_cents: amount,
  ...extra,
});
const line = (t: LTxn, amount: number, cat: string | null, person: string | null = null): LLine => ({
  id: id('l'),
  transaction_id: t.id,
  category_id: cat,
  person_id: person,
  amount_cents: amount,
});

/** A fresh ledger with an opening balance of $1,500 (brief §2 example). */
function start(): Ledger & { txns: LTxn[]; lines: LLine[]; ious: LIou[]; settlements: LSettlement[] } {
  return { txns: [txn('opening_balance', 150000, '2026-12-01')], lines: [], ious: [], settlements: [] };
}

describe('the brief’s shared-meal example', () => {
  // I pay $60 for a shared meal. Two friends owe me $20 each.
  const L = start();
  const meal = txn('expense', -6000);
  L.txns.push(meal);
  const mine = line(meal, 2000, 'eating-out');
  const alex = line(meal, 2000, null, 'alex');
  const sam = line(meal, 2000, null, 'sam');
  L.lines.push(mine, alex, sam);
  L.ious.push(
    { id: 'i-alex', person_id: 'alex', direction: 'owed_to_me', amount_cents: 2000, date: meal.date, category_id: null, origin_line_id: alex.id },
    { id: 'i-sam', person_id: 'sam', direction: 'owed_to_me', amount_cents: 2000, date: meal.date, category_id: null, origin_line_id: sam.id },
  );

  it('is a consistent transaction', () => {
    expect(checkTransaction(meal, L.lines)).toBeNull();
  });

  it('bank balance decreases by $60', () => {
    expect(balance(L.txns, new Set([BANK]), '2026-12-31')).toBe(150000 - 6000);
  });

  it('my personal expense is $20', () => {
    expect(totalSpending(L, ...DEC)).toBe(2000);
    expect(spendingByCategory(L, ...DEC).get('eating-out')).toBe(2000);
    expect(myShare(meal, L.lines)).toBe(2000);
  });

  it('tracks what each person owes', () => {
    const p = peopleBalances(L.ious, L.settlements);
    expect(p.get('alex')).toEqual({ person_id: 'alex', owedToMe: 2000, iOwe: 0, net: 2000 });
    expect(p.get('sam')!.net).toBe(2000);
  });

  it('a reimbursement raises the balance but is not income and not negative spending', () => {
    const back = txn('reimbursement_received', 2000, '2026-12-08');
    L.txns.push(back);
    L.settlements.push({ id: 's1', iou_id: 'i-alex', transaction_id: back.id, amount_cents: 2000, date: back.date });
    expect(checkTransaction(back, L.lines)).toBeNull();
    expect(balance(L.txns, new Set([BANK]), '2026-12-31')).toBe(150000 - 6000 + 2000);
    expect(totalIncome(L, ...DEC)).toBe(0);
    expect(totalSpending(L, ...DEC)).toBe(2000);
    expect(iouOutstanding(L.ious[0]!, L.settlements)).toBe(0);
    expect(peopleBalances(L.ious, L.settlements).get('alex')!.net).toBe(0);
  });

  it('partial repayment leaves the rest outstanding', () => {
    const part = txn('reimbursement_received', 500, '2026-12-09');
    L.txns.push(part);
    L.settlements.push({ id: 's2', iou_id: 'i-sam', transaction_id: part.id, amount_cents: 500, date: part.date });
    expect(peopleBalances(L.ious, L.settlements).get('sam')!.owedToMe).toBe(1500);
  });
});

describe('when someone else paid for me (the reverse case)', () => {
  const L = start();
  // Sam paid $75 for three; my share is $25.
  L.ious.push({ id: 'i-owe', person_id: 'sam', direction: 'i_owe', amount_cents: 2500, date: '2026-12-06', category_id: 'eating-out' });

  it('my balance is unchanged but my spending includes my share', () => {
    expect(balance(L.txns, null, '2026-12-31')).toBe(150000);
    expect(spendingByCategory(L, ...DEC).get('eating-out')).toBe(2500);
    expect(peopleBalances(L.ious, L.settlements).get('sam')).toMatchObject({ iOwe: 2500, net: -2500 });
  });

  it('paying Sam back moves money but does not count as spending twice', () => {
    const pay = txn('settlement_paid', -2500, '2026-12-10');
    L.txns.push(pay);
    L.settlements.push({ id: 's', iou_id: 'i-owe', transaction_id: pay.id, amount_cents: 2500, date: pay.date });
    expect(checkTransaction(pay, L.lines)).toBeNull();
    expect(balance(L.txns, null, '2026-12-31')).toBe(150000 - 2500);
    expect(totalSpending(L, ...DEC)).toBe(2500);
    expect(peopleBalances(L.ious, L.settlements).get('sam')!.net).toBe(0);
  });
});

describe('refunds', () => {
  it('reduce spending in the refunded category and raise the balance; never income', () => {
    const L = start();
    const shoes = txn('expense', -12000, '2026-12-03');
    L.txns.push(shoes);
    L.lines.push(line(shoes, 12000, 'shopping'));
    const refund = txn('refund', 12000, '2026-12-10', BANK, { refund_of_id: shoes.id });
    L.txns.push(refund);
    L.lines.push(line(refund, 12000, 'shopping'));
    expect(checkTransaction(refund, L.lines)).toBeNull();
    expect(spendingByCategory(L, ...DEC).get('shopping')).toBe(0);
    expect(totalIncome(L, ...DEC)).toBe(0);
    expect(balance(L.txns, null, '2026-12-31')).toBe(150000);
  });

  it('a partial refund in a later month reduces that month’s spending', () => {
    const L = start();
    const t = txn('expense', -5000, '2026-12-20');
    L.txns.push(t);
    L.lines.push(line(t, 5000, 'shopping'));
    const r = txn('refund', 2000, '2027-01-04');
    L.txns.push(r);
    L.lines.push(line(r, 2000, 'shopping'));
    expect(totalSpending(L, ...DEC)).toBe(5000);
    expect(totalSpending(L, '2027-01-01', '2027-01-31')).toBe(-2000);
  });
});

describe('adjustments, transfers and income', () => {
  it('adjustments correct the balance but are neither spending nor income', () => {
    const L = start();
    const adj = txn('adjustment', -1250, '2026-12-15');
    L.txns.push(adj);
    expect(balance(L.txns, null, '2026-12-31')).toBe(148750);
    expect(totalSpending(L, ...DEC)).toBe(0);
    expect(totalIncome(L, ...DEC)).toBe(0);
    expect(adjustmentsTotal(L, ...DEC)).toBe(-1250);
  });

  it('a cash withdrawal (transfer) moves money between accounts without spending', () => {
    const L = start();
    L.txns.push(txn('transfer', -4000, '2026-12-02', BANK), txn('transfer', 4000, '2026-12-02', CASH));
    expect(balance(L.txns, new Set([BANK]), '2026-12-31')).toBe(146000);
    expect(balance(L.txns, new Set([CASH]), '2026-12-31')).toBe(4000);
    expect(balance(L.txns, new Set([BANK, CASH]), '2026-12-31')).toBe(150000);
    expect(totalSpending(L, ...DEC)).toBe(0);
  });

  it('income counts as income', () => {
    const L = start();
    const pay = txn('income', 115000, '2026-12-10');
    L.txns.push(pay);
    L.lines.push(line(pay, 115000, 'salary'));
    expect(totalIncome(L, ...DEC)).toBe(115000);
    expect(balance(L.txns, null, '2026-12-31')).toBe(265000);
  });

  it('respects the as-of date and ignores deleted transactions', () => {
    const L = start();
    L.txns.push(txn('expense', -1000, '2026-12-20'), txn('expense', -999, '2026-12-05', BANK, { deleted_at: 'x' }));
    expect(balance(L.txns, null, '2026-12-19')).toBe(150000);
    expect(balance(L.txns, null, '2026-12-20')).toBe(149000);
  });
});

describe('write-offs', () => {
  it('forgiving a debt turns the unpaid part into my spending on the write-off date', () => {
    const L = start();
    const t = txn('expense', -3000, '2026-12-02');
    L.txns.push(t);
    L.lines.push(line(t, 1000, 'eating-out'), line(t, 2000, null, 'jo'));
    L.ious.push({ id: 'j', person_id: 'jo', direction: 'owed_to_me', amount_cents: 2000, date: t.date, category_id: null });
    L.settlements.push({ id: 's', iou_id: 'j', transaction_id: null, amount_cents: 500, date: '2026-12-05' });
    L.ious[0] = { ...L.ious[0]!, written_off_on: '2026-12-20', write_off_category_id: 'eating-out' };
    expect(iouOutstanding(L.ious[0]!, L.settlements)).toBe(0);
    expect(spendingByCategory(L, ...DEC).get('eating-out')).toBe(1000 + 1500);
    expect(totalSpending(L, '2026-12-01', '2026-12-19')).toBe(1000);
  });
});

describe('checkTransaction', () => {
  it('enforces signs per kind', () => {
    expect(checkTransaction(txn('expense', 500), [])).toMatch(/negative/);
    expect(checkTransaction(txn('income', -500), [])).toMatch(/positive/);
    expect(checkTransaction(txn('reimbursement_received', -1), [])).toMatch(/positive/);
    expect(checkTransaction(txn('adjustment', 0), [])).toMatch(/zero/);
  });

  it('requires lines that add up exactly', () => {
    const t = txn('expense', -1000);
    expect(checkTransaction(t, [])).toMatch(/at least one line/);
    expect(checkTransaction(t, [line(t, 999, 'groceries')])).toMatch(/add up/);
    expect(checkTransaction(t, [line(t, 400, 'groceries'), line(t, 600, null, 'p')])).toBeNull();
  });

  it('rejects lines that are both or neither a category and a person', () => {
    const t = txn('expense', -1000);
    expect(checkTransaction(t, [line(t, 1000, 'groceries', 'p')])).toMatch(/either/);
    expect(checkTransaction(t, [line(t, 1000, null, null)])).toMatch(/either/);
  });

  it('does not allow splitting income or adding lines to transfers', () => {
    const inc = txn('income', 1000);
    expect(checkTransaction(inc, [line(inc, 1000, null, 'p')])).toMatch(/cannot be split/);
    const tr = txn('transfer', -1000);
    expect(checkTransaction(tr, [line(tr, 1000, 'groceries')])).toMatch(/no category lines/);
  });
});

describe('allocateSettlement', () => {
  const ious: LIou[] = [
    { id: 'b', person_id: 'p', direction: 'owed_to_me', amount_cents: 3000, date: '2026-12-05', category_id: null },
    { id: 'a', person_id: 'p', direction: 'owed_to_me', amount_cents: 2000, date: '2026-12-01', category_id: null },
    { id: 'x', person_id: 'q', direction: 'owed_to_me', amount_cents: 9999, date: '2026-12-01', category_id: null },
    { id: 'c', person_id: 'p', direction: 'i_owe', amount_cents: 700, date: '2026-12-01', category_id: 'other' },
  ];

  it('pays the oldest debts first, across several IOUs', () => {
    expect(allocateSettlement(ious, [], 'p', 'owed_to_me', 2500)).toEqual([
      { iou_id: 'a', amount_cents: 2000 },
      { iou_id: 'b', amount_cents: 500 },
    ]);
  });

  it('accounts for earlier settlements', () => {
    const s: LSettlement[] = [{ id: 's', iou_id: 'a', transaction_id: null, amount_cents: 2000, date: '2026-12-02' }];
    expect(allocateSettlement(ious, s, 'p', 'owed_to_me', 1000)).toEqual([{ iou_id: 'b', amount_cents: 1000 }]);
  });

  it('refuses over-payment and non-positive amounts', () => {
    expect(allocateSettlement(ious, [], 'p', 'owed_to_me', 5001)).toBeNull();
    expect(allocateSettlement(ious, [], 'p', 'owed_to_me', 0)).toBeNull();
    expect(allocateSettlement(ious, [], 'p', 'i_owe', 700)).toEqual([{ iou_id: 'c', amount_cents: 700 }]);
  });
});
