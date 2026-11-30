import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { AuthStatus, LoginRequest } from '@aurelle/contracts';
import { randomToken, safeEqual, sha256Hex } from './crypto.ts';
import { HttpError, zodMessage } from './http.ts';
import type { AppEnv, Device } from './env.ts';

/** Browsers cap cookie lifetime at ~400 days; the cookie is re-issued on use, so it never lapses while used. */
const COOKIE_MAX_AGE_S = 400 * 24 * 60 * 60;
const RENEW_AFTER_MS = 24 * 60 * 60 * 1000;

const LOGIN_LIMITS = [
  { scope: 'ip', limit: 10, windowMs: 15 * 60 * 1000 },
  { scope: 'global', limit: 50, windowMs: 60 * 60 * 1000 },
] as const;

function isSecure(c: Context<AppEnv>): boolean {
  return new URL(c.req.url).protocol === 'https:';
}

/** `__Host-` prefix requires Secure, so plain-http local dev uses an unprefixed name. */
function cookieName(c: Context<AppEnv>): string {
  return isSecure(c) ? '__Host-aurelle_device' : 'aurelle_device';
}

function setDeviceCookie(c: Context<AppEnv>, token: string): void {
  setCookie(c, cookieName(c), token, {
    httpOnly: true,
    secure: isSecure(c),
    sameSite: 'Strict',
    path: '/',
    maxAge: COOKIE_MAX_AGE_S,
  });
}

/** Resolves the signed-in device (if any) for every /api request. */
export const loadDevice: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set('device', null);
  const token = getCookie(c, cookieName(c));
  if (token && token.length >= 40 && token.length <= 64) {
    const id = await sha256Hex(token);
    const row = await c.env.DB.prepare('SELECT id, label, last_seen_at FROM devices WHERE id = ?')
      .bind(id)
      .first<{ id: string; label: string; last_seen_at: string }>();
    if (row) {
      c.set('device', { id: row.id, label: row.label });
      // Sliding renewal at most once a day keeps D1 writes negligible.
      if (Date.now() - Date.parse(row.last_seen_at) > RENEW_AFTER_MS) {
        await c.env.DB.prepare('UPDATE devices SET last_seen_at = ? WHERE id = ?')
          .bind(new Date().toISOString(), id)
          .run();
        setDeviceCookie(c, token);
      }
    }
  }
  await next();
};

export const requireDevice: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get('device')) throw new HttpError(401, 'unauthenticated', 'Sign in to continue.');
  await next();
};

/** Fixed-window counter. Returns false when the limit is exceeded. */
async function allow(db: D1Database, key: string, limit: number, windowMs: number): Promise<boolean> {
  const now = Date.now();
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN rate_limits.window_start <= ?3 THEN 1 ELSE rate_limits.count + 1 END,
         window_start = CASE WHEN rate_limits.window_start <= ?3 THEN ?2 ELSE rate_limits.window_start END
       RETURNING count`,
    )
    .bind(key, now, now - windowMs)
    .first<{ count: number }>();
  return (row?.count ?? 0) <= limit;
}

export const auth = new Hono<AppEnv>();

auth.get('/status', (c) => c.json(AuthStatus.parse({ authenticated: c.get('device') !== null })));

auth.post('/login', async (c) => {
  const { AURELLE_USERNAME: username, AURELLE_PASSWORD: password } = c.env;
  if (!username || !password) {
    throw new HttpError(500, 'not_configured', 'Sign-in is not configured on the server (AURELLE_USERNAME / AURELLE_PASSWORD).');
  }

  const ip = c.req.header('CF-Connecting-IP') ?? 'local';
  for (const l of LOGIN_LIMITS) {
    const key = l.scope === 'ip' ? `login:ip:${ip}` : 'login:global';
    if (!(await allow(c.env.DB, key, l.limit, l.windowMs))) {
      throw new HttpError(429, 'rate_limited', 'Too many attempts. Please wait a few minutes and try again.');
    }
  }

  const parsed = LoginRequest.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, 'bad_request', zodMessage(parsed.error));

  // Evaluate both comparisons regardless of the first result (no timing hint about which failed).
  const [userOk, passOk] = await Promise.all([
    safeEqual(parsed.data.username, username),
    safeEqual(parsed.data.password, password),
  ]);
  if (!(userOk && passOk)) throw new HttpError(401, 'invalid_credentials', 'That username or password is not right.');

  const token = randomToken(32);
  const now = new Date().toISOString();
  const device: Device = { id: await sha256Hex(token), label: parsed.data.device_label ?? 'Device' };
  await c.env.DB.prepare('INSERT INTO devices (id, label, created_at, last_seen_at) VALUES (?, ?, ?, ?)')
    .bind(device.id, device.label, now, now)
    .run();
  setDeviceCookie(c, token);
  return c.json(AuthStatus.parse({ authenticated: true }));
});

auth.post('/logout', async (c) => {
  const device = c.get('device');
  if (device) await c.env.DB.prepare('DELETE FROM devices WHERE id = ?').bind(device.id).run();
  deleteCookie(c, cookieName(c), { path: '/', secure: isSecure(c) });
  return c.json(AuthStatus.parse({ authenticated: false }));
});
