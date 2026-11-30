-- AURELLE Phase 4 — planned one-off purchases (R7), counted in safe-to-spend until done.

CREATE TABLE planned_expenses (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  amount_cents    INTEGER NOT NULL CHECK (amount_cents > 0),
  date            TEXT NOT NULL,
  category_id     TEXT REFERENCES categories (id),
  status          TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'done', 'cancelled')),
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  version         INTEGER NOT NULL DEFAULT 1
);
