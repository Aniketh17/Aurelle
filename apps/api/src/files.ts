import { Hono } from 'hono';
import { HttpError } from './http.ts';
import type { AppEnv } from './env.ts';

/**
 * Document image storage (D-029). The device creates the document row through an operation
 * (which records its SHA-256), then uploads the bytes here. The server re-hashes and refuses
 * anything that doesn't match, so a file can never be swapped or corrupted in transit.
 */
export const files = new Hono<AppEnv>();
const MAX = 1_900_000;

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

files.put('/:id/file', async (c) => {
  const id = c.req.param('id');
  const doc = await c.env.DB.prepare('SELECT id, mime, sha256, file_uploaded FROM documents WHERE id = ? AND deleted_at IS NULL').bind(id).first<{ id: string; mime: string; sha256: string; file_uploaded: number }>();
  if (!doc) throw new HttpError(404, 'not_found', 'Create the document before uploading its file.');
  if (doc.file_uploaded) return c.json({ ok: true, already: true });
  const type = (c.req.header('Content-Type') ?? '').split(';')[0]!.trim();
  if (type !== doc.mime) throw new HttpError(400, 'bad_request', 'File type does not match the document.');
  const body = await c.req.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX) throw new HttpError(400, 'bad_request', 'File is empty or too large.');
  if ((await sha256Hex(body)) !== doc.sha256) throw new HttpError(400, 'bad_request', 'File does not match the document’s fingerprint.');
  const now = new Date().toISOString();
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO document_files (document_id, bytes, stored_at) VALUES (?, ?, ?) ON CONFLICT (document_id) DO NOTHING').bind(id, body, now),
    c.env.DB.prepare('UPDATE documents SET file_uploaded = 1, updated_at = ?, version = version + 1 WHERE id = ?').bind(now, id),
    c.env.DB.prepare('INSERT INTO change_log (table_name, row_id, changed_at) VALUES (?, ?, ?)').bind('documents', id, now),
  ]);
  return c.json({ ok: true });
});

files.get('/:id/file', async (c) => {
  const id = c.req.param('id');
  const row = await c.env.DB.prepare('SELECT f.bytes AS bytes, d.mime AS mime FROM document_files f JOIN documents d ON d.id = f.document_id WHERE f.document_id = ? AND d.deleted_at IS NULL')
    .bind(id)
    .first<{ bytes: ArrayBuffer | number[]; mime: string }>();
  if (!row) throw new HttpError(404, 'not_found', 'No file for that document.');
  const bytes = row.bytes instanceof ArrayBuffer ? new Uint8Array(row.bytes) : new Uint8Array(row.bytes);
  return new Response(bytes, { headers: { 'Content-Type': row.mime, 'Cache-Control': 'private, max-age=31536000, immutable' } });
});
