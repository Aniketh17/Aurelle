import { useEffect, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { live } from '@aurelle/core';
import { db, setMeta } from '../../data/db.ts';
import { useLedger } from '../../data/ledger.ts';
import { syncNow } from '../../data/sync.ts';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button } from '../../ui/Button.tsx';
import { Section } from '../../ui/Section.tsx';
import { useToast } from '../../ui/Toast.tsx';

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Settings → Your data (R10): full backup, spreadsheet export, restore into an empty app. */
export function DataSection() {
  const L = useLedger();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const lastExport = useLiveQuery(async () => (await db.meta.get('last_export_at'))?.value as string | undefined, []);
  const empty = L ? live(L.accounts).length === 0 : false;
  // Arriving from the Today backup reminder (/settings#data): bring this section into view.
  useEffect(() => {
    if (window.location.hash === '#data') setTimeout(() => document.getElementById('data')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 250);
  }, []);

  async function exportAll() {
    setBusy('export');
    try {
      await syncNow();
      const res = await fetch('/api/backup/export', { credentials: 'same-origin' });
      if (!res.ok) throw new Error();
      save(await res.blob(), `fintree-backup-${new Date().toISOString().slice(0, 10)}.json`);
      await setMeta('last_export_at', new Date().toISOString());
      toast({ message: 'Backup saved. Keep it somewhere safe (e.g. iCloud Drive).' });
    } catch {
      toast({ message: 'Couldn’t create the backup — are you online?', tone: 'critical' });
    } finally {
      setBusy(null);
    }
  }

  function exportCsv() {
    if (!L) return;
    const header = ['date', 'kind', 'account', 'merchant_or_description', 'amount', 'your_share', 'categories'];
    const merchants = new Map(L.merchants.map((m) => [m.id, m.name]));
    const rows = live(L.txns)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((t) => {
        const lines = live(L.lines).filter((l) => l.transaction_id === t.id);
        const mine = lines.filter((l) => l.category_id).reduce((s, l) => s + l.amount_cents, 0);
        return [
          t.date,
          t.kind,
          L.accountById.get(t.account_id)?.name ?? '',
          (t.merchant_id && merchants.get(t.merchant_id)) || t.description || '',
          (t.amount_cents / 100).toFixed(2),
          t.kind === 'expense' ? (mine / 100).toFixed(2) : '',
          lines.map((l) => (l.category_id ? L.categoryById.get(l.category_id)?.name : L.personById.get(l.person_id!)?.name)).join('; '),
        ].map(csvCell).join(',');
      });
    save(new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv' }), `fintree-transactions-${new Date().toISOString().slice(0, 10)}.csv`);
  }

  async function restore(file: File) {
    setBusy('restore');
    try {
      const text = await file.text();
      const res = await fetch('/api/backup/restore', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Aurelle': '1' }, body: text });
      const body = (await res.json().catch(() => null)) as { rows?: number; error?: { message: string } } | null;
      if (!res.ok) throw new Error(body?.error?.message ?? 'Restore failed.');
      await syncNow();
      toast({ message: `Restored ${body?.rows ?? 0} records.` });
    } catch (err) {
      toast({ message: err instanceof Error ? err.message : 'Restore failed.', tone: 'critical' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Section title="Your data" id="data" className="scroll-mt-6">
      <div className="flex flex-col gap-3 pt-4">
        <p className="type-body-sm text-muted">
          Everything you’ve recorded, as one file you own. {lastExport ? `Last backup ${new Date(lastExport).toLocaleDateString('en-NZ')}.` : 'No backup yet.'} Receipt photos stay in Fintree and aren’t inside the file.
        </p>
        <Button icon={<Download className="size-4.5" strokeWidth={1.5} />} loading={busy === 'export'} onClick={() => void exportAll()}>
          Download full backup (JSON)
        </Button>
        <Button icon={<FileSpreadsheet className="size-4.5" strokeWidth={1.5} />} onClick={exportCsv} disabled={!L}>
          Transactions as a spreadsheet (CSV){L ? ` · ${live(L.txns).length}` : ''}
        </Button>
        {empty && (
          <>
            <input ref={input} type="file" accept="application/json,.json" className="sr-only" aria-label="Backup file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void restore(f); }} />
            <Button variant="quiet" icon={<Upload className="size-4.5" strokeWidth={1.5} />} loading={busy === 'restore'} onClick={() => input.current?.click()}>
              Restore from a backup
            </Button>
            <p className="type-caption font-normal text-faint">Restore only works while Fintree is empty, so it can never duplicate your records.</p>
          </>
        )}
      </div>
    </Section>
  );
}

