# AURELLE — Development Plan

Phases follow [docs/00_MASTER_BRIEF.md §8](docs/00_MASTER_BRIEF.md). Each phase ends with a Rule 10 report recorded below.

> **2026-11-30 — owner instruction:** "continue building all the phases and interrupt only when you need something from me." Phases therefore run back-to-back; each still has its own report here and must pass `npm run check` (and be deployed) before the next starts. Rule 9 questions (paid services, stack/design-system/financial-model changes, removals) still stop for the owner.

Live app: https://aurelle.aurelle-api.workers.dev (deployed 2026-11-30).

## Status

| Phase | Name | Status |
|---|---|---|
| 0 | Product discovery & design | **Complete** — approved by owner delegation 2026-11-30 (design direction chosen by Claude, D-015) |
| 1 | Project foundation | **Complete** — deployed 2026-11-30 |
| 2 | Onboarding & user baseline | **Complete** — deployed 2026-11-30 (report below) |
| 3 | Financial engine | **Complete** — deployed 2026-11-30 (report below) |
| 4 | Financial dashboard | **Complete** — deployed 2026-11-30 (report below) |
| 5 | Shopping management | **Complete** — deployed 2026-11-30 (report below) |
| 6 | Household inventory | **Complete** — deployed 2026-11-30 (report below) |
| 7 | Receipts & documents | **Complete** — deployed 2026-12-01 (report below) |
| 8 | Recipes & meals | **Complete** — deployed 2026-12-01 (report below) |
| 9 | Insights & intelligence | **Complete** — deployed 2026-12-01 (report below) |
| 10 | Quality, security & release | **Complete** — 2026-12-01 (report below), incl. Fintree rebrand + glass makeover (D-031) |

---

## Phase 10 — report (2026-12-01)

**Implemented**
- **Backup & restore (R10):** `GET /api/backup/export` (every table, ordered by dependency, as one JSON file); `POST /api/backup/restore` only into an empty database, validated row by row and applied in one atomic batch. Settings → **Your data**: full backup, transactions as CSV, restore (shown only while the app is empty). Today shows a **monthly backup** reminder (after the first month; 30 days since the last export).
- **Fintree rebrand & glassmorphism makeover (D-031, owner request):** new name, sprout-from-a-coin logo and app icons, light "Grove" glass theme over a pastel mesh with a floating glass tab bar, glass cards/sheets/toasts, jade accents in place of black, Bricolage Grotesque + Geist; dark "Dusk" theme. Opaque fallbacks for reduced transparency / no backdrop-filter.
- **Accessibility:** amounts expose their spoken value through screen-reader text (not `aria-label` on spans); jade and faint-ink tokens tuned to WCAG AA. `scripts/e2e/a11y.e2e.mjs` runs axe-core (WCAG 2.0/2.1/2.2 A+AA) over 15 screens × light/dark.
- **Performance:** every route except Today is lazy-loaded (React Router `lazy`); main JS 742 → 724 KB raw / 219 KB gzip; screens 3–36 KB each; barcode (ZXing) and OCR (Tesseract) load only when used. All chunks are precached for offline use.
- **Offline:** `scripts/e2e/offline.e2e.mjs` records an expense with the network off, sees it locally + queued, reconnects, and confirms a second device receives it.
- **Security sweep:** API tests assert every data route returns 401 when signed out, every write needs the CSRF header (403), and responses are `no-store`, `DENY`-framed and `nosniff`.

| Gate criterion | Status | Evidence |
|---|---|---|
| Backup round-trip restores identical books | ✅ | `apps/api/test/release.test.ts`: export → wipe → restore gives identical balance, spending and IOUs; second restore refused (409); malformed backups rejected atomically (400, 0 rows written) |
| No critical accessibility violations | ✅ | axe-core: **0 violations** across 30 screen audits (was 18 before fixes) |
| Works offline and syncs | ✅ | offline e2e passes; second device sees the offline expense |
| No secrets shipped; dependencies audited | ✅ | `npm audit --omit=dev`: **0 vulnerabilities**. 4 moderate dev-only findings (minimatch ReDoS inside workbox-build, build time only; no non-breaking fix). Built `dist` scanned: no credentials; `.dev.vars` git-ignored |
| Point-in-time recovery available | ✅ | `wrangler d1 time-travel info aurelle-db` returns a live bookmark (Free plan: 7 days) |
| Design remains readable in light & dark | ✅ | `scripts/e2e/tour.e2e.mjs` screenshots reviewed (sign-in, Today, Money, Budgets, Lists, Pantry, Settings, Capture) |

