# AURELLE — Refined Product Requirements (Phase 0)

> Builds on [00_MASTER_BRIEF.md](00_MASTER_BRIEF.md). This document records **what the brief implies but does not say**, the problems it would cause if built literally, and the precise rules the implementation must follow.
> Items marked **[PROPOSED]** are my additions/clarifications awaiting your approval at the Phase 0 gate. Items marked **[QUESTION]** need your answer (collected in [DECISIONS.md](DECISIONS.md)).

---

## 1. Product principles (derived)

1. **The ledger is the truth.** Every number on screen is derived from recorded events (transactions, schedules, inventory movements). No stored "balance" field is ever edited directly.
2. **Actual ≠ forecast.** Actual figures and estimated figures are visually and semantically distinct everywhere — in the data model, API, and UI.
3. **Nothing happens silently.** Recurring obligations, OCR results, barcode lookups and recipe deductions are always *proposals* the user confirms.
4. **One event, one record.** Each real-world payment exists exactly once. Receipts, shopping lists and bills *attach to* it; they never duplicate it.
5. **Capture must be faster than forgetting.** Logging a typical expense must take ≤ 3 taps + amount entry (~5 seconds). If AURELLE is administrative work, it will be abandoned.
6. **Calm, not guilt.** Warnings are informative and proportionate. No red alarm walls.

---

## 2. Architectural problems in the brief and how we resolve them

| # | Problem if built literally | Resolution |
|---|---|---|
| P1 | "Balance" and "expense" are treated as one number. The shared-meal example ($60 paid, $20 personal) proves they are different. | Separate **cash movement** (transaction amount, affects balance) from **attribution** (allocation lines: my categories vs. amounts owed by others). Spending reports use attribution; balances use cash. See §3. |
| P2 | "When I owe somebody money" has no cash movement at the time of the expense, so a naive model can't record it. | **IOU records** exist independently of transactions. An IOU where *I owe* records my personal expense (category) with no balance change; paying it back later is a *settlement*, not an expense. |
| P3 | Recurring expenses "must not silently duplicate" — but the brief also wants rent reflected in budgets and projections. | **Schedules** generate *virtual occurrences* (obligations). An occurrence becomes "paid" only by **linking** it to a real transaction. Never auto-posted. When you record an expense that resembles a due occurrence, AURELLE asks "Is this your rent due 3 Dec?" |
| P4 | Offline-first + sync is listed in Phase 10, but retrofitting sync onto a server-ID, server-authoritative app is a rewrite. | From Phase 1: client-generated IDs (UUIDv7), `updated_at`/`deleted_at` on every row, idempotent write operations, server change sequence. Full offline UX is completed later, but the data model is sync-ready from day one. See [ARCHITECTURE.md](../ARCHITECTURE.md). |
| P5 | Floating-point money. | All money stored as **integer cents** (`INTEGER`). All arithmetic in the shared core library. Rounding rules explicit (§3.8). |
| P6 | Dates & time zones. Pacific/Auckland has DST; storing a "date" as a UTC timestamp shifts transactions across days. | Transaction/due dates are **calendar dates** (`YYYY-MM-DD`) in the user's time zone. Audit timestamps (`created_at`) are UTC ISO-8601. |
| P7 | Cloudflare Workers Free has a **10 ms CPU limit per request**. Password hashing (PBKDF2/scrypt/argon2 at safe cost) and OCR cannot run there. | Auth via **passkeys (WebAuthn)** — verification is one signature check. Recovery via high-entropy recovery codes (SHA-256 is safe for high-entropy secrets). OCR runs **in the browser**. All heavy computation (budgets, projections, matching) runs client-side in the shared core; server validates and stores. |
| P8 | No bank integration ⇒ the app's balance **will drift** from reality (forgotten coffees, card fees). The brief has "manual adjustments" but no workflow. | **[PROPOSED] Balance check**: a gentle prompt (weekly by default) "What does your bank app say?" — AURELLE computes the difference and offers a single labelled *Reconciliation adjustment*. This is the key reliability feature of a manual-entry app. |
| P9 | "Starting balance" for one account, but "cash or other balances to track separately". Taking $100 cash out of the bank is neither income nor expense. | **Accounts** (bank, cash, savings, credit card, other) + **transfers** between them. Safe-to-spend includes only accounts flagged "spendable". |
| P10 | Inventory "quantity + unit" with recipes needing "2 eggs, 200 g rice, 1 cup milk" — counts, mass and volume don't convert without product knowledge. | Units have a **dimension** (mass/volume/count). Conversions within a dimension are exact; across dimensions only via per-ingredient factors (e.g. 1 egg ≈ 50 g). Products may have a pack size (1 pack = 6 rolls). |
| P11 | Recipe matching against product names ("Brand Blue Milk 2L" vs recipe "milk") won't work by string matching. | **Canonical ingredients** (with synonyms) sit between products and recipes. A product maps to an ingredient once; matching is deterministic. |
| P12 | "Locally stored recipe dataset" — most large datasets are unstructured, non-commercial-licensed, or both. | Start with a **curated seed set (~60–100 recipes)** with structured ingredients, authored/adapted for this app, plus user-created recipes. Optional import adapters later (e.g. TheMealDB — licence to be checked before use). |
| P13 | OCR expectations. Thermal supermarket receipts use abbreviations ("PANEER BLK 200G"); Tesseract line-item accuracy will be mediocre. | Phase 7 targets: merchant/date/total reliably suggested; line items **best effort** with fast correction UI and learned mappings ("PANEER BLK 200G" → Paneer, remembered). Never auto-commit. |
| P14 | Receipt image storage. D1 free = 500 MB per DB; R2 free tier exists but may require adding a payment method (unverified). | Client-side compression (grayscale WebP, ~100–250 KB). Storage backend chosen in Phase 7 after verification. Documents also kept in IndexedDB. **[QUESTION Q4]** |
| P15 | Budgeting period vs. income cycle. A monthly budget with fortnightly pay and weekly rent creates confusing "month" numbers (some months have 5 rents). | Budget period is configurable (weekly / fortnightly / monthly) with an **anchor date** (e.g. payday). Projections always use the **actual occurrences** in a period, never "×4.33". Monthly *equivalents* (×52/12) appear only as labelled estimates. |
| P16 | Editing history. If a past transaction is edited, budgets/reports for that period change — acceptable, but deletes must be recoverable. | Soft delete + **Undo** toasts; deleted items retained 30 days. Opening balance is editable but its change is shown in history. |

