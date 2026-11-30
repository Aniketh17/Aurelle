-- AURELLE Phase 2 — financial baseline: settings preferences, accounts, categories,
-- transactions (opening balances), schedules, budgets, stores. See DATABASE_SCHEMA.md.

ALTER TABLE settings ADD COLUMN budget_period TEXT NOT NULL DEFAULT 'fortnightly' CHECK (budget_period IN ('weekly', 'fortnightly', 'monthly'));
ALTER TABLE settings ADD COLUMN period_anchor_date TEXT;
ALTER TABLE settings ADD COLUMN emergency_buffer_cents INTEGER NOT NULL DEFAULT 0 CHECK (emergency_buffer_cents >= 0);
ALTER TABLE settings ADD COLUMN warnings_enabled INTEGER NOT NULL DEFAULT 1 CHECK (warnings_enabled IN (0, 1));
ALTER TABLE settings ADD COLUMN warning_threshold_pct INTEGER NOT NULL DEFAULT 80 CHECK (warning_threshold_pct BETWEEN 50 AND 100);
ALTER TABLE settings ADD COLUMN balance_check_interval_days INTEGER NOT NULL DEFAULT 7;
ALTER TABLE settings ADD COLUMN shopping_frequency TEXT CHECK (shopping_frequency IN ('weekly', 'fortnightly', 'as_needed'));
ALTER TABLE settings ADD COLUMN onboarding_completed_at TEXT;

CREATE TABLE accounts (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  type          TEXT NOT NULL CHECK (type IN ('bank', 'cash', 'savings', 'credit', 'other')),
  currency      TEXT NOT NULL DEFAULT 'NZD',
  is_spendable  INTEGER NOT NULL DEFAULT 1 CHECK (is_spendable IN (0, 1)),
  sort_order    INTEGER NOT NULL DEFAULT 0,
  archived_at   TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  deleted_at    TEXT,
  version       INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE categories (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
  grp           TEXT NOT NULL CHECK (grp IN ('essential', 'lifestyle', 'income')),
  icon          TEXT NOT NULL,
  color         TEXT NOT NULL,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  is_system     INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0, 1)),
  archived_at   TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  deleted_at    TEXT,
  version       INTEGER NOT NULL DEFAULT 1
);

