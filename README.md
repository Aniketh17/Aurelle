# Fintree

*Grow your money, one day at a time.* (Codebase and infrastructure keep the original name `aurelle`.)

A private, single-user, mobile-first PWA that connects personal finance, budgets, bills, money owed between friends, shopping, household inventory, recipes and receipts. Built for daily use in Auckland, New Zealand (NZD).

> **Current state: all phases (0–10) complete and deployed** at `https://fintree.aurelle-api.workers.dev`. See [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md).

## Stack
React 19 · TypeScript · Vite · Tailwind CSS v4 · PWA (Workbox) · IndexedDB (Dexie) · Cloudflare Workers (Hono) · Cloudflare D1. Free tiers only; no bank integrations, no paid APIs.

```
apps/web          PWA (React)            → built to apps/web/dist, served by the Worker
apps/api          Cloudflare Worker      → /api/*, D1 migrations in apps/api/migrations
packages/core     pure domain engine     → money (integer cents), dates, ids
packages/contracts shared zod schemas    → operations & API payloads
docs/             product & design docs
```

## Requirements
- **Node 24** (pinned in `.node-version`). With fnm: `fnm use`. Wrangler/Vite/Vitest need Node ≥ 22.
- A free Cloudflare account (only for deploying).

## Run locally
```bash
fnm use                                   # Node 24
npm install
cp apps/api/.dev.vars.example apps/api/.dev.vars   # local username/password (git-ignored)
npm run db:migrate:local                  # creates the local D1 (SQLite) database
npm run dev                               # API on :8787, app on http://localhost:5173
```
Sign in with the `AURELLE_USERNAME` / `AURELLE_PASSWORD` from `apps/api/.dev.vars` (defaults: `me` / `local-dev-password`).

## Scripts
| Command | What it does |
|---|---|
| `npm run dev` | Worker (`wrangler dev`) + Vite with `/api` proxied |
| `npm test` | All test suites (core, contracts, API against real local D1, web data layer) |
| `npm run typecheck` | TypeScript across all packages |
| `npm run check` | typecheck + tests + production build |
| `npm run build` | Builds the PWA into `apps/web/dist` |
| `npm run deploy` | Builds and deploys the Worker + app to Cloudflare |
| `node scripts/generate-icons.mjs` | Re-renders PNG app icons from the SVG sprout mark (needs `npx playwright install chromium`) |

## First deploy (one time, ~10 minutes)
Run these from the project root; Wrangler opens a browser for login.
```bash
cd apps/api
npx wrangler login                        # authorise Wrangler with your Cloudflare account
npx wrangler d1 create aurelle-db         # copy the printed database_id …
#   … into apps/api/wrangler.jsonc → d1_databases[0].database_id
npx wrangler secret put AURELLE_USERNAME  # choose your username
npx wrangler secret put AURELLE_PASSWORD  # choose a long passphrase
cd ../..
npm run db:migrate:remote                 # creates the tables in the cloud database
npm run deploy                            # prints https://fintree.<your-subdomain>.workers.dev
```
If this is your first Worker, Wrangler asks you to pick a free `workers.dev` subdomain.

**On your iPhone:** open the URL in Safari → Share → **Add to Home Screen** → open Fintree from the Home Screen → sign in once. (The Home Screen app has its own storage, separate from Safari — sign in inside the app.)

**Backups:** Settings → Your data → *Download full backup* (Today reminds you monthly). Restore works only into an empty app. Cloudflare D1 Time Travel also keeps 7 days of point-in-time history: `npx wrangler d1 time-travel info aurelle-db`.

**End-to-end scripts** (with `npm run dev` running): `node scripts/e2e/<name>.e2e.mjs <screenshot-dir>` — onboarding, money, dashboard, shopping, pantry, receipts, recipes, insights, offline, a11y (axe), tour (screenshots).

To sign a device out: Settings → Sign out. To sign out every device: `npx wrangler d1 execute aurelle-db --remote --command "DELETE FROM devices"`. To change the password: `npx wrangler secret put AURELLE_PASSWORD`.

## Documents
| Document | Purpose |
|---|---|
| [docs/00_MASTER_BRIEF.md](docs/00_MASTER_BRIEF.md) | Owner's brief: the source of truth |
| [docs/01_PRODUCT_REQUIREMENTS.md](docs/01_PRODUCT_REQUIREMENTS.md) | Refined requirements, financial rules, problems & additions |
| [docs/02_INFORMATION_ARCHITECTURE.md](docs/02_INFORMATION_ARCHITECTURE.md) | Navigation, sitemap, Today priorities |
| [docs/03_USER_JOURNEYS.md](docs/03_USER_JOURNEYS.md) | Journeys and data flow diagrams |
| [docs/04_DESIGN_DIRECTION.md](docs/04_DESIGN_DIRECTION.md) | Visual concept, tokens, typography, motion |
| [docs/05_CLAUDE_DESIGN_BRIEF.md](docs/05_CLAUDE_DESIGN_BRIEF.md) | Prompts for Claude Design (optional exploration) |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Decision log & owner answers |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Technical architecture |
| [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) | Data model (implemented + planned) |
| [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) | Phases, status, acceptance criteria |
| [CHANGELOG.md](CHANGELOG.md) | Change history |

The live design-system specimen is in the app at **Settings → Design system**.
