import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, Receipt } from 'lucide-react';
import { formatCalendarDate, live } from '@aurelle/core';
import type { RowOf } from '@aurelle/contracts';
import { db } from '../../data/db.ts';
import { useLedger } from '../../data/ledger.ts';
import { submit } from '../../data/ops.ts';
import { Amount } from '../../ui/Amount.tsx';
import { Button } from '../../ui/Button.tsx';
import { EmptyState } from '../../ui/EmptyState.tsx';
import { ListRow, Glyph } from '../../ui/ListRow.tsx';
import { Section } from '../../ui/Section.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { useCapture } from '../capture/CaptureSheet.tsx';

const STATUS: Record<RowOf<'documents'>['status'], string> = { uploaded: 'To review', reviewed: 'Filed', linked: 'Attached', archived: 'Archived' };

export function DocumentsPage() {
  const docs = useLiveQuery(async () => live(await db.documents.toArray()).sort((a, b) => (b.doc_date ?? b.captured_on).localeCompare(a.doc_date ?? a.captured_on)), []);
  const capture = useCapture();
  const [open, setOpen] = useState<string | null>(null);
  const toReview = (docs ?? []).filter((d) => d.status === 'uploaded');
  const rest = (docs ?? []).filter((d) => d.status !== 'uploaded' && d.status !== 'archived');

  return (
    <>
      <Link to="/money" className="mb-5 inline-flex items-center gap-1.5 type-body-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" strokeWidth={1.5} aria-hidden="true" /> Money
      </Link>
      <h1 className="mb-8 type-display-l">Receipts & bills</h1>
      <Button variant="primary" className="mb-8" onClick={() => capture({ kind: 'receipt' })}>
        Scan a receipt or bill
      </Button>
      {docs && docs.length === 0 ? (
        <EmptyState icon={<Receipt className="size-6" strokeWidth={1.5} />} title="Nothing filed yet" className="rise">
          Photograph receipts and bills; Fintree reads them on your phone and lets you attach or record them.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-10">
          {toReview.length > 0 && <Section title="To review">{toReview.map((d) => <DocRow key={d.id} d={d} onClick={() => setOpen(d.id)} />)}</Section>}
          <Section title="Filed">{rest.map((d) => <DocRow key={d.id} d={d} onClick={() => setOpen(d.id)} />)}</Section>
        </div>
      )}
      <DocumentSheet id={open} onClose={() => setOpen(null)} />
    </>
  );
}

function DocRow({ d, onClick }: { d: RowOf<'documents'>; onClick: () => void }) {
  return (
    <ListRow
      onClick={onClick}
      leading={<Glyph color="var(--cat-stone)"><Receipt className="size-[1.1rem]" strokeWidth={1.5} /></Glyph>}
      title={d.merchant_text ?? (d.doc_type === 'bill' ? 'Bill' : 'Receipt')}
      subtitle={`${formatCalendarDate(d.doc_date ?? d.captured_on)} · ${STATUS[d.status]}`}
      trailing={d.total_cents !== null ? <Amount cents={d.total_cents} /> : undefined}
    />
  );
}

/** View a document: local copy if on this device, otherwise fetched from the server. */
function DocumentSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const L = useLedger();
  const toast = useToast();
  const d = useLiveQuery(async () => (id ? db.documents.get(id) : undefined), [id]);
  const links = useLiveQuery(async () => (id ? live(await db.document_links.where('document_id').equals(id).toArray()) : []), [id]);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    let revoke: string | null = null;
    void (async () => {
      const local = await db.files.get(id);
      if (local) {
        revoke = URL.createObjectURL(local.blob);
        setUrl(revoke);
      } else setUrl(`/api/documents/${id}/file`);
    })();
    return () => {
      if (revoke) URL.revokeObjectURL(revoke);
      setUrl(null);
    };
  }, [id]);
  if (!d) return <Sheet open={false} onClose={onClose} title="" children={null} />;
  return (
    <Sheet open={!!id} onClose={onClose} title={d.merchant_text ?? 'Document'} description={`${formatCalendarDate(d.doc_date ?? d.captured_on, 'long')} · ${STATUS[d.status]}`}>
      <div className="flex flex-col gap-4 pt-3 pb-2">
        {url && <img src={url} alt="Document" className="max-h-[50dvh] w-full rounded-card border border-line bg-surface object-contain" />}
        {d.total_cents !== null && (
          <p className="flex items-baseline justify-between">
            <span className="type-body-sm text-muted">Total</span>
            <Amount cents={d.total_cents} />
          </p>
        )}
        {(links ?? []).map((l) => {
          const t = l.target_type === 'transaction' ? L?.txns.find((x) => x.id === l.target_id) : undefined;
          return (
            <p key={l.id} className="rounded-control bg-positive-soft px-4 py-3 type-body-sm text-positive">
              Attached to {t ? `${formatCalendarDate(t.date)} · expense` : l.target_type === 'occurrence' ? 'a bill' : 'a shop'}
            </p>
          );
        })}
        {d.status !== 'archived' && (
          <Button
            variant="destructive"
            full
            onClick={async () => {
              await submit('document.archive', { id: d.id });
              toast({ message: 'Archived — the record it’s attached to is unchanged.' });
              onClose();
            }}
          >
            Archive
          </Button>
        )}
      </div>
    </Sheet>
  );
}
