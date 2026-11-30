# Fintree (codebase: AURELLE) — Technical Architecture

> **Status: Phase 1 implemented** (foundation: shell, sign-in, local DB, ops/sync, API, D1). Exact dependency versions are pinned in each `package.json` (installed 2026-11-30, Node 24). Sections marked *(planned)* are not built yet.

## 1. Shape of the system

```mermaid
flowchart LR
  subgraph Device["Phone / Laptop (PWA)"]
    UI[React UI] --> CORE[packages/core<br/>pure TS domain engine]
    UI --> LDB[(IndexedDB<br/>local copy + outbox)]
    UI --> OCR[OCR Web Worker<br/>Tesseract.js, lazy]
    UI --> CAM[Camera · BarcodeDetector / ZXing]
    SW[Service worker<br/>app-shell cache] 
  end
  subgraph CF["Cloudflare (free tier)"]
    W[One Worker<br/>static assets + /api] --> D1[(D1 SQLite)]
    W -.Phase 7.-> BLOB[(Document storage<br/>TBD, see Q4)]
  end
  LDB <-->|ops push / changes pull| W
  W -->|barcode lookup proxy<br/>custom User-Agent, cached| OFF[Open Food / Products Facts]
```

**One Worker, one origin.** The Worker serves the built SPA as static assets and the API under `/api/*`. Same origin ⇒ no CORS, simple secure cookies. No microservices (Rule 4).

## 2. Repository layout (npm workspaces, no extra build orchestrator)
```
aurelle/
  apps/
    web/            React + Vite + Tailwind + PWA
      src/
        app/        routes, shell, providers
        features/   onboarding/ money/ lists/ pantry/ cook/ documents/ settings/
        ui/         design-system components (Button, Sheet, Amount, …)
        data/       IndexedDB (Dexie), outbox, sync client, live queries
        styles/     tokens.css (CSS variables) → Tailwind theme
    api/            Cloudflare Worker (TypeScript)
      src/          routes/ auth/ ops/ sync/ lookup/
      migrations/   D1 SQL migrations
  packages/
    core/           ZERO runtime deps. money, dates, recurrence, ledger, ious,
                    budgets, safe-to-spend, projections, units, inventory, matching
    contracts/      zod schemas for operations & API payloads (shared web ↔ api)
  docs/             product & design docs
```

**Why `packages/core` matters:** every financial rule lives in pure, deterministic functions (`(records, asOf) → result`). It runs on the client (instant, offline) and on the server (validation of invariants). Phase 3's gate — "engine tested independently of the UI" — is satisfied by Vitest suites in this package alone.

## 3. Data & sync model (implemented in Phase 1 for `settings`; every later table plugs into it)

Code: `apps/web/src/data/{db,ops,sync}.ts` (client), `apps/api/src/{ops,sync}.ts` (server). Endpoints: `POST /api/ops`, `GET /api/changes?since=&limit=`, `GET /api/health`, `GET /api/auth/status`, `POST /api/auth/login`, `POST /api/auth/logout`.


1. **Local-first reads.** The UI reads from IndexedDB through live queries; screens never wait for the network.
2. **Writes are domain operations**, not row patches: `CreateExpense`, `SplitExpense`, `RecordSettlement`, `MarkOccurrencePaid`, `Checkout`, `ConsumeInventory`, `CompleteOnboarding`… Each op has a client-generated `op_id`.
3. Op applied locally (optimistic) → appended to **outbox** → `POST /api/ops` (batched).
4. Server: validate with zod → check invariants via `core` → apply all row writes of the op in **one D1 `batch()`** (atomic) → record `op_id` in `sync_ops` → append `change_log`. A repeated `op_id` returns the stored result (idempotent ⇒ no duplicate expenses from retries/double taps).
5. **Pull:** `GET /api/changes?since=<seq>` returns rows changed since the cursor; client merges by `version`.
6. **Conflicts:** single user, few devices. Rows: last-writer-wins by server-accepted order; financial ops are mostly inserts so conflicts are rare. A rejected op (invariant failure) is surfaced in the UI, never dropped silently.
7. **Sync triggers:** after local write (debounced), app focus, coming online. No polling loop (protects free-tier quotas).

**Trade-off (explicit):** building the outbox/ops plumbing in Phase 1 costs ~1–2 extra days up front but avoids rewriting every feature for offline in Phase 10. Recommended.

