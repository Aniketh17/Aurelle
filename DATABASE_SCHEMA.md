# AURELLE — Database Schema

> **Status:** Implemented — §1 (migration `0001_foundation.sql`); `settings` preferences, `accounts`, `categories`, `transactions`, `schedules`, `budgets`, `stores` (`0002_baseline.sql`); `people`, `merchants`, `transaction_lines`, `ious` (with `written_off_on`), `settlements`, `occurrence_states` (status `pending|paid|skipped`, id `o-<schedule>-<date>`), `balance_checks` (`0003_ledger.sql`). Merchant ids are name slugs (D-027); IOU ids for split shares are `i-<line id>`. Everything else is the approved design, created via D1 migrations in the phase that needs it (column "Phase"). Note: the category group column is named `grp` (GROUP is an SQL keyword).
> Changing the financial portion after approval requires owner sign-off (Rule 9).

## Conventions
- **IDs:** `TEXT` UUIDv7, generated on the client (sync-safe, time-sortable).
- **Every syncable table** has: `created_at TEXT` (UTC ISO), `updated_at TEXT` (UTC ISO), `deleted_at TEXT NULL` (soft delete), `version INTEGER` (increments per write; optimistic concurrency).
- **Money:** `*_cents INTEGER`. Never REAL.
- **Calendar dates:** `TEXT 'YYYY-MM-DD'` in the user's time zone (e.g. `date`, `due_date`, `expires_on`).
- **Quantities:** `REAL` in the unit's base (g, ml, each), rounded to 3 dp on write. Not money; float tolerance acceptable.
- **Enums:** `TEXT` with `CHECK (x IN (...))`.
- Foreign keys enforced (`PRAGMA foreign_keys = ON` — D1 enforces by default).
- The same schema is mirrored in IndexedDB on the client.

## Entity relationship overview
```mermaid
erDiagram
  ACCOUNT ||--o{ TRANSACTION : holds
  TRANSACTION ||--|{ TRANSACTION_LINE : "attributed by"
  CATEGORY ||--o{ TRANSACTION_LINE : classifies
  PERSON ||--o{ IOU : "owes / is owed"
  TRANSACTION_LINE |o--o| IOU : creates
  IOU ||--o{ SETTLEMENT : "settled by"
  TRANSACTION |o--o{ SETTLEMENT : pays
  SCHEDULE ||--o{ OCCURRENCE_STATE : "acted-on occurrences"
  OCCURRENCE_STATE |o--o| TRANSACTION : "paid by"
  CATEGORY ||--o{ BUDGET : limits
  ACCOUNT ||--o{ BALANCE_CHECK : reconciles
  MERCHANT ||--o{ TRANSACTION : at
  STORE ||--o{ PURCHASE : at
  PURCHASE ||--|| TRANSACTION : "recorded as"
  PURCHASE ||--|{ PURCHASE_ITEM : contains
  PRODUCT ||--o{ PURCHASE_ITEM : is
  PRODUCT }o--o| INGREDIENT : "maps to"
  PRODUCT ||--o{ INVENTORY_LOT : stocked
  PURCHASE_ITEM |o--o{ INVENTORY_LOT : creates
  INVENTORY_LOT ||--o{ INVENTORY_MOVEMENT : changes
  LOCATION ||--o{ INVENTORY_LOT : stores
  PRODUCT ||--o{ PRICE_OBSERVATION : priced
  SHOPPING_LIST ||--o{ LIST_ITEM : has
  RECIPE ||--|{ RECIPE_INGREDIENT : needs
  INGREDIENT ||--o{ RECIPE_INGREDIENT : used
  DOCUMENT ||--o{ DOCUMENT_LINK : links
  DOCUMENT ||--o{ DOCUMENT_LINE : extracted
```

---

## 1. System & identity

