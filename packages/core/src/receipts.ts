/**
 * Receipt understanding (Phase 7) — deterministic, no AI. Turns OCR text into SUGGESTIONS
 * (merchant, date, total, GST, line items) that the user always reviews (brief §4E).
 * Tuned for NZ till receipts: GST-inclusive prices, dd/mm/yyyy dates, "TOTAL"/"BALANCE DUE"/"EFTPOS".
 */
import { daysBetween, isCalendarDate, type CalendarDate } from './dates.ts';
import type { Cents } from './money.ts';

export interface ParsedLine {
  raw: string;
  name: string;
  quantity: number | null;
  cents: Cents;
}

export interface ParsedReceipt {
  merchant: string | null;
  date: CalendarDate | null;
  total: Cents | null;
  gst: Cents | null;
  lines: ParsedLine[];
  /** Σ line prices — compare with total to judge extraction quality. */
  linesTotal: Cents;
  /** 0..1 — how confident the parser is overall (shown as "check these" hints). */
  confidence: number;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const PRICE_AT_END = /(-?)\$?\s?(\d{1,4}(?:,\d{3})*[.,]\d{2})\s*(?:-|cr)?\s*[a-z]?$/i;
const SKIP = /(sub\s*-?\s*total|^total|total\s*$|balance|gst|tax|change|eftpos|visa|mastercard|credit|debit|cash|rounding|tendered|card|savings?|you saved|approved|auth|ref\b|tid\b|mid\b|terminal|account|purchase\b|thank)/i;
const TOTAL_LABEL = /(balance\s*due|amount\s*due|^\s*total\b|total\s*(nzd|\$)?\s*[:\-]?\s*\$?\d|eftpos|grand\s*total|to\s*pay)/i;

function toCents(s: string, negative = false): Cents {
  const n = Math.round(Number(s.replace(/,(?=\d{3})/g, '').replace(',', '.')) * 100);
  return negative ? -n : n;
}

export function parseReceiptDate(text: string, today?: CalendarDate): CalendarDate | null {
  const candidates: CalendarDate[] = [];
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = (y: number) => (y < 100 ? 2000 + y : y);
  for (const m of text.matchAll(/\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})\b/g)) {
    const d = `${year(Number(m[3]))}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`; // NZ: day first
    if (isCalendarDate(d)) candidates.push(d);
  }
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) {
    const d = `${m[1]}-${m[2]}-${m[3]}`;
    if (isCalendarDate(d)) candidates.push(d);
  }
  for (const m of text.matchAll(/\b(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{2,4})\b/gi)) {
    const mo = MONTHS[m[2]!.toLowerCase()];
    if (!mo) continue;
    const d = `${year(Number(m[3]))}-${pad(mo)}-${pad(Number(m[1]))}`;
    if (isCalendarDate(d)) candidates.push(d);
  }
  if (!candidates.length) return null;
  // Prefer a plausible date: not in the future and within ~2 years.
  const plausible = today ? candidates.filter((d) => d <= today && daysBetween(d, today) < 730) : candidates;
  return (plausible[0] ?? candidates[0])!;
}

