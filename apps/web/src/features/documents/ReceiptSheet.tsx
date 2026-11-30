import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, FileCheck2, Link2 } from 'lucide-react';
import {
  addDays,
  formatCalendarDate,
  formatMoney,
  live,
  matchReceipt,
  occurrences,
  parseMoney,
  parseReceipt,
  todayIn,
  uuidv7,
  type ParsedLine,
} from '@aurelle/core';
import { merchantId, systemCategory } from '@aurelle/contracts';
import { db } from '../../data/db.ts';
import { useSettings } from '../../data/hooks.ts';
import { useLedger } from '../../data/ledger.ts';
import { OpRejected, submit } from '../../data/ops.ts';
import { useShopping } from '../../data/shopping.ts';
import { Amount } from '../../ui/Amount.tsx';
import { Button } from '../../ui/Button.tsx';
import { Field } from '../../ui/Field.tsx';
import { AmountField, DateField, Switch } from '../../ui/Inputs.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { AccountSelect, CategoryChips } from '../money/fields.tsx';
import { guessLocation } from '../pantry/StockSheets.tsx';
import { prepareImage, recognise, sha256Hex } from './ocr.ts';

type Stage = 'pick' | 'reading' | 'review';

/**
 * Receipt & bill capture (Phase 7). OCR only suggests; nothing financial happens until the
 * user chooses Attach (links, creates no money), Create new, Attach to a bill, or File.
 */