| Table | Key columns | Phase |
|---|---|---|
| `settings` (single row, id='me') | **Implemented:** display_name, theme (`system`/`light`/`dark`), country ('NZ'), currency ('NZD'), timezone ('Pacific/Auckland'), date_format, created_at, updated_at, deleted_at, version. **Phase 2 adds:** week_start, budget_period (`weekly`/`fortnightly`/`monthly`), period_anchor_date, emergency_buffer_cents, warnings_enabled, warning_threshold_pct (80), balance_check_interval_days (7), onboarding_state JSON, onboarding_completed_at | 1 ✅ / 2 |
| `devices` | id (= SHA-256 hex of the device cookie token; raw token never stored), label, created_at, last_seen_at. One row per signed-in device (D-022) | 1 ✅ |
| `rate_limits` | key (e.g. `login:ip:…`, `login:global`), window_start (ms), count | 1 ✅ |
| `sync_ops` | op_id (PK, client UUIDv7), op_type, received_at, result_json — idempotency record | 1 ✅ |
| `change_log` | seq INTEGER PK AUTOINCREMENT, table_name, row_id, op_id, changed_at — pull feed | 1 ✅ |
| `d1_migrations` | managed by Wrangler | 1 ✅ |

## 2. Finance

### `accounts` — Phase 2
| col | type | notes |
|---|---|---|
| name | TEXT | "ANZ Everyday", "Cash" |
| type | TEXT | bank / cash / savings / credit / other |
| currency | TEXT | 'NZD' |
| is_spendable | INTEGER | 1/0 |
| sort_order, archived_at | | |

### `categories` — Phase 2
name, kind (`expense`/`income`), group (`essential`/`lifestyle`/`income`), icon, colour_token, sort_order, is_system, archived_at.

### `merchants` — Phase 3
name, normalised_name (unique), default_category_id, default_account_id, last_used_at.

### `transactions` — Phase 2 (opening balance) / 3
| col | type | notes |
|---|---|---|
| account_id | FK accounts | |
| date | TEXT | calendar date |
| kind | TEXT | opening_balance / income / expense / refund / reimbursement_received / settlement_paid / transfer / adjustment |
| amount_cents | INTEGER | signed: + into account, − out |
| merchant_id | FK NULL | |
| description | TEXT NULL | |
| transfer_group_id | TEXT NULL | pairs the two legs of a transfer |
| refund_of_id | FK transactions NULL | |
| source | TEXT | manual / onboarding / checkout / receipt / occurrence / reconciliation |
| op_id | TEXT NULL UNIQUE | idempotency key of the creating operation |
Indexes: (account_id, date), (date), (kind, date).

### `transaction_lines` — Phase 3
transaction_id, category_id NULL, person_id NULL, amount_cents (>0), note.
`CHECK ((category_id IS NULL) <> (person_id IS NULL))` — a line is either *mine* (category) or *for a person*.
Invariant (enforced in core + server): Σ lines = |transaction.amount_cents| for kinds expense/refund.

### `people` — Phase 3
name, note, archived_at.

### `ious` — Phase 3
person_id, direction (`owed_to_me`/`i_owe`), amount_cents, date, description, category_id (required for `i_owe`; expense recognition), origin_line_id FK transaction_lines NULL, written_off_at, write_off_category_id.

### `settlements` — Phase 3
iou_id, transaction_id NULL (cash settlement; NULL for netting/write-off), amount_cents, date.

### `schedules` — Phase 2
| col | notes |
|---|---|
| name, kind | `expense` / `income` |
| amount_cents, amount_is_estimate | |
| category_id, account_id | |
| frequency | weekly / fortnightly / monthly / yearly / custom |
| interval_count, interval_unit | for custom (every N days/weeks/months) |
| anchor_date | first/next due date; series computed from this |
| month_day_rule | `same_day` / `last_day` |
| end_date NULL, remind_days_before, active | |

### `occurrence_states` — Phase 3
Only occurrences the user **acted on** are stored; others are computed.
schedule_id, due_date (original computed date), status (`paid`/`skipped`), expected_amount_cents NULL (override, e.g. from bill), transaction_id NULL.
`UNIQUE (schedule_id, due_date)` — guarantees an occurrence can be paid at most once.

### `budgets` — Phase 2
category_id NULL (NULL = overall), period_type, amount_cents, effective_from (date). Latest effective_from ≤ period start applies.

### `planned_expenses` — Phase 4
name, amount_cents, date, category_id, account_id, status (`planned`/`done`/`cancelled`), transaction_id NULL.

### `balance_checks` — Phase 3
account_id, date, stated_balance_cents, computed_balance_cents, adjustment_transaction_id NULL.

## 3. Shopping & inventory

