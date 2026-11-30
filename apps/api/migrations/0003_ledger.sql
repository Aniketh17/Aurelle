-- AURELLE Phase 3 — the financial engine's records: people, merchant memory, attribution lines,
-- IOUs & settlements, bill occurrence states, balance checks. See DATABASE_SCHEMA.md (D-003, D-004).

CREATE TABLE people (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  note         TEXT,
  archived_at  TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  deleted_at   TEXT,
  version      INTEGER NOT NULL DEFAULT 1
);

-- id is derived from the normalised name ("m-paknsave") so every device agrees.
CREATE TABLE merchants (
  id                   TEXT PRIMARY KEY,
  name                 TEXT NOT NULL,
  default_category_id  TEXT,
  default_account_id   TEXT,
  last_used_on         TEXT,
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL,
  deleted_at           TEXT,
  version              INTEGER NOT NULL DEFAULT 1
);

-- Attribution of an expense/refund/income: my category XOR a person's share.
CREATE TABLE transaction_lines (
  id              TEXT PRIMARY KEY,
  transaction_id  TEXT NOT NULL REFERENCES transactions (id),
  category_id     TEXT REFERENCES categories (id),
  person_id       TEXT REFERENCES people (id),
  amount_cents    INTEGER NOT NULL CHECK (amount_cents > 0),
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  version         INTEGER NOT NULL DEFAULT 1,
  CHECK ((category_id IS NULL) <> (person_id IS NULL))
);
CREATE INDEX transaction_lines_txn ON transaction_lines (transaction_id);

CREATE TABLE ious (
  id                     TEXT PRIMARY KEY,
  person_id              TEXT NOT NULL REFERENCES people (id),
  direction              TEXT NOT NULL CHECK (direction IN ('owed_to_me', 'i_owe')),
  amount_cents           INTEGER NOT NULL CHECK (amount_cents > 0),
  date                   TEXT NOT NULL,
  description            TEXT,
  category_id            TEXT REFERENCES categories (id),
  origin_line_id         TEXT REFERENCES transaction_lines (id),
  written_off_on         TEXT,
  write_off_category_id  TEXT REFERENCES categories (id),
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL,
  deleted_at             TEXT,
  version                INTEGER NOT NULL DEFAULT 1,
  CHECK (direction = 'owed_to_me' OR category_id IS NOT NULL)
);
CREATE INDEX ious_person ON ious (person_id);

CREATE TABLE settlements (
  id              TEXT PRIMARY KEY,
  iou_id          TEXT NOT NULL REFERENCES ious (id),
  transaction_id  TEXT REFERENCES transactions (id),
  amount_cents    INTEGER NOT NULL CHECK (amount_cents > 0),
  date            TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  version         INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX settlements_iou ON settlements (iou_id);
CREATE INDEX settlements_txn ON settlements (transaction_id);

-- Only occurrences the user acted on. One row per (schedule, due date) — a bill can be paid once.
CREATE TABLE occurrence_states (
  id                     TEXT PRIMARY KEY,
  schedule_id            TEXT NOT NULL REFERENCES schedules (id),
  due_date               TEXT NOT NULL,
  status                 TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'skipped')),
  expected_amount_cents  INTEGER CHECK (expected_amount_cents IS NULL OR expected_amount_cents > 0),
  transaction_id         TEXT REFERENCES transactions (id),
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL,
  deleted_at             TEXT,
  version                INTEGER NOT NULL DEFAULT 1,
  UNIQUE (schedule_id, due_date),
  CHECK (status <> 'paid' OR transaction_id IS NOT NULL)
);
CREATE INDEX occurrence_states_txn ON occurrence_states (transaction_id);

CREATE TABLE balance_checks (
  id                         TEXT PRIMARY KEY,
  account_id                 TEXT NOT NULL REFERENCES accounts (id),
  date                       TEXT NOT NULL,
  stated_balance_cents       INTEGER NOT NULL,
  computed_balance_cents     INTEGER NOT NULL,
  adjustment_transaction_id  TEXT REFERENCES transactions (id),
  created_at                 TEXT NOT NULL,
  updated_at                 TEXT NOT NULL,
  deleted_at                 TEXT,
  version                    INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX transactions_transfer_group ON transactions (transfer_group_id);
