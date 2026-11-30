-- AURELLE Phase 5 — shopping: products, lists, purchases (checkout), price history,
-- and a server-only barcode lookup cache.

CREATE TABLE products (
  id                   TEXT PRIMARY KEY,
  name                 TEXT NOT NULL,
  brand                TEXT,
  barcode              TEXT,
  product_category     TEXT NOT NULL DEFAULT 'other',
  expense_category_id  TEXT REFERENCES categories (id),
  unit                 TEXT NOT NULL DEFAULT 'each' CHECK (unit IN ('g', 'kg', 'ml', 'l', 'each')),
  pack_qty             REAL,
  pack_unit            TEXT CHECK (pack_unit IS NULL OR pack_unit IN ('g', 'kg', 'ml', 'l', 'each')),
  low_stock_threshold  REAL,
  default_location_id  TEXT,
  external_source      TEXT,
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL,
  deleted_at           TEXT,
  version              INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX products_barcode ON products (barcode) WHERE barcode IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE shopping_lists (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  store_id      TEXT REFERENCES stores (id),
  budget_cents  INTEGER CHECK (budget_cents IS NULL OR budget_cents > 0),
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
  completed_at  TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  deleted_at    TEXT,
  version       INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE purchases (
  id              TEXT PRIMARY KEY,
  transaction_id  TEXT NOT NULL UNIQUE REFERENCES transactions (id),
  list_id         TEXT REFERENCES shopping_lists (id),
  store_id        TEXT REFERENCES stores (id),
  date            TEXT NOT NULL,
  total_cents     INTEGER NOT NULL CHECK (total_cents > 0),
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  version         INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE purchase_items (
  id                TEXT PRIMARY KEY,
  purchase_id       TEXT NOT NULL REFERENCES purchases (id),
  product_id        TEXT REFERENCES products (id),
  name              TEXT NOT NULL,
  quantity          REAL NOT NULL CHECK (quantity > 0),
  unit              TEXT NOT NULL CHECK (unit IN ('g', 'kg', 'ml', 'l', 'each')),
  line_total_cents  INTEGER NOT NULL CHECK (line_total_cents >= 0),
  category_id       TEXT NOT NULL REFERENCES categories (id),
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  deleted_at        TEXT,
  version           INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX purchase_items_purchase ON purchase_items (purchase_id);

CREATE TABLE list_items (
  id                    TEXT PRIMARY KEY,
  list_id               TEXT NOT NULL REFERENCES shopping_lists (id),
  product_id            TEXT REFERENCES products (id),
  name                  TEXT NOT NULL,
  quantity              REAL NOT NULL CHECK (quantity > 0),
  unit                  TEXT NOT NULL CHECK (unit IN ('g', 'kg', 'ml', 'l', 'each')),
  priority              TEXT NOT NULL DEFAULT 'need' CHECK (priority IN ('need', 'low', 'out', 'optional')),
  status                TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_cart', 'bought', 'skipped')),
  expected_price_cents  INTEGER CHECK (expected_price_cents IS NULL OR expected_price_cents >= 0),
  actual_price_cents    INTEGER CHECK (actual_price_cents IS NULL OR actual_price_cents >= 0),
  purchase_item_id      TEXT REFERENCES purchase_items (id),
  source                TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'low_stock', 'recipe', 'scan')),
  sort_order            INTEGER NOT NULL DEFAULT 0,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL,
  deleted_at            TEXT,
  version               INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX list_items_list ON list_items (list_id);

CREATE TABLE price_observations (
  id           TEXT PRIMARY KEY,
  product_id   TEXT NOT NULL REFERENCES products (id),
  store_id     TEXT REFERENCES stores (id),
  price_cents  INTEGER NOT NULL CHECK (price_cents >= 0),
  quantity     REAL NOT NULL CHECK (quantity > 0),
  unit         TEXT NOT NULL CHECK (unit IN ('g', 'kg', 'ml', 'l', 'each')),
  observed_on  TEXT NOT NULL,
  source       TEXT NOT NULL CHECK (source IN ('checkout', 'receipt', 'manual')),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  deleted_at   TEXT,
  version      INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX price_observations_product ON price_observations (product_id, observed_on);

-- Server-only cache of barcode lookups (Open Food / Products Facts). Not synced to devices.
CREATE TABLE barcode_cache (
  barcode     TEXT PRIMARY KEY,
  found       INTEGER NOT NULL CHECK (found IN (0, 1)),
  data        TEXT,
  fetched_at  TEXT NOT NULL
);