| Table | Key columns | Phase |
|---|---|---|
| `stores` | name, is_preferred, sort_order | 2 |
| `ingredients` | name (unique), synonyms TEXT JSON, dimension (`mass`/`volume`/`count`), grams_per_each NULL, grams_per_ml NULL, is_staple | 6/8 |
| `products` | name, brand, barcode (unique NULL), product_category (produce/dairy/meat/bakery/pantry/frozen/drinks/household/personal/other), expense_category_id, ingredient_id NULL, unit (base: g/ml/each), pack_quantity NULL, default_location_id, low_stock_threshold NULL, external_source ('openfoodfacts'…), external_json, image_ref | 5 |
| `product_aliases` | product_id, alias_text (normalised, unique) — learned OCR/receipt mappings | 7 |
| `price_observations` | product_id, store_id NULL, price_cents, quantity, unit, observed_on, source (checkout/receipt/manual) | 5 |
| `shopping_lists` | name, store_id NULL, budget_cents NULL, status (active/completed/archived), completed_at | 5 |
| `list_items` | list_id, product_id NULL, free_text NULL, quantity, unit, priority (need/low/out/optional), status (open/in_cart/bought/skipped), expected_price_cents NULL, actual_price_cents NULL, source (manual/low_stock/recipe/onboarding), recipe_id NULL, purchase_item_id NULL, sort_order | 5 |
| `purchases` | store_id NULL, date, transaction_id (UNIQUE), total_cents, op_id UNIQUE | 5 |
| `purchase_items` | purchase_id, product_id NULL, description, quantity, unit, line_total_cents, category_id | 5 |
| `locations` | name, icon, sort_order | 6 |
| `inventory_lots` | product_id, location_id, quantity (remaining), unit, initial_quantity, purchase_item_id NULL, purchased_on, expires_on NULL, opened_on NULL, cost_cents NULL, status (active/depleted/discarded), note | 6 |
| `inventory_movements` | lot_id, product_id, delta_quantity, reason (purchase/consume/cook/adjust/discard/expire), occurred_on, recipe_id NULL, op_id | 6 |

Invariant: `inventory_lots.quantity = initial_quantity + Σ movements (excl. purchase)`; tested in Phase 6.

## 4. Recipes — Phase 8
| Table | Key columns |
|---|---|
| `recipes` | title, summary, servings, prep_minutes, cook_minutes, difficulty (easy/medium/hard), cuisine, tags JSON, steps JSON, source, licence, image_ref, is_favourite, is_user_created |
| `recipe_ingredients` | recipe_id, ingredient_id, quantity NULL, unit NULL, is_optional, note ("finely chopped"), group_label |
| `cook_logs` | recipe_id, cooked_on, servings |

## 5. Documents — Phase 7
| Table | Key columns |
|---|---|
| `documents` | doc_type (receipt/bill/invoice/other), storage_ref, mime, byte_size, sha256 (UNIQUE), captured_on, status (uploaded/extracted/reviewed/linked/archived), ocr_text, extraction_json, merchant_text, doc_date, total_cents, gst_cents, due_date NULL |
| `document_links` | document_id, target_type (transaction/purchase/occurrence), target_id |
| `document_lines` | document_id, raw_text, quantity, unit_price_cents, line_total_cents, product_id NULL, confirmed |

## 6. Derived — never stored
Account balances, category spending, budget remaining, safe-to-spend, projections, outstanding IOUs, inventory totals per product, recipe matches, virtual occurrences. All computed by `packages/core`.

## 7. Migration & export
- Migrations: `apps/api/migrations/NNNN_name.sql`, applied with `wrangler d1 migrations apply`.
- Export / import: see "Backup format" below.

## Backup format (Phase 10)
`GET /api/backup/export` returns `{ "format": "aurelle-export", "version": 1, "migrations", "exported_at", "tables": { <table>: [rows…] } }` with every synced table in dependency order (receipt image bytes in `document_files` are excluded; operational tables `devices`, `rate_limits`, `sync_ops`, `change_log` are not exported). `POST /api/backup/restore` accepts that file only when `accounts` is empty, validates each row against the shared row schemas, and inserts everything in one D1 batch (all-or-nothing). No migration in Phase 10; remote is at **0009**.