Tests: **269 passing** (core 135 · contracts 63 · api 47 · web 24) + 11 end-to-end scripts.

**Known issues / later:** the visible name is Fintree but infrastructure keeps the `aurelle` names (Worker, URL `aurelle.aurelle-api.workers.dev`, cookies, IndexedDB) so the installed app and data keep working — renaming the Worker would change the URL and need re-install + sign-in. The Home Screen icon updates when the app is re-added. App lock (R14) and Web Push (R15) not built (owner chose minimal auth; in-app reminders only).

---

## Phase 9 — report (2026-12-01)

**Implemented**
- Core `insights.ts`: every function returns `Traced<T>` = value + **sources** (which records, counted) + **assumptions**: `comparePeriods`, `monthlyTrend`, `categoryWeekly` (groceries), `projectBalance` (day-by-day: actual today, then bills, expected pay, planned purchases and an everyday allowance from your real last-28-day average excluding scheduled bills; lowest point), `affordability` (comfortable / tight / not now from safe-to-spend), `weeklySurvival`, `reimbursementSummary` (incl. oldest outstanding age). Waste cost from Phase 6.
- Money → **Insights**: Can I afford it?, weekly allowance, end-of-month projection chart (solid “today”, dashed forecast, lowest point marked, zero line if it dips below), this period vs last by category, month-by-month spent vs income, grocery weeks + waste, owed between friends — each with “How is this calculated?”.

| Gate criterion | Status | Evidence |
|---|---|---|
| All displayed insights can be traced back to actual records or explicitly identified assumptions | ✅ | core: a test asserts every insight returns non-empty sources and assumptions; arithmetic tests for comparison totals, monthly trend, grocery weeks, projection (bills/pay/allowance exact, lowest point), affordability verdict bands, weekly survival, reimbursements, default allowance = real 28-day average. `scripts/e2e/insights.e2e.mjs`: 6 insight cards rendered, **6/6** disclosures list records and assumptions, affordability verdict shown, no errors |

Tests: **258 passing** (core 135 · contracts 63 · api 36 · web 24) + 8 end-to-end scripts. No migration this phase.

**Known issues:** projections assume bills and pay arrive exactly on schedule (stated); insights use whole-calendar months; no push notifications (in-app only, per R15).

## Phase 8 — report (2026-12-01)

**Implemented**
- Core `ingredients.ts`: 71 canonical ingredients with synonyms, dimensions, count↔gram weights, pantry-staple flags and rough NZ pack prices; deterministic product → ingredient mapping (longest whole-word match: “Oat milk 1L” → oat milk, not milk).
- Core `recipe-data.ts`: **30 curated vegetarian recipes (eggs allowed)**, everyday NZ ingredients, written for AURELLE (no licensing issues).
- Core `recipes.ts`: per-line status have / partial / missing / staple / optional-missing with unit conversion; ranking: can make now ▸ fewest missing ▸ uses expiring food ▸ cheapest to complete ▸ quicker; missing cost uses *your* last price when known, else the estimate (always labelled ≈).
- Migration 0009: `products.ingredient_id` (explicit override), `user_recipes`, `recipe_favourites`; operations `product.ingredient`, `recipe.upsert`, `recipe.favourite`.
- UI: Pantry → **Cook** (Suggested / Can make now / Favourites, ≤20-min filter, plain-language reasons), recipe sheet (ingredients with have/missing/staple marks and costs, method, favourite), **Add missing to shopping list** (creates mapped products), **I cooked this** → proposed deductions (earliest use-by first, count↔gram aware) → untick → confirm.

| Gate criterion | Status | Evidence |
|---|---|---|
| Recipe suggestions accurately reflect available and missing ingredients | ✅ | core 10 recipe tests (seed integrity & vegetarian check; omelette missing exactly feta; partial vs available; optional never blocks; ranking order; your price overrides estimate); web: deductions take exact amounts FEFO, never more than present, staples skipped. `scripts/e2e/recipes.e2e.mjs`: stocked → “Egg fried rice — You have everything”; cooked → eggs −3, rice −300 g exactly; omelette lists feta as missing → on the shopping list |

