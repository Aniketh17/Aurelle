import { describe, expect, it } from 'vitest';
import { matchReceipt, parseReceipt, parseReceiptDate } from './receipts.ts';

/** A typical NZ supermarket till receipt, as OCR might return it (noise included). */
const RECEIPT = `
PAK'nSAVE
Royal Oak
TAX INVOICE GST No. 123-456-789
BANANAS KG            3.49
ANCHOR BLUE MILK 2L   4.50
PANEER BLK 200G       6.99
2 @ 1.25 LEMONS       2.50
BAG FEE               0.20
SUBTOTAL             17.68
TOTAL               $17.68
EFTPOS              17.68
GST INCLUDED          2.31
28/11/2026 14:32 TID 0042
THANK YOU
`;

describe('parseReceipt', () => {
  const r = parseReceipt(RECEIPT, { today: '2026-12-01', knownMerchants: ['Pak’nSave', 'Woolworths'] });

  it('finds merchant, date, total and GST', () => {
    expect(r.merchant).toBe('Pak’nSave');
    expect(r.date).toBe('2026-11-28');
    expect(r.total).toBe(1768);
    expect(r.gst).toBe(231);
  });

  it('extracts item lines and skips totals/payment/GST lines', () => {
    expect(r.lines.map((l) => [l.name, l.cents])).toEqual([
      ['BANANAS KG', 349],
      ['ANCHOR BLUE MILK 2L', 450],
      ['PANEER BLK 200G', 699],
      ['LEMONS', 250],
      ['BAG FEE', 20],
    ]);
    expect(r.lines.find((l) => l.name === 'LEMONS')!.quantity).toBe(2);
  });

  it('is confident when the lines add up to the total', () => {
    expect(r.linesTotal).toBe(1768);
    expect(r.confidence).toBeGreaterThanOrEqual(0.99);
  });

  it('degrades gracefully on poor OCR', () => {
    const bad = parseReceipt('blurry\n#$%^\nT0TAL 1O.OO', { today: '2026-12-01' });
    expect(bad.total).toBeNull();
    expect(bad.confidence).toBeLessThan(0.5);
  });

  it('handles discounts as negative lines', () => {
    const d = parseReceipt('Woolworths\nCHEESE 500G 9.00\nSAVE CHEESE -2.00\nTOTAL 7.00\n01/12/2026', { today: '2026-12-01', knownMerchants: ['Woolworths'] });
    expect(d.total).toBe(700);
  });
});

describe('parseReceiptDate', () => {
  it('reads NZ day-first and written dates, preferring plausible ones', () => {
    expect(parseReceiptDate('Date 05/12/26', '2026-12-10')).toBe('2026-12-05');
    expect(parseReceiptDate('2 Dec 2026', '2026-12-10')).toBe('2026-12-02');
    expect(parseReceiptDate('2026-11-30')).toBe('2026-11-30');
    expect(parseReceiptDate('31/02/2026')).toBeNull();
    expect(parseReceiptDate('exp 01/01/2030 bought 01/12/2026', '2026-12-05')).toBe('2026-12-01');
  });
});

describe('matchReceipt', () => {
  const txns = [
    { id: 'a', date: '2026-11-28', amount_cents: -1768, kind: 'expense', merchantName: 'Pak’nSave' },
    { id: 'b', date: '2026-11-20', amount_cents: -1768, kind: 'expense', merchantName: 'Pak’nSave' },
    { id: 'c', date: '2026-11-29', amount_cents: -1790, kind: 'expense', merchantName: 'Other' },
    { id: 'd', date: '2026-11-28', amount_cents: 1768, kind: 'income', merchantName: null },
  ];

  it('finds the existing expense (same total, close date, same shop) first', () => {
    const m = matchReceipt({ total: 1768, date: '2026-11-28', merchant: 'Pak’nSave' }, txns);
    expect(m.map((x) => x.id)).toEqual(['a', 'c']);
  });

  it('never offers an already-linked transaction', () => {
    expect(matchReceipt({ total: 1768, date: '2026-11-28', merchant: 'Pak’nSave' }, txns, new Set(['a'])).map((x) => x.id)).toEqual(['c']);
  });

  it('needs a total', () => {
    expect(matchReceipt({ total: null, date: '2026-11-28', merchant: null }, txns)).toEqual([]);
  });
});
