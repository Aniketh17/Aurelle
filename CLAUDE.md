# AURELLE — instructions for Claude

- Source of truth: `docs/00_MASTER_BRIEF.md`. Approved refinements: `docs/DECISIONS.md` (status APPROVED wins over the brief).
- Current phase and status: `DEVELOPMENT_PLAN.md`. Work only on the phase the owner has authorised; stop at phase boundaries with the Rule 10 report (brief §9).
- Never assume a library, table, API or deployment exists: inspect the repo first. Verify free-tier claims before relying on them.
- Financial rules live in `docs/01_PRODUCT_REQUIREMENTS.md` §3 and are implemented only in `packages/core` (integer cents, calendar dates, pure functions, Vitest).
- Ask before: paid dependencies, stack changes, design-system changes, significant new features, financial data-model changes, removing functionality.
- Keep README, ARCHITECTURE, DATABASE_SCHEMA, DEVELOPMENT_PLAN and CHANGELOG up to date with every change.
- Toolchain: Node 24 via fnm (`eval "$(fnm env --shell bash)" && fnm use 24`). Verify with `npm run check` (typecheck + all tests + build) before reporting work as done.
- Every write goes through a domain operation (`packages/contracts` schema → `apps/web/src/data/ops.ts` local apply → `apps/api/src/ops.ts` server apply). Keep the two apply functions in step and test both.
- Never commit secrets (`.dev.vars`, tokens). Commit only when the owner asks.