export function ReceiptSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const L = useLedger();
  const S = useShopping();
  const settings = useSettings();
  const toast = useToast();
  const today = todayIn(settings.timezone);
  const input = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>('pick');
  const [progress, setProgress] = useState(0);
  const [docId, setDocId] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [ocrText, setOcrText] = useState('');
  const [docType, setDocType] = useState<'receipt' | 'bill'>('receipt');
  const [merchant, setMerchant] = useState('');
  const [date, setDate] = useState(today);
  const [total, setTotal] = useState('');
  const [gst, setGst] = useState('');
  const [lines, setLines] = useState<(ParsedLine & { include: boolean })[]>([]);
  const [category, setCategory] = useState<string | null>('groceries');
  const [account, setAccount] = useState('');
  const [itemise, setItemise] = useState(true);
  const [stock, setStock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [lowConfidence, setLowConfidence] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStage('pick');
    setDocId(null);
    setPreview(null);
    setProgress(0);
  }, [open]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const totalCents = total.trim() ? parseMoney(total) : null;
  // Transactions that already have a receipt are never offered again.
  const links = useLiveQuery(() => db.document_links.toArray(), []);
  const matches = useMemo(() => {
    if (!L || stage !== 'review') return [];
    const merchants = new Map(L.merchants.map((m) => [m.id, m.name]));
    const linkedIds = new Set(live(links ?? []).filter((l) => l.target_type === 'transaction').map((l) => l.target_id));
    return matchReceipt(
      { total: totalCents, date, merchant: merchant || null },
      live(L.txns).map((t) => ({ ...t, merchantName: t.merchant_id ? (merchants.get(t.merchant_id) ?? null) : t.description })),
      linkedIds,
    ).slice(0, 3);
  }, [L, links, stage, totalCents, date, merchant]);
  const bills = useMemo(() => {
    if (!L) return [];
    return occurrences(L.schedules, L.states, addDays(today, -40), addDays(today, 40), today).filter((o) => o.kind === 'expense' && o.status !== 'paid' && o.status !== 'skipped');
  }, [L, today]);

  if (!L || !S) return null;

  async function onFile(file: File) {
    setStage('reading');
    try {
      const { blob, mime } = await prepareImage(file);
      const sha = await sha256Hex(blob);
      const dup = (await db.documents.where('sha256').equals(sha).toArray()).find((d) => !d.deleted_at);
      if (dup) {
        toast({ message: 'This exact photo is already filed — opening nothing new.', tone: 'critical' });
        setStage('pick');
        return;
      }
      const id = uuidv7();
      await db.files.put({ id, blob, mime, uploaded: 0 });
      await submit('document.create', { id, doc_type: 'receipt', mime, byte_size: blob.size, sha256: sha, captured_on: today });
      setDocId(id);
      setPreview(URL.createObjectURL(blob));
      let text = '';
      try {
        text = await recognise(blob, setProgress);
      } catch (err) {
        console.error('OCR failed', err);
        toast({ message: 'Couldn’t read the text — fill in the details yourself.', tone: 'critical' });
      }
      setOcrText(text);
      const parsed = parseReceipt(text, { today, knownMerchants: [...S!.stores.map((s) => s.name), ...L!.merchants.map((m) => m.name)] });
      setMerchant(parsed.merchant ?? '');
      setDate(parsed.date ?? today);
      setTotal(parsed.total !== null ? formatMoney(parsed.total).slice(1) : '');
      setGst(parsed.gst !== null ? formatMoney(parsed.gst).slice(1) : '');
      setLines(parsed.lines.filter((l) => l.cents > 0).map((l) => ({ ...l, include: true })));
      setLowConfidence(parsed.confidence < 0.7);
      setDocType(/invoice|bill|account|due date|power|electric|broadband|internet/i.test(text) && parsed.lines.length < 3 ? 'bill' : 'receipt');
      setAccount(live(L!.accounts).find((a) => a.is_spendable && !a.archived_at)?.id ?? '');
      setItemise(parsed.lines.length > 0);
      setStage('review');
    } catch (err) {
      toast({ message: err instanceof OpRejected ? err.message : err instanceof Error ? err.message : 'Couldn’t use that image.', tone: 'critical' });
      setStage('pick');
    }
  }

  async function review() {
    await submit('document.review', {
      id: docId!,
      doc_type: docType,
      merchant_text: merchant.trim() || null,
      doc_date: date || null,
      total_cents: totalCents,
      gst_cents: gst.trim() ? parseMoney(gst) : null,
      extraction_json: JSON.stringify({ text: ocrText.slice(0, 20000), lines: lines.map(({ raw, cents }) => ({ raw, cents })) }),
    });
  }

  async function act(fn: () => Promise<string>) {
    setBusy(true);
    try {
      await review();
      const msg = await fn();
      toast({ message: msg });
      onClose();
    } catch (err) {
      toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t save. The document is kept — try again from Receipts.', tone: 'critical' });
      console.error(err);
    } finally {
      setBusy(false);
    }
  }

  const attach = (txnId: string) => act(async () => {
    await submit('document.link', { id: docId!, target_type: 'transaction', target_id: txnId });
    return 'Receipt attached — no new expense recorded.';
  });

  const createNew = () => act(async () => {
    if (!totalCents || totalCents <= 0) throw new OpRejected('Enter the total first.');
    const txnId = uuidv7();
    const mname = merchant.trim();
    const m = mname ? { id: merchantId(mname)!, name: mname } : null;
    const chosen = lines.filter((l) => l.include);
    if (itemise && chosen.length) {
      // Each line becomes a product (learned wording reused) so it can be priced and stocked.
      const aliases = new Map(live(await db.product_aliases.toArray()).map((a) => [a.alias_text, a.product_id]));
      const items = [];
      for (const l of chosen) {
        const key = l.raw.replace(/\s+\$?\d+[.,]\d{2}.*$/, '').toUpperCase().replace(/\s+/g, ' ').trim();
        let pid = aliases.get(key) ?? S!.products.find((p) => p.name.toLowerCase() === l.name.toLowerCase())?.id;
        if (!pid) {
          pid = uuidv7();
          const pretty = l.name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
          await submit('product.upsert', { id: pid, name: pretty, brand: null, barcode: null, product_category: 'food', expense_category_id: category ?? 'groceries', unit: 'each', pack_qty: null, pack_unit: null, external_source: null });
          await submit('alias.set', { alias_text: key, product_id: pid });
        }
        const product = S!.productById.get(pid);
        items.push({
          id: uuidv7(),
          list_item_id: null,
          product_id: pid,
          name: product?.name ?? l.name,
          quantity: l.quantity ?? 1,
          unit: 'each' as const,
          line_total_cents: l.cents,
          category_id: product?.expense_category_id ?? category ?? 'groceries',
          price_observation_id: uuidv7(),
          stock: stock ? { lot_id: uuidv7(), movement_id: uuidv7(), location_id: guessLocation(product), expires_on: null } : null,
        });
      }
      const sum = items.reduce((s, i) => s + i.line_total_cents, 0);
      await submit('checkout', { purchase_id: uuidv7(), txn_id: txnId, list_id: null, store_id: null, merchant: m, account_id: account, date, items, adjustment_cents: totalCents - sum, adjustment_category_id: null, total_cents: totalCents });
    } else {
      await submit('txn.record', {
        txn: { id: txnId, account_id: account, date, kind: 'expense', amount_cents: -totalCents, description: mname ? null : 'Receipt', refund_of_id: null },
        lines: [{ id: uuidv7(), category_id: category ?? 'other', person_id: null, amount_cents: totalCents }],
        merchant: m,
        new_people: [],
        occurrence: null,
      });
    }
    await submit('document.link', { id: docId!, target_type: 'transaction', target_id: txnId });
    return `1 expense recorded from the receipt · ${formatMoney(totalCents)}`;
  });

  const attachBill = (key: string, scheduleId: string, due: string, name: string) => act(async () => {
    if (totalCents && totalCents > 0) await submit('occurrence.set', { schedule_id: scheduleId, due_date: due, action: 'set_amount', expected_amount_cents: totalCents });
    await submit('document.link', { id: docId!, target_type: 'occurrence', target_id: key });
    return `${name} bill attached${totalCents ? ` · ${formatMoney(totalCents)} expected` : ''}. Mark it paid when the money leaves.`;
  });

  return (
    <Sheet open={open} onClose={onClose} title={stage === 'review' ? 'Check the details' : 'Scan a receipt or bill'} description={stage === 'review' ? 'Read on your phone — nothing is saved as money until you choose below.' : 'Read privately on this device.'}>
      <div className="flex flex-col gap-5 pt-3 pb-2">
        <input
          ref={input}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          aria-label="Receipt photo"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void onFile(f);
          }}
        />

        {stage === 'pick' && (
          <div className="flex flex-col items-center gap-4 py-6 text-center">
            <span className="flex size-16 items-center justify-center rounded-full bg-gold-soft text-gold-ink">
              <Camera className="size-7" strokeWidth={1.5} aria-hidden="true" />
            </span>
            <p className="max-w-[32ch] type-body-sm text-muted">Lay the receipt flat in good light. You can also pick a photo or screenshot of a bill.</p>
            <Button variant="primary" size="lg" onClick={() => input.current?.click()}>
              Take or choose a photo
            </Button>
          </div>
        )}

        {stage === 'reading' && (
          <div className="py-10 text-center">
            <p className="type-body text-ink">Reading the receipt…</p>
            <div className="mx-auto mt-4 h-1.5 w-56 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Reading progress">
              <div className="h-full bg-gold transition-[width]" style={{ width: `${Math.max(6, progress * 100)}%` }} />
            </div>
            <p className="mt-3 type-caption font-normal text-faint">The first time takes longer while the reader downloads (then it works offline).</p>
          </div>
        )}

        {stage === 'review' && (
          <>
            {preview && <img src={preview} alt="Your receipt" className="max-h-72 w-full rounded-card border border-line bg-surface object-contain" />}
            {lowConfidence && <p className="rounded-control bg-attention-soft px-4 py-3 type-body-sm text-ink">Some details were hard to read — please check the highlighted fields.</p>}
            <Segmented label="Document type" value={docType} onChange={setDocType} options={[{ value: 'receipt', label: 'Receipt' }, { value: 'bill', label: 'Bill / invoice' }]} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="From" value={merchant} maxLength={80} onChange={(e) => setMerchant(e.target.value)} />
              <DateField label="Date" value={date} max={today} onChange={setDate} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <AmountField label="Total" value={total} onChange={setTotal} error={lowConfidence && !totalCents ? 'Check the total.' : undefined} />
              <AmountField label="GST (optional)" value={gst} onChange={setGst} hint="NZ prices include GST — for your records only." />
            </div>

            {docType === 'receipt' && matches.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="type-overline text-muted">Already recorded?</p>
                {matches.map((t) => (
                  <button key={t.id} type="button" disabled={busy} onClick={() => void attach(t.id)} className="flex items-center gap-3 rounded-control border border-gold/40 bg-gold-soft/50 p-4 text-left">
                    <Link2 className="size-4.5 shrink-0 text-gold-ink" strokeWidth={1.75} aria-hidden="true" />
                    <span className="flex-1 text-[0.9375rem]">
                      Attach to <strong>{t.merchantName ?? 'expense'}</strong> · {formatCalendarDate(t.date)}
                    </span>
                    <Amount cents={-t.amount_cents} size="sm" />
                  </button>
                ))}
                <p className="type-caption font-normal text-muted">Attaching links the receipt — it never records the money twice.</p>
              </div>
            )}

            {docType === 'bill' ? (
              <div className="flex flex-col gap-2">
                <p className="type-overline text-muted">Which bill is this?</p>
                {bills.length === 0 && <p className="type-body-sm text-muted">No upcoming bills — add it in Money → Bills, or file it.</p>}
                {bills.slice(0, 6).map((o) => (
                  <button key={o.key} type="button" disabled={busy} onClick={() => void attachBill(o.key, o.schedule_id, o.due_date, o.name)} className="flex items-center justify-between gap-3 rounded-control border border-line bg-surface p-4 text-left">
                    <span className="text-[0.9375rem]">
                      {o.name} · due {formatCalendarDate(o.due_date)}
                    </span>
                    <Amount cents={o.amount_cents} kind={o.estimate ? 'forecast' : 'actual'} size="sm" tone="muted" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="rounded-card border border-line bg-surface p-4">
                <p className="mb-3 type-overline text-muted">Or record it as a new expense</p>
                {lines.length > 0 && (
                  <>
                    <Switch label={`Itemise ${lines.filter((l) => l.include).length} lines`} description="Keeps prices per product." checked={itemise} onChange={setItemise} />
                    {itemise && (
                      <div className="mt-3 max-h-60 overflow-y-auto">
                        {lines.map((l, i) => (
                          <label key={i} className="flex items-center gap-3 border-b border-line py-2 last:border-b-0">
                            <input type="checkbox" className="size-5 accent-[var(--gold)]" checked={l.include} onChange={(e) => setLines((xs) => xs.map((x, j) => (j === i ? { ...x, include: e.target.checked } : x)))} />
                            <span className="flex-1 truncate type-body-sm">{l.name}</span>
                            <Amount cents={l.cents} size="sm" tone="muted" />
                          </label>
                        ))}
                      </div>
                    )}
                    {itemise && <div className="mt-3"><Switch label="Put items in the pantry" checked={stock} onChange={setStock} /></div>}
                  </>
                )}
                {(!itemise || lines.length === 0) && (
                  <div className="mt-3">
                    <CategoryChips categories={L.categories} kind="expense" value={category} onChange={setCategory} />
                  </div>
                )}
                <div className="mt-4">
                  <AccountSelect accounts={L.accounts} value={account} onChange={setAccount} />
                </div>
                <Button variant="primary" size="lg" full className="mt-4" loading={busy} disabled={!totalCents} onClick={() => void createNew()}>
                  Record {totalCents ? formatMoney(totalCents) : ''} expense
                </Button>
                {itemise && lines.length > 0 && totalCents !== null && (
                  <p className="mt-2 type-caption font-normal text-muted">
                    Lines add to {formatMoney(lines.filter((l) => l.include).reduce((s, l) => s + l.cents, 0))}; any difference ({systemCategory(category ?? 'groceries')?.name}) is folded in so it matches the total.
                  </p>
                )}
              </div>
            )}

            <Button full loading={busy} icon={<FileCheck2 className="size-4.5" strokeWidth={1.5} />} onClick={() => void act(async () => 'Filed in Receipts.')}>
              Just file it
            </Button>
          </>
        )}
      </div>
    </Sheet>
  );
}
