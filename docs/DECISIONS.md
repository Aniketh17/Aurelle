# AURELLE — Decision Log & Open Questions

Status legend: **PROPOSED** (awaiting owner approval) · **APPROVED** · **REJECTED** · **SUPERSEDED**

> 2026-11-30 — Owner answered Q1–Q3 and Q7, delegated the remaining choices ("choose what you think is best… I'll leave the rest to your imagination") and authorised building to start. Decisions D-001…D-017 are therefore **APPROVED by delegation**. Future changes to the financial data model or the design system still require owner approval (Rule 9).

## Decisions

| ID | Decision | Rationale | Status |
|---|---|---|---|
| D-001 | Money stored as integer cents; all arithmetic in `packages/core` | Eliminates float errors | APPROVED |
| D-002 | Transaction/due dates are local calendar dates (`YYYY-MM-DD`); audit timestamps UTC | DST-safe; a Saturday purchase stays on Saturday | APPROVED |
| D-003 | Separate cash movement (transactions) from attribution (lines) and debts (IOUs + settlements) | Required by the shared-meal and "I owe" cases | APPROVED (by delegation) |
| D-004 | Schedules produce virtual occurrences; only user-linked occurrences are stored; `UNIQUE(schedule_id, due_date)` | Obligations never auto-post or double-pay | APPROVED |
| D-005 | Safe-to-spend horizon = until next expected income; expected income and money owed to me are never counted | Conservative, never relies on forecasts | APPROVED |
| D-006 | Reconciliation ("Balance check") with labelled adjustments excluded from spending | Manual ledgers drift | APPROVED |
| D-007 | ~~Passkeys (WebAuthn) + recovery codes~~ | Owner asked for no extra auth layers | SUPERSEDED by D-022 |
| D-008 | One Cloudflare Worker serves SPA + `/api` (same origin) | Simplicity, no CORS, secure cookies | APPROVED |
| D-009 | npm-workspaces monorepo: `apps/web`, `apps/api`, `packages/core`, `packages/contracts` | Shared, independently tested domain engine | APPROVED |
| D-010 | Writes as idempotent domain operations with client UUIDv7 IDs; local-first reads from IndexedDB (Dexie) | No duplicate expenses; offline-ready without a later rewrite | APPROVED (Q5 = yes) |
| D-011 | OCR and heavy computation client-side only | CPU limit; privacy | APPROVED |
| D-012 | Barcode lookup proxied via Worker (Open Food/Products Facts) with caching | Browsers cannot set the required User-Agent; rate limits | APPROVED |
| D-013 | Canonical ingredients layer between products and recipes; pantry staples flag | Deterministic matching | APPROVED |
| D-014 | Curated seed recipe set (~60–100, structured, **vegetarian, eggs allowed**) + user recipes; external imports only after licence check | Licensing + matching quality + Q3 | APPROVED |
| D-015 | Design direction **"Atelier" (light) / "Nocturne" (dark)**, Newsreader + Geist, Lucide icons, one gold focal element per screen | Chosen by Claude under owner delegation; see 04_DESIGN_DIRECTION.md | APPROVED (by delegation) |
| D-016 | No rollover of unspent budget in v1 | Simplicity; can add later | APPROVED |
| D-017 | Single currency (NZD) in v1 | Scope | APPROVED |
| D-018 | Toolchain pinned to **Node 24 LTS** (`.node-version`, managed with fnm); current Wrangler/Vite/Vitest require Node ≥ 22 | Machine default Node 20.16 is too old | APPROVED (routine) |
| D-019 | Barcode scanning on iPhone uses **ZXing (`@zxing/browser`)** as primary path; native `BarcodeDetector` used only where present | iOS Safari has no BarcodeDetector (Q2) | APPROVED |
| D-020 | Debit card spending = expenses on the bank account. `credit` account type kept in the model, no credit-card UI in v1 | Q1 | APPROVED |
| D-021 | Hosting on the free `*.workers.dev` subdomain; Worker name `aurelle`. Passkeys bind to that hostname | Q7 (no domain owned) | APPROVED |
| D-022 | **Sign-in = one fixed username + password, entered once per device.** Credentials are Wrangler secrets (never in D1 or code); compared in constant time over SHA-256 digests (fits the 10 ms CPU limit). Success creates a device row and a random 256-bit token in an HttpOnly, Secure, SameSite=Strict cookie (400-day, renewed on use). Sign-in rate-limited (10 / 15 min per IP, 50 / h global). CSRF: SameSite + required X-Aurelle header + Origin allow-list | Owner: "no login… if you really want to add login add a fixed username and password and we login only once on any device" (2026-11-30). The app is on a public URL, so some protection is required | APPROVED |
| D-023 | Phase 1 ships one operation type (`settings.patch`) to prove the ops → D1 → change feed → IndexedDB round trip; domain ops arrive with their phases | Keeps Phase 1 scope honest | APPROVED (routine) |

