import { Hono } from 'hono';
import { HealthResponse, PushResponse, type ApiErrorBody } from '@aurelle/contracts';
import { auth, loadDevice, requireDevice } from './auth.ts';
import { API_HEADERS, HttpError } from './http.ts';
import { applyOps } from './ops.ts';
import { readChanges } from './sync.ts';
import { lookup } from './lookup.ts';
import { files } from './files.ts';
import { backup } from './backup.ts';
import type { AppEnv } from './env.ts';

export const app = new Hono<AppEnv>().basePath('/api');

app.use('*', async (c, next) => {
  await next();
  for (const [k, v] of Object.entries(API_HEADERS)) c.res.headers.set(k, v);
});

/**
 * CSRF defence for state-changing requests: SameSite=Strict cookie, plus a required custom
 * header (cannot be sent cross-site without a CORS preflight, which we never grant), plus an
 * Origin allow-list check.
 */
app.use('*', async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    if (c.req.header('X-Aurelle') !== '1') throw new HttpError(403, 'forbidden', 'Missing X-Aurelle header.');
    const origin = c.req.header('Origin');
    if (origin) {
      const allowed = c.env.APP_ORIGINS?.split(',').map((s) => s.trim()) ?? [new URL(c.req.url).origin];
      if (!allowed.includes(origin)) throw new HttpError(403, 'forbidden', 'Origin not allowed.');
    }
  }
  await next();
});

app.use('*', loadDevice);

app.get('/health', async (c) => {
  const started = Date.now();
  let ok = true;
  let migrations: string[] = [];
  try {
    const { results } = await c.env.DB.prepare('SELECT name FROM d1_migrations ORDER BY id').all<{ name: string }>();
    migrations = results.map((r) => r.name);
  } catch {
    ok = false;
  }
  return c.json(
    HealthResponse.parse({
      ok,
      time: new Date().toISOString(),
      db: { ok, latency_ms: Date.now() - started, migrations },
    }),
    ok ? 200 : 503,
  );
});

app.route('/auth', auth);

app.post('/ops', requireDevice, async (c) => {
  const body = await c.req.json().catch(() => {
    throw new HttpError(400, 'bad_request', 'Body must be JSON.');
  });
  return c.json(PushResponse.parse({ results: await applyOps(c.env.DB, body) }));
});

app.use('/lookup/*', requireDevice);
app.route('/lookup', lookup);
app.use('/documents/*', requireDevice);
app.route('/documents', files);
app.use('/backup/*', requireDevice);
app.route('/backup', backup);

app.get('/changes', requireDevice, async (c) => c.json(await readChanges(c.env.DB, c.req.query('since'), c.req.query('limit'))));

app.notFound((c) => c.json<ApiErrorBody>({ error: { code: 'not_found', message: 'No such endpoint.' } }, 404));

app.onError((err, c) => {
  if (err instanceof HttpError) {
    return c.json<ApiErrorBody>({ error: { code: err.code, message: err.message } }, err.status);
  }
  console.error('Unhandled API error', err);
  return c.json<ApiErrorBody>({ error: { code: 'internal', message: 'Something went wrong on the server.' } }, 500);
});

export default app;
