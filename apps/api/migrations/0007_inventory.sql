-- AURELLE Phase 6 — household inventory: storage locations, lots and the movement audit trail.

CREATE TABLE locations (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  icon        TEXT NOT NULL,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT,
  version     INTEGER NOT NULL DEFAULT 1
);

-- One lot = one purchase of a product, with its own quantity, unit, expiry and place.
CREATE TABLE inventory_lots (
  id                TEXT PRIMARY KEY,
  product_id        TEXT NOT NULL REFERENCES products (id),
  location_id       TEXT REFERENCES locations (id),
  quantity          REAL NOT NULL CHECK (quantity >= 0),
  initial_quantity  REAL NOT NULL CHECK (initial_quantity > 0),
  unit              TEXT NOT NULL CHECK (unit IN ('g', 'kg', 'ml', 'l', 'each')),
  purchase_item_id  TEXT REFERENCES purchase_items (id),
  purchased_on      TEXT NOT NULL,
  expires_on        TEXT,
  cost_cents        INTEGER CHECK (cost_cents IS NULL OR cost_cents >= 0),
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'depleted', 'discarded')),
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  deleted_at        TEXT,
  version           INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX inventory_lots_product ON inventory_lots (product_id, status);

CREATE TABLE inventory_movements (
  id           TEXT PRIMARY KEY,
  lot_id       TEXT NOT NULL REFERENCES inventory_lots (id),
  product_id   TEXT NOT NULL REFERENCES products (id),
  delta        REAL NOT NULL,
  reason       TEXT NOT NULL CHECK (reason IN ('purchase', 'consume', 'cook', 'adjust', 'discard', 'expire')),
  occurred_on  TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  deleted_at   TEXT,
  version      INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX inventory_movements_lot ON inventory_movements (lot_id);

INSERT INTO locations (id, name, icon, sort_order, created_at, updated_at) VALUES
  ('pantry', 'Pantry', 'Archive', 0, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('fridge', 'Fridge', 'Refrigerator', 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('freezer', 'Freezer', 'Snowflake', 2, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('bathroom', 'Bathroom', 'Bath', 3, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('laundry', 'Laundry', 'WashingMachine', 4, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('cleaning', 'Cleaning', 'SprayCan', 5, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z');

INSERT INTO change_log (table_name, row_id, changed_at) VALUES
  ('locations', 'pantry', '2026-11-30T00:00:00.000Z'),
  ('locations', 'fridge', '2026-11-30T00:00:00.000Z'),
  ('locations', 'freezer', '2026-11-30T00:00:00.000Z'),
  ('locations', 'bathroom', '2026-11-30T00:00:00.000Z'),
  ('locations', 'laundry', '2026-11-30T00:00:00.000Z'),
  ('locations', 'cleaning', '2026-11-30T00:00:00.000Z');