| D-024 | **One shared operation planner** (`packages/contracts/src/planner.ts`) computes the rows for every write; server and phone only apply them | Client and server can never disagree; business rules tested once | APPROVED (routine architecture) |
| D-025 | Repaying more than is owed is refused with a clear message (instead of auto-creating a reverse debt) | Simpler and less surprising; can be revisited | APPROVED (routine; owner may override) |
| D-026 | Opening balances are corrected through a Balance check (labelled adjustment) in the UI; the engine also supports editing them | Keeps history transparent | APPROVED |
| D-027 | Merchant id = slug of the name (`m-paknsave`) | Merchant memory without cross-device conflicts | APPROVED |
| D-028 | Occurrence state `pending` stores a known bill amount without paying/skipping | Bills with estimates (power) can be updated when the invoice arrives | APPROVED |

| D-029 | Receipt/bill images stored compressed in a server-only D1 table (not R2); metadata syncs, images fetched on demand; device keeps a local copy | Free with no card/sign-up; ~2,000+ receipts in 500 MB; portable to R2 later | APPROVED (routine; resolves Q4) |
| D-030 | OCR engine self-hosted under /ocr (copied from node_modules at build, not committed); CSP adds 'wasm-unsafe-eval' | Privacy, offline use, strict CSP | APPROVED |

| D-031 | **Rebrand to Fintree + glassmorphism makeover.** Visible name "Fintree" (finance + growth); sprout-from-a-coin mark on a jade glass tile; light "Grove" theme (pastel mesh, translucent blurred surfaces, slate-teal ink, jade accent) and "Dusk" dark theme; Bricolage Grotesque display + Geist text. Glass is opaque when the OS asks for reduced transparency or the browser lacks backdrop-filter. Infrastructure names (Worker `aurelle`, URL, packages, IndexedDB, cookies, `X-Aurelle` header) unchanged so the installed app, data and sign-in keep working | Owner request 2026-12-01: "change the name of the app to Fintree… use GLASSMORPHISM with light backgrounds… no neons… give it a nice logo… not another corporate logo". Supersedes the Atelier/Nocturne palette and Newsreader serif in 04_DESIGN_DIRECTION | APPROVED (owner) |
| D-032 | **Worker renamed `aurelle` → `fintree`**; app now at `https://fintree.aurelle-api.workers.dev`. Same D1 database (data unchanged). Sign-in username/password replaced (Wrangler secrets on the new Worker; values never in the repo). Devices sign in once again on the new origin | Owner 2026-12-01: "change the web address I dont mind signing in again… update the username… and password" | APPROVED (owner) |

## Owner answers

| ID | Question | Answer (2026-11-30) |
|---|---|---|
| Q1 | Credit card / BNPL for everyday spending? | **Mostly debit card** → D-020 |
| Q2 | iPhone or Android? | **iPhone** → D-019; Web Push only when installed to Home Screen (iOS 16.4+) |
| Q3 | Dietary preferences for seed recipes? | **Vegetarian, eggs allowed** → D-014 |
| Q4 | Receipt image storage | Deferred to Phase 7 (verify R2 sign-up requirements then) |
| Q5 | Offline/sync plumbing in Phase 1? | Delegated → **Yes** |
| Q6 | Proposed additions R1–R15 | Delegated → **Approved**, scheduled per DEVELOPMENT_PLAN.md |
| Q7 | Own a domain? | **No** → D-021 |
| Q8 | Private GitHub repo? | Delegated → local `git init` now; nothing is committed or pushed unless the owner asks |
