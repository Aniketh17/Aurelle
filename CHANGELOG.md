# Changelog

All notable changes to Fintree (formerly AURELLE). Format: [Keep a Changelog](https://keepachangelog.com/); dates in NZ time.

## [Unreleased]

### Changed — 2026-12-01 · New address (D-032)
- App moved to https://fintree.aurelle-api.workers.dev (Worker `fintree`); new sign-in credentials. Same data.

### Changed — 2026-12-01 · Fintree (D-031)
- Renamed the app to **Fintree**; new sprout-from-a-coin logo and app icons.
- Glassmorphism makeover: light "Grove" theme (pastel mesh, glass cards, floating glass tab bar, glass sheets and toasts), "Dusk" dark theme, jade accents replace black, Bricolage Grotesque + Geist type.

### Added — 2026-12-01 · Phase 10 (quality, security & release)
- Full JSON backup, CSV export, restore into an empty app; monthly backup reminder on Today.
- Accessibility audit (axe-core) with fixes — 0 WCAG AA violations; offline-sync and visual-tour e2e scripts.
- Route-level code splitting; security sweep tests for every API route.

### Added — 2026-12-01 · Phase 9 (insights)
- Traceable insights engine (sources + assumptions on every figure): comparisons, trends, grocery analysis, balance projection, affordability, weekly allowance, reimbursements.
- Money → Insights with “How is this calculated?” on every card.

### Added — 2026-12-01 · Phase 8 (recipes & meals)
- 71 canonical ingredients, 30 vegetarian recipes, deterministic pantry matching and ranking.
- Cook tab with reasons, favourites, add-missing-to-list and cook-to-deduct (migration 0009).

### Added — 2026-12-01 · Phase 7 (receipts & documents)
- Deterministic receipt parser and receipt-to-transaction matching; documents, files, links, learned aliases (migration 0008).
- On-device OCR (self-hosted Tesseract.js), image compression and fingerprinting, verified uploads.
- Scan receipt/bill: attach, record (itemised with pantry), attach to bill, or file; Receipts & bills page.

### Added — 2026-11-30 · Phase 6 (household inventory)
- Inventory engine (FEFO, units, low stock, waste, audit); locations, lots and movements (migration 0007).
- Pantry screen, stock sheets, add/scan to pantry; checkout stocks the pantry; Today “At home”.

### Added — 2026-11-30 · Phase 5 (shopping)
- Units engine; products, lists, purchases, price history (migration 0006); single-operation checkout that records one expense.
- Barcode lookup via the Worker (Open Food/Products Facts, cached) and camera scanning (ZXing on iPhone).
- Lists, shop mode with live totals, checkout sheet, shopping history.

### Added — 2026-11-30 · Phase 4 (financial dashboard)
- Safe-to-spend with itemised breakdown and assumptions; Today dashboard (budgets ribbon, bills, recent, weekly spending).
- Budgets tab with progress and versioned budget editing; planned purchases (migration 0004); account and category management in Settings.

### Fixed
- Onboarding budgets now apply to the current period (migration 0005 re-dates existing ones).

### Added — 2026-11-30 · Phase 3 (financial engine)
- Core engine: ledger (balances, spending attribution, IOUs, settlements, write-offs, refunds, adjustments), budget periods & status, bill occurrences & matching.
- Shared operation planner with 19 operations; migration 0003 (people, merchants, lines, IOUs, settlements, occurrence states, balance checks).
- Capture: expense with split & bill matching, income, someone-paid-for-me, transfer, balance check. Money: Activity, Bills, People. Today: needs-attention bills and balance-check reminder.
- End-to-end money test script.

### Fixed
- Closing one sheet no longer cancels the next; `npm run dev` stops all child processes on Windows; toasts no longer stack.

### Added — 2026-11-30 · Phase 2 (onboarding & baseline)
- Guided 9-step setup with saved progress, validation, skippable optional steps and a review that separates actual money from scheduled and expected amounts.
- Accounts, system categories, opening-balance transactions, schedules, budgets and stores (migration 0002), created atomically by `onboarding.complete`.
- Recurrence engine in core; Today shows actual available balance and the next 14 days of bills and paydays.
- Settings → Money (buffer, warnings); Settings button on mobile.
- End-to-end onboarding test script (`scripts/e2e/onboarding.e2e.mjs`).

### Added — 2026-11-30 · Phase 1 (project foundation)
- npm-workspaces monorepo on Node 24: `apps/web`, `apps/api`, `packages/core`, `packages/contracts`.
- `packages/core`: integer-cent money (parse, format, typographic parts, exact even splits), DST-safe calendar dates, UUIDv7 — 42 tests.
- `packages/contracts`: zod schemas for errors, health, sign-in, settings, operations, push/pull — 6 tests.
- `apps/api` (Cloudflare Worker, Hono): `/api/health` (D1 check), sign-in once per device (fixed credentials from Wrangler secrets, hashed device token cookie, rate limiting, CSRF defences), idempotent `/api/ops`, paginated `/api/changes`; D1 migration `0001_foundation.sql` — 15 integration tests against real local D1.
- `apps/web` (React 19 PWA): Atelier/Nocturne design tokens, Newsreader + Geist (self-hosted), component library (Amount actual/forecast, Button, Sheet, Toast+Undo, Segmented, Field, Section, ListRow, Ribbon, EmptyState, Skeleton, StatusBanner, Monogram), app shell (mobile tab bar + gold Capture button, desktop rail), routes (Today, Money, Lists, Pantry, Settings, Design specimen, 404), error boundaries, offline banner, IndexedDB local copy + outbox + sync, settings round-trip (name, theme), PWA manifest + service worker + PNG icons — 4 data-layer tests.
- Security headers / CSP via `_headers`, `noindex`, `robots.txt`.
- Docs: README setup & deploy guide; architecture, schema and decision log updated.

### Changed
- Auth: passkeys plan (D-007) replaced by fixed username/password, once per device (D-022), at the owner's request.
- Sample data in design docs made vegetarian (owner preference, D-014).

### Added — 2026-11-30 · Phase 0 (documentation)
- Master brief recorded as source of truth (`docs/00_MASTER_BRIEF.md`).
- Refined product requirements, information architecture, user journeys & data flows.
- Proposed technical architecture and database schema.
- Design direction and Claude Design brief (10 prompts).
- Decision log with open questions; development plan with Phase 0 acceptance criteria.