export function parseReceipt(text: string, opts: { today?: CalendarDate; knownMerchants?: readonly string[] } = {}): ParsedReceipt {
  const rows = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 1);

  // Merchant: a known name anywhere near the top, else the first wordy line.
  let merchant: string | null = null;
  const top = rows.slice(0, 8).join(' ').toLowerCase().replace(/['’]/g, '');
  for (const k of opts.knownMerchants ?? []) {
    if (top.includes(k.toLowerCase().replace(/['’]/g, ''))) {
      merchant = k;
      break;
    }
  }
  merchant ??= rows.slice(0, 5).find((l) => /[a-z]{3,}/i.test(l) && !/\d{3,}/.test(l) && !/(tax invoice|gst|receipt|welcome)/i.test(l)) ?? null;

  // Total: prefer explicit total labels, else the largest amount in the bottom half.
  let total: Cents | null = null;
  for (const l of rows) {
    if (!TOTAL_LABEL.test(l) || /sub\s*-?\s*total/i.test(l) || /gst/i.test(l)) continue;
    const m = /\$?\s?(\d{1,4}(?:,\d{3})*[.,]\d{2})/.exec(l.slice(l.search(/\d/) >= 0 ? 0 : 0));
    const all = [...l.matchAll(/(\d{1,4}(?:,\d{3})*[.,]\d{2})/g)].map((x) => toCents(x[1]!));
    if (m && all.length) total = Math.max(total ?? 0, ...all);
  }

  let gst: Cents | null = null;
  for (const l of rows) {
    if (!/gst/i.test(l)) continue;
    const all = [...l.matchAll(/(\d{1,4}(?:,\d{3})*[.,]\d{2})/g)].map((x) => toCents(x[1]!));
    if (all.length) gst = all[all.length - 1]!;
  }

  const lines: ParsedLine[] = [];
  for (const l of rows) {
    if (SKIP.test(l)) continue;
    const m = PRICE_AT_END.exec(l);
    if (!m) continue;
    let name = l.slice(0, m.index).trim().replace(/[.\-–:]+$/, '').trim();
    if (!/[a-z]{2,}/i.test(name)) continue;
    let quantity: number | null = null;
    const q = /^(\d+(?:\.\d+)?)\s*[x@×]\s*(?:\$?\d+[.,]\d{2}\s+)?/i.exec(name) ?? /\s(\d+(?:\.\d+)?)\s*(?:@|x)\s*\$?\d+[.,]\d{2}$/i.exec(name);
    if (q) {
      quantity = Number(q[1]);
      name = name.replace(q[0], ' ').replace(/\s*@\s*\$?\d+[.,]\d{2}$/, '').trim();
    }
    const negative = m[1] === '-' || /(-|cr)\s*[a-z]?$/i.test(l.slice(m.index + m[0].length - 3));
    lines.push({ raw: l, name: name.replace(/\s{2,}/g, ' '), quantity, cents: toCents(m[2]!, negative) });
  }
  const linesTotal = lines.reduce((s, x) => s + x.cents, 0);
  if (total === null && lines.length) total = linesTotal;

  let confidence = 0;
  if (merchant) confidence += 0.2;
  const date = parseReceiptDate(text, opts.today);
  if (date) confidence += 0.2;
  if (total !== null) confidence += 0.3;
  if (total !== null && lines.length && Math.abs(linesTotal - total) <= Math.max(10, total * 0.02)) confidence += 0.3;

  return { merchant, date, total, gst, lines, linesTotal, confidence };
}

/* ------------------------------------------------------------------ */
/* Matching a document to an existing transaction (no duplicates)     */
/* ------------------------------------------------------------------ */

export interface MatchCandidate {
  id: string;
  date: CalendarDate;
  amount_cents: Cents;
  kind: string;
  merchantName: string | null;
  deleted_at?: string | null;
}

/**
 * Existing expenses that are probably this receipt: same total within 50c, within 3 days,
 * ranked by date distance and merchant similarity. The UI offers "Attach" before "Create new".
 */
export function matchReceipt(doc: { total: Cents | null; date: CalendarDate | null; merchant: string | null }, txns: readonly MatchCandidate[], linkedTxnIds: ReadonlySet<string> = new Set()): MatchCandidate[] {
  if (doc.total === null) return [];
  const norm = (s: string | null) => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return txns
    .filter((t) => !t.deleted_at && t.kind === 'expense' && !linkedTxnIds.has(t.id))
    .filter((t) => Math.abs(-t.amount_cents - doc.total!) <= 50)
    .filter((t) => !doc.date || Math.abs(daysBetween(doc.date, t.date)) <= 3)
    .map((t) => {
      const sameMerchant = doc.merchant && t.merchantName && (norm(t.merchantName).includes(norm(doc.merchant).slice(0, 5)) || norm(doc.merchant).includes(norm(t.merchantName).slice(0, 5)));
      const score = (doc.date ? Math.abs(daysBetween(doc.date, t.date)) : 2) + (sameMerchant ? 0 : 3) + Math.abs(-t.amount_cents - doc.total!) / 100;
      return { t, score };
    })
    .sort((a, b) => a.score - b.score)
    .map((x) => x.t);
}