## 4. Authentication & security (D-022, implemented)
- **Sign in once per device** with one fixed username + password. The owner asked for no extra auth layers; but the app lives on a public `workers.dev` URL, so the API must not answer strangers. Sign-in is the minimum that achieves that.
- **Credentials** are Wrangler secrets `AURELLE_USERNAME` / `AURELLE_PASSWORD` — never in D1, code or the frontend. Compared in constant time over SHA-256 digests: cheap enough for the Workers Free **10 ms CPU** limit (slow password hashing is not), and there is no stored hash to steal.
- **Device token:** success creates a random 256-bit token in a cookie — `__Host-aurelle_device` (HTTPS) / `aurelle_device` (local http) — `HttpOnly; Secure; SameSite=Strict; Path=/`, max-age 400 days, re-issued at most daily on use, so an active device never signs out. Only SHA-256(token) is stored (`devices` table). Sign out = delete the row.
- **Brute force:** 10 attempts / 15 min per IP and 50 / hour globally (`rate_limits` table). Use a long passphrase.
- **CSRF:** SameSite=Strict + required `X-Aurelle: 1` header on every non-GET + Origin allow-list (own origin in production; `APP_ORIGINS` in dev).
- **Input validation:** every API body parsed with zod; unknown payload fields rejected (`.strict()`).
- **Headers:** API responses `no-store`, `nosniff`, `X-Frame-Options: DENY`; static assets via `public/_headers`: strict CSP (`script-src 'self'`, `connect-src 'self'`, `frame-ancestors 'none'`), HSTS, `noindex`, Permissions-Policy (camera self only).
- **Secrets:** Wrangler secrets / `apps/api/.dev.vars` (git-ignored). Frontend contains no secrets.
- **Local device:** IndexedDB is not encrypted at rest by browsers; protection relies on the iPhone passcode/Face ID. Documented limitation.
- **Lost access:** sign in again on any device with the username/password; revoke all devices with `DELETE FROM devices` (README).

## 5. Library choices (each must earn its place)
| Need | Choice | Why / alternative rejected |
|---|---|---|
| UI | React + TypeScript + Vite | Brief. |
| Styling | Tailwind CSS (v4) driven by CSS-variable tokens | Brief; tokens live in CSS so dark mode/theming is free. |
| Routing | React Router | Standard, small; no framework/SSR needed. |
| PWA | `vite-plugin-pwa` (Workbox) | Correct SW caching is easy to get wrong by hand. |
| Local DB | Dexie (IndexedDB) | Raw IndexedDB API is error-prone; Dexie gives live queries → no global state library needed. |
| Validation | zod | Shared contracts client ↔ server. |
| Worker routing | Hono | Tiny, Workers-native; typed bindings, cookie helpers. |
| Auth | none (WebCrypto only) | Fixed credentials + device token need no library (D-022). |
| Charts | Recharts | Brief. Custom SVG for the hero visuals (budget ribbon) where Recharts looks generic. |
| Barcode | Native `BarcodeDetector` (Chrome Android) → fallback `@zxing/browser` (iOS Safari lacks BarcodeDetector) | Lazy-loaded. |
| OCR | Tesseract.js in a Web Worker, language data self-hosted & SW-cached | Lazy-loaded only in receipt flow; never on the server (CPU limit). |
| Tests | Vitest everywhere. API tests run the real Hono app against an in-memory local D1 (`wrangler` `getPlatformProxy`) with the real migrations; web data-layer tests use `fake-indexeddb`. Playwright (dev only) renders icons and drives screenshot/E2E checks | |
| Fonts | Self-hosted WOFF2 (OFL licensed) | Privacy + offline. |

Explicitly **not** used: Redux/Zustand (Dexie live queries suffice), ORMs (plain SQL + typed helpers; schema is small), CSS-in-JS, UI kits (would look generic).

## 6. Environments
| Env | Runtime | DB |
|---|---|---|
| Local | `vite` dev server + `wrangler dev` | Local D1 (SQLite file via Miniflare) |
| Production | Cloudflare Worker on `*.workers.dev` (custom domain optional) | D1 `aurelle-prod` |
Deployment via `wrangler deploy` from your machine (optionally GitHub Actions later — free).

## 7. Free-tier facts & risks (verified 2026-11-30, re-check before relying)
| Service | Limit | Impact |
|---|---|---|
| Workers Free | 100,000 requests/day; **10 ms CPU** per request (I/O wait excluded); static asset requests free | Heavy compute on client; batch sync ops. |
| D1 Free | 10 DBs, **500 MB/DB**, 5 GB/account; 5 M rows read/day, 100 k rows written/day (daily limit enforcement from 2026-09-01; queries fail when exceeded, data unaffected) | Ample for one user; don't store images in D1 at scale. |
| R2 Free | 10 GB-month, 1 M Class A / 10 M Class B ops; **may require adding a payment method** before first bucket (third-party report, unconfirmed) | Decision deferred to Phase 7 (Q4). |
| Open Food Facts | Product reads 100 req/min, custom User-Agent required (browsers can't set it ⇒ proxy via Worker) | Cache lookups locally and in D1. |

Sources: [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits), [D1 limit enforcement changelog](https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits), [R2 pricing](https://developers.cloudflare.com/r2/pricing), [OFF API](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/).

**Portability:** SQLite schema + plain SQL + full JSON export ⇒ can move to any SQLite host / self-hosted server. The only Cloudflare-specific code is the Worker entry and D1 binding (thin adapter).

## 8. Backup & recovery
1. Full JSON export (Settings → Your data → `GET /api/backup/export`), with a monthly reminder on Today. CSV of transactions is built on the device.
2. D1 Time Travel point-in-time restore — verified 2026-12-01 (Free plan: 7 days).
3. Each device's IndexedDB holds a full copy — a second line of defence.
4. `POST /api/backup/restore` into an empty DB restores everything in one atomic batch (round-trip tested in `apps/api/test/release.test.ts`).

## 9. Front-end delivery
Today ships in the main bundle; every other route is a lazy chunk (React Router `lazy`), and ZXing/Tesseract load on first use. The service worker precaches all chunks, so lazy screens still open offline. Glass surfaces (`.glass`, `bg-surface`) fall back to opaque under `prefers-reduced-transparency` or without `backdrop-filter`.