---

## 3. Financial model rules (precise)

### 3.1 Accounts
- Types: `bank`, `cash`, `savings`, `credit`, `other`. Each has a currency (NZD default; multi-currency **not** supported in v1).
- `is_spendable` flag — included in "Available" and safe-to-spend. Savings default false.
- Balance(account, date) = Σ transaction amounts on that account with `date ≤ date` (not deleted). Opening balance is itself a transaction.

### 3.2 Transaction kinds (cash movements)
| Kind | Sign | Counts as income? | Counts as spending? |
|---|---|---|---|
| `opening_balance` | ± | No | No |
| `income` | + | Yes | No |
| `expense` | − | No | Via its allocation lines (my share only) |
| `refund` | + | No | Reduces spending in the refunded category (linked to original where known) |
| `reimbursement_received` | + | No | No — settles IOUs owed to me |
| `settlement_paid` | − | No | No — settles IOUs I owe (my expense was recognised when the IOU was created) |
| `transfer` | ± pair | No | No — two linked rows, sum to zero |
| `adjustment` | ± | No | No — reconciliation; reported separately as "Unreconciled difference" |

### 3.3 Allocation lines (attribution)
An `expense` has one or more lines. Σ lines = |amount|. Each line is either:
- **Mine** → category (e.g. Eating out $20), or
- **For a person** → creates an IOU "Alex owes me $20".

Simple expenses have a single "mine" line created automatically — the user never sees "lines" unless splitting.

### 3.4 IOUs and settlements
- IOU: person, direction (`owed_to_me` | `i_owe`), amount, date, description, origin.
- `i_owe` IOUs carry a category: this **is** my expense recognition (e.g. friend paid for dinner, my share $25 → Eating out +$25, balance unchanged).
- Settlement allocations link a payment (or a non-cash event) to one or more IOUs, supporting partial and multi-IOU repayment.
- Outstanding(IOU) = amount − Σ settlements. Person balance = Σ outstanding (owed_to_me) − Σ outstanding (i_owe).
- **Write-off** (forgive a debt owed to me): converts the outstanding amount into my personal expense in a chosen category. **Over-payment** creates a reverse IOU.

