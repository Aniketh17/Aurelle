import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { makeClient, opEnvelope, resetDb, startHarness, type Harness } from './helpers.ts';

let h: Harness;
let c: ReturnType<typeof makeClient>;
let cookie: string;
beforeAll(async () => {
  h = await startHarness();
  c = makeClient(h.env);
}, 60_000);
afterAll(async () => h?.proxy.dispose());
beforeEach(async () => {
  await resetDb(h.env.DB);
  cookie = await c.login();
});

const bytes = new Uint8Array(Array.from({ length: 2048 }, (_, i) => (i * 7) % 256));
async function sha(b: Uint8Array) {
  const d = await crypto.subtle.digest('SHA-256', b);
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('');
}
const put = (id: string, body: Uint8Array, type = 'image/webp', withHeader = true) =>
  c.call(`/api/documents/${id}/file`, { method: 'PUT', body, cookie, headers: { 'Content-Type': type, ...(withHeader ? { 'X-Aurelle': '1' } : {}) } });

describe('document files', () => {
  it('stores and returns the exact bytes, and marks the document uploaded (synced)', async () => {
    const s = await sha(bytes);
    const r = await c.push([opEnvelope('document.create', { id: 'd1', doc_type: 'receipt', mime: 'image/webp', byte_size: bytes.length, sha256: s, captured_on: '2026-12-05' })], cookie);
    expect(r.results[0]!.status).toBe('applied');
    expect((await put('d1', bytes)).status).toBe(200);
    const got = new Uint8Array(await (await c.call('/api/documents/d1/file', { cookie })).arrayBuffer());
    expect(got).toEqual(bytes);
    const row = await h.env.DB.prepare('SELECT file_uploaded FROM documents WHERE id = ?').bind('d1').first<{ file_uploaded: number }>();
    expect(row?.file_uploaded).toBe(1);
  });

  it('refuses bytes that do not match the fingerprint, wrong types, and unknown documents', async () => {
    const s = await sha(bytes);
    await c.push([opEnvelope('document.create', { id: 'd1', doc_type: 'receipt', mime: 'image/webp', byte_size: bytes.length, sha256: s, captured_on: '2026-12-05' })], cookie);
    const tampered = bytes.slice();
    tampered[0] = 99;
    expect((await put('d1', tampered)).status).toBe(400);
    expect((await put('d1', bytes, 'image/png')).status).toBe(400);
    expect((await put('nope', bytes)).status).toBe(404);
  });

  it('requires sign-in and the CSRF header', async () => {
    expect((await c.call('/api/documents/d1/file')).status).toBe(401);
    expect((await put('d1', bytes, 'image/webp', false)).status).toBe(403);
  });
});
