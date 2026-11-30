-- AURELLE Phase 1 — foundation tables: settings, device link, sync plumbing.
-- Conventions: see DATABASE_SCHEMA.md. Timestamps are UTC ISO-8601 strings.

CREATE TABLE settings (
  id            TEXT PRIMARY KEY CHECK (id = 'me'),
  display_name  TEXT,
  theme         TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('system', 'light', 'dark')),
  country       TEXT NOT NULL DEFAULT 'NZ',
  currency      TEXT NOT NULL DEFAULT 'NZD',
  timezone      TEXT NOT NULL DEFAULT 'Pacific/Auckland',
  date_format   TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  deleted_at    TEXT,
  version       INTEGER NOT NULL DEFAULT 1
);

-- Signed-in devices (D-022). Sign-in = fixed username/password held in Wrangler secrets
-- (never in this database). Each successful sign-in creates one row; id = SHA-256 (hex) of the
-- random device token stored in the HttpOnly cookie. Deleting a row signs that device out.
CREATE TABLE devices (
  id            TEXT PRIMARY KEY,
  label         TEXT NOT NULL,
  created_at    TEXT NOT NULL,
  last_seen_at  TEXT NOT NULL
);

-- Fixed-window rate limiting for sign-in attempts.
CREATE TABLE rate_limits (
  key           TEXT PRIMARY KEY,
  window_start  INTEGER NOT NULL,
  count         INTEGER NOT NULL
);

-- Idempotency record of every applied operation (D-010).
CREATE TABLE sync_ops (
  op_id        TEXT PRIMARY KEY,
  op_type      TEXT NOT NULL,
  received_at  TEXT NOT NULL,
  result_json  TEXT NOT NULL
);

-- Monotonic change feed for client pulls.
CREATE TABLE change_log (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name  TEXT NOT NULL,
  row_id      TEXT NOT NULL,
  op_id       TEXT,
  changed_at  TEXT NOT NULL
);
CREATE INDEX change_log_row ON change_log (table_name, row_id);