-- Cash movements (D-003). amount_cents is signed: + into the account, - out of it.
CREATE TABLE transactions (
  id                 TEXT PRIMARY KEY,
  account_id         TEXT NOT NULL REFERENCES accounts (id),
  date               TEXT NOT NULL,
  kind               TEXT NOT NULL CHECK (kind IN ('opening_balance', 'income', 'expense', 'refund', 'reimbursement_received', 'settlement_paid', 'transfer', 'adjustment')),
  amount_cents       INTEGER NOT NULL,
  merchant_id        TEXT,
  description        TEXT,
  transfer_group_id  TEXT,
  refund_of_id       TEXT REFERENCES transactions (id),
  source             TEXT NOT NULL CHECK (source IN ('manual', 'onboarding', 'checkout', 'receipt', 'occurrence', 'reconciliation')),
  op_id              TEXT,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT,
  version            INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX transactions_account_date ON transactions (account_id, date);
CREATE INDEX transactions_date ON transactions (date);
-- At most one opening balance per account.
CREATE UNIQUE INDEX transactions_one_opening ON transactions (account_id) WHERE kind = 'opening_balance' AND deleted_at IS NULL;

-- Recurring obligations & expected income (D-004). Never posts transactions by itself.
CREATE TABLE schedules (
  id                  TEXT PRIMARY KEY,
  name                TEXT NOT NULL,
  kind                TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
  amount_cents        INTEGER NOT NULL CHECK (amount_cents > 0),
  amount_is_estimate  INTEGER NOT NULL DEFAULT 0 CHECK (amount_is_estimate IN (0, 1)),
  category_id         TEXT REFERENCES categories (id),
  account_id          TEXT REFERENCES accounts (id),
  frequency           TEXT NOT NULL CHECK (frequency IN ('weekly', 'fortnightly', 'monthly', 'yearly')),
  interval_count      INTEGER NOT NULL DEFAULT 1 CHECK (interval_count >= 1),
  anchor_date         TEXT NOT NULL,
  month_day_rule      TEXT NOT NULL DEFAULT 'same_day' CHECK (month_day_rule IN ('same_day', 'last_day')),
  end_date            TEXT,
  active              INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL,
  deleted_at          TEXT,
  version             INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE budgets (
  id              TEXT PRIMARY KEY,
  category_id     TEXT REFERENCES categories (id),
  period_type     TEXT NOT NULL CHECK (period_type IN ('weekly', 'fortnightly', 'monthly')),
  amount_cents    INTEGER NOT NULL CHECK (amount_cents > 0),
  effective_from  TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  version         INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX budgets_category ON budgets (category_id, effective_from);

CREATE TABLE stores (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  is_preferred  INTEGER NOT NULL DEFAULT 1 CHECK (is_preferred IN (0, 1)),
  sort_order    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  deleted_at    TEXT,
  version       INTEGER NOT NULL DEFAULT 1
);

-- System categories (generated from packages/contracts/src/categories.ts).
INSERT INTO categories (id, name, kind, grp, icon, color, sort_order, is_system, created_at, updated_at) VALUES
  ('rent', 'Rent', 'expense', 'essential', 'Home', 'rose', 0, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('groceries', 'Groceries', 'expense', 'essential', 'ShoppingBasket', 'olive', 1, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('transport', 'Transport', 'expense', 'essential', 'Bus', 'slate', 2, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('electricity', 'Electricity', 'expense', 'essential', 'Zap', 'ochre', 3, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('internet', 'Internet', 'expense', 'essential', 'Wifi', 'teal', 4, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('phone', 'Phone', 'expense', 'essential', 'Smartphone', 'slate', 5, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('insurance', 'Insurance', 'expense', 'essential', 'ShieldCheck', 'stone', 6, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('healthcare', 'Healthcare', 'expense', 'essential', 'HeartPulse', 'rose', 7, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('household', 'Household', 'expense', 'essential', 'SprayCan', 'teal', 8, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('subscriptions', 'Subscriptions', 'expense', 'lifestyle', 'Repeat', 'plum', 9, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('eating-out', 'Eating out', 'expense', 'lifestyle', 'Utensils', 'clay', 10, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('shopping', 'Shopping', 'expense', 'lifestyle', 'ShoppingBag', 'plum', 11, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('entertainment', 'Entertainment', 'expense', 'lifestyle', 'Ticket', 'ochre', 12, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('education', 'Education', 'expense', 'lifestyle', 'GraduationCap', 'olive', 13, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('other', 'Other', 'expense', 'lifestyle', 'CircleDashed', 'stone', 14, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('salary', 'Salary & wages', 'income', 'income', 'Landmark', 'olive', 15, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('other-income', 'Other income', 'income', 'income', 'Coins', 'teal', 16, 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z');

INSERT INTO change_log (table_name, row_id, changed_at) VALUES
  ('categories', 'rent', '2026-11-30T00:00:00.000Z'),
  ('categories', 'groceries', '2026-11-30T00:00:00.000Z'),
  ('categories', 'transport', '2026-11-30T00:00:00.000Z'),
  ('categories', 'electricity', '2026-11-30T00:00:00.000Z'),
  ('categories', 'internet', '2026-11-30T00:00:00.000Z'),
  ('categories', 'phone', '2026-11-30T00:00:00.000Z'),
  ('categories', 'insurance', '2026-11-30T00:00:00.000Z'),
  ('categories', 'healthcare', '2026-11-30T00:00:00.000Z'),
  ('categories', 'household', '2026-11-30T00:00:00.000Z'),
  ('categories', 'subscriptions', '2026-11-30T00:00:00.000Z'),
  ('categories', 'eating-out', '2026-11-30T00:00:00.000Z'),
  ('categories', 'shopping', '2026-11-30T00:00:00.000Z'),
  ('categories', 'entertainment', '2026-11-30T00:00:00.000Z'),
  ('categories', 'education', '2026-11-30T00:00:00.000Z'),
  ('categories', 'other', '2026-11-30T00:00:00.000Z'),
  ('categories', 'salary', '2026-11-30T00:00:00.000Z'),
  ('categories', 'other-income', '2026-11-30T00:00:00.000Z');