**Worked example (brief's case):** pay $60 → balance −$60; lines: Mine/Eating out $20, Alex $20, Sam $20. Spending this month: $20. Alex pays $20 → balance +$20, `reimbursement_received`, Alex settled, income unchanged.

### 3.5 Spending definition
Spending(period, category) = Σ "mine" lines of expenses in period + Σ `i_owe` IOU amounts in period + Σ write-offs − Σ refunds in period. Adjustments excluded (shown separately).

### 3.6 Schedules and occurrences
- Frequency: weekly, fortnightly, monthly (day N, or "last day"), yearly, custom (every N days/weeks/months). Day-of-month > month length → last day of month.
- Amount may be **fixed** or **estimated** (electricity). Estimated amounts render as forecasts.
- Occurrence states: `upcoming`, `due` (today), `overdue`, `paid` (linked to transaction), `skipped`. Only `paid` touches the ledger, and only through the linked transaction.
- Editing a schedule affects **future** occurrences only.
- Income schedules work identically (expected income → `received` when linked). Irregular income has no schedule; it is simply recorded.

### 3.7 Budgets
- Budget = (category or overall, period type, amount, effective_from). Versioned — changing a budget doesn't rewrite history.
- Remaining = budget − spending in current period. Progress = spending / budget.
- Fixed obligations (rent etc.) show as **committed** within budget views, separate from discretionary.
- Warnings at configurable threshold (default 80 %) and at 100 %. **[PROPOSED]** No rollover in v1.

### 3.8 Safe-to-spend (definition — must be shown with its breakdown)
Horizon = from today until the next expected income date (or end of current budget period if no income schedule).
```
Safe to spend = Σ spendable account balances
              − emergency buffer
              − unpaid obligations due within horizon (incl. overdue)
              − planned expenses within horizon
              − remaining budget of "essential" categories (e.g. groceries, transport) for the horizon
              − amounts I owe (optional toggle, default on)
```
- Expected income is **never** counted (horizon ends at payday — conservative by design).
- Money owed *to* me is **not** counted until received.
- If negative, show "Over-committed by $X" calmly with the obligations that cause it.
- Daily figure = Safe to spend ÷ days remaining in horizon.

### 3.9 Rounding
Integer cents throughout. Splits that don't divide evenly assign the remainder cents to "mine" (e.g. $10 ÷ 3 = 3.34 mine, 3.33, 3.33). GST is informational (NZ prices are GST-inclusive); never added on top.

---

## 4. Missing requirements added **[PROPOSED]**

| ID | Requirement | Why |
|---|---|---|
| R1 | **Accounts & transfers** (bank, cash, savings, credit card) | Brief mentions cash balances; withdrawals must not count as spending. |
| R2 | **Balance check / reconciliation** workflow | Manual apps drift; this keeps the balance trustworthy (P8). |
| R3 | **Quick Capture** global action (expense, income, split, scan receipt, scan barcode) | Principle 5. |
| R4 | **Merchant memory** — merchant → default category & account | Reduces taps; enables smart suggestions without AI. |
| R5 | **Price history** per product per store | Powers expected prices, shopping list totals, recipe missing-cost estimates. |
| R6 | **Waste tracking** — inventory "discarded/expired" with cost | Directly supports "minimise unnecessary spending"; cheap to build on the movement log. |
| R7 | **Planned (one-off) expenses** | Needed by safe-to-spend & projections (brief lists them, no entity defined). |
| R8 | **Undo + soft delete + 30-day trash** | Daily-use trust. |
| R9 | **Global search** (transactions, products, recipes, people) & desktop command palette (⌘/Ctrl-K) | Desktop power use. |
| R10 | **Data export/import** — full JSON (restorable) + CSV transactions | Portability, backup, vendor independence. |
| R11 | **Learned receipt mappings** (OCR text → product) | Makes OCR improve with use, no AI needed. |
| R12 | **Pantry staples** flag (salt, oil, water…) treated as "assumed available" in recipe matching unless explicitly out | Otherwise every recipe is "missing salt". |
| R13 | **Cook a recipe** → proposed inventory deductions (editable) | Closes the loop pantry ↔ recipes. |
| R14 | **App lock** — re-auth after inactivity on device (optional) | Financial data on a phone. |
| R15 | **In-app reminders** for due bills (Today feed). Web Push later, optional | iOS push only works for installed PWAs (16.4+); defer complexity. |

**Not doing (explicitly):** bank feeds, multi-currency, multi-user/sharing, investment tracking, tax returns, AI chat, paid OCR, supermarket price scraping.

---

## 5. Module requirements — refinements only

### A. Finance
- Categories: editable, re-orderable, archivable (not deletable if used), each with a **group**: *Essentials* (Rent, Groceries, Transport, Electricity, Internet, Phone, Healthcare) or *Lifestyle* (Subscriptions, Eating out, Shopping, Entertainment, Education, Other). Groups drive "essential" in safe-to-spend. Income categories: Salary/Wages, Other income.
- Transaction history: grouped by day, filter by account/category/person/kind, search notes/merchant.

### B. Shopping
- List item states: `need` / `low` / `out` / `optional` (priority) × `open` / `in cart` / `bought` / `skipped` (status).
- **Checkout** is the single controlled workflow: actual prices + any extras → one confirmation sheet → **one** transaction (lines grouped by category: groceries vs household vs other), inventory lots, price history, list updates. Idempotent operation ID ⇒ double-tap or offline retry can't duplicate.
- Running cart total vs. list budget vs. remaining grocery budget, live while shopping.
- Barcode lookup: Open Food Facts (food) / Open Products Facts (non-food), free, 100 product reads/min, custom User-Agent required; results cached locally; user confirms. NZ coverage is partial → manual entry always available and becomes the local product.

### C. Inventory
- Product (what it is) vs. **lot** (a specific purchase with quantity, price, expiry). Two milks with different expiry dates are two lots of one product.
- Consumption deducts from the earliest-expiring lot first (FEFO), overridable.
- Every change is an **inventory movement** (purchase, consume, cook, adjust, discard, expire) — the audit trail.
- Low stock = Σ active lots < product threshold → suggest adding to shopping list (one tap).
- Default locations: Pantry, Fridge, Freezer, Bathroom, Laundry, Cleaning. Editable.

### D. Recipes
- Score = coverage first, then missing count, then expiring-ingredient bonus, then missing cost. Each suggestion explains itself ("Uses spinach expiring tomorrow · missing 1 item ≈ $3.50").
- Estimated cost uses last known price per product; labelled as estimate.

### E. Documents
- Statuses: uploaded → extracted → reviewed → linked (or archived without link).
- On review, AURELLE first searches for an **existing matching transaction** (same amount ±$0.50, date ±3 days, similar merchant) and proposes *Attach* before *Create new*.
- SHA-256 hash dedupe: uploading the same image twice is detected.

### F. Insights
- Every insight has a "How is this calculated?" disclosure listing its source records and assumptions (Phase 9 gate).

---

## 6. Non-functional requirements
- **Performance:** Today screen interactive < 1.5 s on mid-range Android over 4G (cached shell < 0.5 s). Core budget calculations < 50 ms for 5 years of data.
- **Accessibility:** WCAG 2.2 AA; all actions keyboard-reachable; colour never the only signal; respects `prefers-reduced-motion`, dynamic text up to 200 %.
- **Reliability:** No financial write may be lost or duplicated by network failure (idempotent ops + local outbox).
- **Privacy:** No analytics, no third-party trackers, no fonts loaded from third-party CDNs at runtime (self-hosted). Only outbound calls: barcode lookup (barcode number only).
- **Free-tier budget (verified 2026-11-30):** Workers Free 100k requests/day, 10 ms CPU/request; D1 Free 500 MB/database, 5 M rows read/day, 100 k rows written/day (enforcement of daily limits from 2026-09-01). Single-user usage is orders of magnitude below these, but sync must avoid chatty polling.