Tests: **250 passing** (core 127 · contracts 63 · api 36 · web 24) + 7 end-to-end scripts. Remote D1 at migration 0009.

**Known issues:** no in-app editor for your own recipes yet (the operation and storage exist; UI deferred); pack prices are estimates until you shop; cooking deducts at recipe quantities (scale by servings is not offered yet).

## Phase 7 — report (2026-12-01)

**Implemented**
- Core `receipts.ts`: deterministic NZ receipt parser (merchant from known stores/top lines, day-first and written dates with plausibility, TOTAL/BALANCE/EFTPOS total, GST, item lines with quantities and discounts, confidence score) and `matchReceipt` (same total ±50c, ±3 days, merchant similarity; never offers an already-linked transaction).
- Migration 0008: `documents` (unique SHA-256), server-only `document_files` (bytes), `document_links`, `product_aliases` (R11 learned wording).
- Operations `document.create` (duplicate image refused), `document.review` (the user's corrected reading), `document.link` (to a transaction, purchase or bill occurrence — creates no money; linking twice is a no-op), `document.archive`, `alias.set`.
- Worker `PUT/GET /api/documents/:id/file`: re-hashes uploaded bytes and refuses any mismatch or type change; signed-in + CSRF header.
- On-device pipeline: grayscale WebP/JPEG compression (~100–300 KB), SHA-256, **Tesseract.js self-hosted** (`/ocr/`, CSP `'self' 'wasm-unsafe-eval'`, cached by the service worker on first use, works offline after), local image copy in IndexedDB, upload during sync after the document record is accepted.
- UI: Capture → “Scan receipt or bill”; review sheet (image, merchant/date/total/GST, low-confidence hint) with **Attach to an existing expense**, **Record a new expense** (itemised via the checkout operation, optional pantry stocking, learned product wording) or simple, **Attach to a bill** (sets the occurrence's known amount), or **Just file it**; Receipts & bills page with viewer and archive.

| Gate criterion | Status | Evidence |
|---|---|---|
| A receipt can be uploaded, reviewed, corrected and linked to existing or new records without duplicate expenses | ✅ | contracts: attaching creates no transaction and no spending; second link is a no-op; duplicate image refused; bill occurrence link validated. api: file round-trip byte-exact; tampered bytes/type/unknown doc refused. `scripts/e2e/receipts.e2e.mjs` with **real OCR**: total read as $10.98 → Attach → expense count unchanged; same photo → refused; new receipt → exactly **one** new expense |

Tests: **234 passing** (core 117 · contracts 60 · api 36 · web 21) + 6 end-to-end scripts. Remote D1 at migration 0008.

**Decision D-029** (storage, resolving Q4): images in D1 rather than R2 — no card or sign-up needed, ~2,000+ receipts within the free 500 MB; migrate to R2 later if needed. **Bug fixed:** the server's column-name guard rejected names with digits (`sha256`).

**Known issues:** OCR accuracy on crumpled/thermal receipts will be lower than on clean images — every field stays editable and the parser flags low confidence; PDF bills can be filed but not read (images only); the first scan downloads ~15 MB once.

## Phase 6 — report (2026-11-30)

**Implemented**
- Core `inventory.ts`: stock across lots and units, first-expiring-first-out consumption planning with unit conversion, expiring-soon, low-stock, waste cost (R6), and an audit check (lot = initial + Σ movements).
- Migration 0007: `locations` (Pantry, Fridge, Freezer, Bathroom, Laundry, Cleaning — seeded and synced), `inventory_lots`, `inventory_movements`.
- Operations `inventory.add`, `inventory.consume` (consume/cook/discard/expire; per-lot allocations re-validated), `inventory.adjust` (count, use-by, place — audited), `product.stock` (low-stock threshold, default place). `checkout` can now stock the pantry in the same atomic operation (lot + purchase movement linked to the purchase item, with cost).
- UI: Pantry “What you have” (filters: all / expiring / running low / by place; quantities in real units; nearest use-by), item sheet (lots with edit, use some in any compatible unit, used it all, throw out → waste, low-stock reminder, add to shopping list), add-to-pantry sheet (reuses an existing product by name; scan → confirm → add). Checkout “Put bought items in the pantry” (default on). New list items become products automatically. Today “At home” section: expiring within 2 days and running low.

| Gate criterion | Status | Evidence |
|---|---|---|
| Purchases and consumption update inventory quantities correctly | ✅ | core 7 inventory tests; contracts: checkout stocks 2×2 L with different use-by dates → 4 L; using 2,500 ml takes the earlier lot first (2 L + 0.5 L); over-consumption refused; discard → waste $4.50; adjust audited; **lot = initial + Σ movements holds after every step**. `scripts/e2e/pantry.e2e.mjs`: checkout → item in pantry (×1); 2 L − 500 ml → **1.5 L**; used it all → removed |

Tests: **218 passing** (core 108 · contracts 56 · api 33 · web 21) + 5 end-to-end scripts. Remote D1 at migration 0007.

**Bug found and fixed:** adding an item by typing an existing product’s name created a duplicate product — now reuses it.

**Known issues:** use-by dates are not captured at checkout (set them in Pantry); no automatic “expired” sweep — expired lots are flagged until you mark them used or thrown out.

## Phase 5 — report (2026-11-30)

**Implemented**
- Core `units.ts`: g/kg/ml/L/each with exact in-dimension conversion, friendly formatting, pack-size parsing ("6 x 330ml", "1,5 kg", "12 pack"), unit prices.
- Migration 0006: products (unique barcode), shopping_lists, list_items (need/low/out/optional × open/in_cart/bought/skipped), purchases (one per transaction, UNIQUE), purchase_items, price_observations, server-only barcode_cache.
- Operations `product.upsert`, `list.upsert`, `list_item.upsert/delete`, and **`checkout`**: one atomic operation → ONE expense with lines grouped by category (bag fees/discounts folded in so it equals the receipt), the itemised purchase, price history, list items marked bought. Refuses a repeated purchase/transaction id AND items already bought (so a double tap with fresh ids still can't duplicate).
- Worker `GET /api/lookup/barcode/:code` (signed-in only): Open Food Facts → Open Products Facts fallback, custom User-Agent, 30-day D1 cache; only the barcode number leaves AURELLE.
- UI: Lists (active lists with expected totals, new list with store and spend limit, past shops), list in shop mode (sticky totals: list / in cart / limit or groceries budget left; add by typing with product suggestions or by scanning; big tick targets; priority groups; item editor with quantity, units, expected & actual price), barcode scanner (native BarcodeDetector or lazy-loaded ZXing on iPhone; manual entry; camera-denied guidance), product confirmation from lookup, checkout sheet (prices, receipt total, difference explained, nothing saved before Confirm).

| Gate criterion | Status | Evidence |
|---|---|---|
| A completed purchase correctly creates a financial transaction without duplication | ✅ | contracts: checkout → exactly one expense split by category; retry with same ids refused; retry with new ids refused (“already bought”); totals must add up. api: same on real D1 incl. idempotent retry. `scripts/e2e/shopping.e2e.mjs`: list of 3 → checkout with $0.20 bag fee, **Confirm double-tapped** → exactly **1** expense ($10.18) |

Tests: **206 passing** (core 101 · contracts 51 · api 33 · web 21) + 4 end-to-end scripts. Remote D1 at migration 0006.

**Known issues:** free-text items (no product) are categorised as Groceries at checkout; pantry stocking from checkout comes with Phase 6; real-camera scanning can only be verified on the iPhone.

## Phase 4 — report (2026-11-30)

**Implemented**
- Core `dashboard.ts`: **safe-to-spend** with itemised lines and stated assumptions (horizon = day before next expected pay, else period end; reserves buffer, unpaid/overdue bills, planned purchases, unspent *essential* budgets, money I owe; never counts expected income or money owed to me; per-day figure floored), period summary, 8-week weekly spending, month summary, recent transactions.
- Operations `budget.set` (versioned from the current period; 0 removes) and `planned.upsert` (R7); migration 0004 `planned_expenses`.
- Today redesigned: safe-to-spend hero with “How is this worked out?” breakdown sheet, available balance + owed/owe, balance-check reminder, needs-attention bills, this-period ribbon with warnings, coming up, recent activity, weekly bars.
- Money → **Budgets** tab: period card + ribbon, per-category progress (ok/warn/over in words), unbudgeted categories with spend, budget editor, planned purchases. Settings → **Accounts** (add with opening balance, rename, spendable, archive) and **Categories** (add, rename, essential/lifestyle, colour, icon, archive).

| Gate criterion | Status | Evidence |
|---|---|---|
| Dashboard figures match the underlying transaction data | ✅ | `apps/web/src/data/dashboard.test.ts`: real operations through the planner → `computeDashboard` → each figure (balance, period spending, budget progress, owed/owe, safe-to-spend lines, weekly totals) equals a naive recount of raw rows. Core: design-brief person = **$529.01**, 9 days, every line itemised. `scripts/e2e/dashboard.e2e.mjs`: breakdown sheet lines sum to the hero figure in the real app; budget set from the UI |

Tests: **191 passing** (core 96 · contracts 46 · api 28 · web 21) + 3 end-to-end scripts. Remote D1 at migration 0005.

**Bug found and fixed:** onboarding dated budgets from the *next* payday, so they didn't apply to the current period. Builder fixed (budgets start at the period containing the balance date) + data-fix migration 0005 that re-dates onboarding budgets and re-syncs them (the live database had not been onboarded yet, so no real data was affected).

**Known issues:** charts are custom SVG (lighter than Recharts; Recharts considered for Phase 9 trends if needed). Budget period type can’t be changed after setup yet.

## Phase 3 — report (2026-11-30)

**Implemented**
- **Engine (`packages/core`)** — `ledger.ts` (transaction/line invariants per kind, balances, spending attribution incl. splits, i-owe IOUs, write-offs and refunds, income, adjustments, IOU outstanding, people balances, oldest-first settlement allocation), `periods.ts` (weekly/fortnightly/monthly periods anchored on payday, budget versions in force, budget status ok/warn/over), `obligations.ts` (occurrence states upcoming/due/overdue/paid/skipped, known-amount overrides, unpaid obligations to a horizon, bill/pay matching).
- **One planner for every write (`packages/contracts/src/planner.ts`, D-024)** — 19 operations: `txn.record/update/delete/restore`, `iou.record`, `settle.record`, `iou.write_off`, `occurrence.set`, `transfer.record`, `balance.check`, `person.upsert`, `category.upsert/archive`, `schedule.upsert/archive`, `account.create/update`, plus Phase 1–2 ops. Server (D1) and phone (IndexedDB) run the identical planner through a `Reader`; rows are schema-validated before writing.
- **Migration 0003** — people, merchants, transaction_lines (category XOR person CHECK), ious, settlements, occurrence_states (UNIQUE schedule+date ⇒ a bill can be paid once), balance_checks.
- **UI** — Capture: Expense (merchant memory, category chips, split with friends incl. new people and even split, "Is this your Rent due Fri?" bill match, edit), Income (expected-pay match), Someone paid for me, Transfer, Balance check (difference → labelled adjustment). Money: Activity (search, day groups with "spent", your-share labels, detail with edit/delete + Undo), Bills (needs attention, next 30 days with Mark paid / Skip + Undo, add/edit/stop bills & expected income), People (owed/owe totals, history, Settle up with part-payments, forgive → counts as spending). Today: live balance via engine, needs-attention bills, Mark paid, balance-check reminder.

| Gate criterion | Status | Evidence |
|---|---|---|
| All financial calculations pass automated tests, including reimbursements, refunds, adjustments and recurring obligations | ✅ | core 84 tests (brief’s $60 meal, reverse IOU, refunds incl. cross-month, adjustments, transfers, write-offs, signs & line invariants, periods, budgets, obligations, matching); contracts 42 operation tests replaying scenarios through the planner then checking with the engine; api 28 incl. a full month on real D1 (bank $910.00, cash $80.00, spending $335.00, people balances exact; double-paying rent and deleting a repaid expense refused) |
| Works in the real app | ✅ | `scripts/e2e/money.e2e.mjs`: split dinner → Activity “your share $20.00” → rent Mark paid → Alex settles → balance check $900 → Today **$940.00**, survives reload, zero console errors |

Tests: **169 passing** (core 84 · contracts 42 · api 28 · web 15) + 2 end-to-end scripts. Remote D1 at migration 0003; deployed.

**Bugs found and fixed during the phase:** sheets cancelled the next sheet when closed in code (native `close` event) — fixed in `Sheet`; `npm run dev` left wrangler/vite orphaned on Windows — now kills the process tree; balance-check column name mismatch caught by types.

**Known issues / not yet built**
- Budgets screen, safe-to-spend and dashboard summaries → Phase 4. Category and account management screens in Settings → Phase 4 (operations already exist and are tested).
- Over-payment of a debt is refused (01_PRODUCT_REQUIREMENTS §3.4 proposed a reverse IOU) — see D-025.
- Editing a bill’s first date re-dates its whole series (paid occurrences keep their payments).

## Phase 2 — report (2026-11-30)

**Implemented**
- Migration `0002_baseline.sql`: settings preferences columns; `accounts`, `categories` (17 system categories seeded + change-log so every device receives them), `transactions` (one opening balance per account enforced by a partial unique index), `schedules`, `budgets`, `stores`.
- Operation `onboarding.complete`: the whole baseline in one atomic D1 batch; refused if setup is already complete. Rows are built by one shared pure function (`onboardingRows`, packages/contracts) used by both client and server.
- `settings.patch` extended (buffer, warnings, threshold, timezone, date format, balance-check interval, shopping frequency).
- Core: recurrence engine (weekly / fortnightly / monthly with month-end clamping / yearly with 29 Feb, intervals, end dates) — built now because Today's "Coming up" needs it; Phase 3 reuses it.
- Web: 9-step guided setup at `/setup` (You · Balance · Income · Bills · Budgets · Buffer · Pantry · Shopping · Review); per-step validation with focused errors; progress saved on the device after every change (resume from Today); steps 3–8 skippable and skipping clears that step's data; "Review & finish" from any step after the essentials; review distinguishes *Actual* opening balances from *Expected* income and *Scheduled — not yet paid* bills; completion moment. Today shows the actual available balance and the next 14 days of scheduled items (estimates and expected pay in forecast style). Settings → Money edits buffer and warnings. Mobile Settings button (owner-reported gap).
- Sync: generic pull for all synced tables with schema validation per row.

| Gate criterion | Status | Evidence |
|---|---|---|
| Complete onboarding, refresh, configuration retained | ✅ Verified | `scripts/e2e/onboarding.e2e.mjs`: full flow in Chromium (iPhone 15 profile) incl. a validation error, reload → balance $1,324.60 and Rent in Coming up; a second fresh browser sees the same baseline from the server; zero console errors |

Tests: **107 passing** (core 51 · contracts 19 · api 22 · web 15) + the end-to-end script. Deployed; remote D1 at migration 0002.

**Decisions made within the phase:** budget period is asked on the Budgets step (it is needed to enter amounts) rather than in Preferences; the Pantry step offers *start empty / later* only — essentials and receipt import arrive with their phases; the period anchor is the next payday when the period matches the pay cycle, otherwise the balance date.

**Known issues**
- A second device that has never synced could start setup before its first pull finishes; the server refuses a second completion and the device would then show the server's data after sync. Low risk for a one-phone app.
- Editing accounts, bills and budgets after setup arrives with Phases 3–4 (Bills and Budgets screens).

## Phase 1 — report (2026-11-30)

| Gate criterion | Status | Evidence |
|---|---|---|
| Runs locally | ✅ Verified | `npm run dev`; Playwright drove sign-in (wrong + right password), Today, Settings (name + theme saved, synced to D1, reflected in greeting), Capture sheet, Money, Design specimen on an iPhone 15 viewport (light & dark) and 1440 px desktop. No unexpected console errors |
| Working database connection | ✅ Verified locally | `/api/health` → `{ ok: true, db: { ok: true, migrations: ["0001_foundation.sql"] } }` via the Vite proxy; 15 API tests against real local D1 |
| Can be deployed to the free tier | ✅ Bundle verified · ⏳ not yet deployed | `wrangler deploy --dry-run` bundles Worker + 24 assets (141 KiB gzip) with `DB` and `ASSETS` bindings. A real deploy needs the owner's Cloudflare login — README → *First deploy* |

Tests: **67 passing** (core 42 · contracts 6 · api 15 · web 4). `npm run check` (typecheck + tests + build) is green.

**Known issues / follow-ups**
- Main JS chunk is 560 KB (174 KB gzip): React, zod, router, Dexie. Acceptable for an offline-cached PWA; revisit in Phase 10 (`zod/mini` on the client, route splitting).
- Capture actions and "Begin setup" are visible but disabled and labelled as coming later.
- iOS-only behaviour (Home Screen install, safe areas, cookie persistence in standalone mode) can only be confirmed on the real iPhone after deploy.
- D1 Time Travel retention on the Free plan: confirm after deploy.

## Phase 0 — deliverables & acceptance criteria

| # | Deliverable | Location | Acceptance criteria | Status |
|---|---|---|---|---|
| 0.1 | Refined product requirements | [docs/01_PRODUCT_REQUIREMENTS.md](docs/01_PRODUCT_REQUIREMENTS.md) | Architectural problems identified with resolutions; financial rules precise enough to write tests from; additions listed for approval | Done (draft) |
| 0.2 | User journeys | [docs/03_USER_JOURNEYS.md](docs/03_USER_JOURNEYS.md) | Covers onboarding, daily capture, split/reimburse, obligations, grocery run, receipts, bills, cooking, affordability, reconciliation, expiry; each lists records written | Done (draft) |
| 0.3 | Information architecture & navigation | [docs/02_INFORMATION_ARCHITECTURE.md](docs/02_INFORMATION_ARCHITECTURE.md) | Every module reachable; mobile & desktop navigation defined; Today priorities defined | Done (draft) |
| 0.4 | Data flow diagrams | [docs/03_USER_JOURNEYS.md](docs/03_USER_JOURNEYS.md), [ARCHITECTURE.md](ARCHITECTURE.md) | System flow, sync flow, checkout & recipe flows diagrammed | Done (draft) |
| 0.5 | Database entities & relationships | [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) | Every journey's writes map to tables; invariants stated; phase per table | Done (draft) |
| 0.6 | Technical architecture proposal | [ARCHITECTURE.md](ARCHITECTURE.md) | Stack, sync, auth, security, free-tier limits (verified), backup, portability | Done (draft) |
| 0.7 | Design direction & token proposal | [docs/04_DESIGN_DIRECTION.md](docs/04_DESIGN_DIRECTION.md) | Concept, tokens, type, motion, components, voice, responsive rules | Done (draft) |
| 0.8 | Claude Design prompts | [docs/05_CLAUDE_DESIGN_BRIEF.md](docs/05_CLAUDE_DESIGN_BRIEF.md) | Context prompt + 10 sequenced prompts with consistent, arithmetically correct sample data | Done |
| 0.9 | Design system (approved) | `apps/web/src/styles/tokens.css`, in-app Settings → Design system | Direction chosen | Done — chosen under owner delegation (D-015) |
| 0.10 | Core screen designs, mobile & desktop | Built directly in code, phase by phase | — | Owner skipped separate Claude Design exploration; the brief remains available |
| 0.11 | Decisions & open questions resolved | [docs/DECISIONS.md](docs/DECISIONS.md) | Answered or delegated | Done |

**Phase 0 gate:** owner approves product architecture (0.1–0.6, D-003 in particular) and visual direction (0.9–0.10).

---

## Scope notes for later phases (from Phase 0 analysis)

- **Phase 1** (done): core & contracts packages, IndexedDB + outbox + `/api/ops` + `/api/changes` plumbing, once-per-device sign-in (D-022), design tokens & component library.
- **Phase 2** writes everything through one `CompleteOnboarding` op; per-step progress saved locally.
- **Phase 3** delivers the engine in `packages/core` with Vitest suites for: balances, all 8 transaction kinds, splits & rounding, IOUs (partial, multi, write-off, over-payment), refunds, transfers, adjustments/balance checks, recurrence (month-end, leap years, fortnightly anchors, DST-agnostic dates), budget periods, occurrence matching. Includes accounts/transfers (R1), balance check (R2), merchant memory (R4).
- **Phase 4** includes Quick Capture polish (R3), planned expenses (R7), undo/trash (R8), safe-to-spend breakdown.
- **Phase 5** includes price history (R5), barcode proxy.
- **Phase 6** includes waste tracking (R6), staples flag (R12).
- **Phase 7** decides storage (Q4); learned mappings (R11).
- **Phase 8** seed recipes (Q3), cook-to-deduct (R13).
- **Phase 9** "How is this calculated?" on every insight.
- **Phase 10** export/import round-trip test (R10), app lock (R14), global search/command palette (R9) if not earlier, optional Web Push (R15).
