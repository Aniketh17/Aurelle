-- AURELLE Phase 7 — receipts & documents (D-029: images stored in D1, compressed on the device).
-- Metadata syncs to devices; image bytes live in a server-only table fetched on demand.

CREATE TABLE documents (
  id               TEXT PRIMARY KEY,
  doc_type         TEXT NOT NULL CHECK (doc_type IN ('receipt', 'bill', 'invoice', 'other')),
  mime             TEXT NOT NULL CHECK (mime IN ('image/webp', 'image/jpeg', 'image/png', 'application/pdf')),
  byte_size        INTEGER NOT NULL CHECK (byte_size > 0 AND byte_size <= 1900000),
  sha256           TEXT NOT NULL,
  captured_on      TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'reviewed', 'linked', 'archived')),
  merchant_text    TEXT,
  doc_date         TEXT,
  total_cents      INTEGER,
  gst_cents        INTEGER,
  extraction_json  TEXT,
  file_uploaded    INTEGER NOT NULL DEFAULT 0 CHECK (file_uploaded IN (0, 1)),
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  deleted_at       TEXT,
  version          INTEGER NOT NULL DEFAULT 1
);
-- The same image can't be filed twice.
CREATE UNIQUE INDEX documents_sha256 ON documents (sha256) WHERE deleted_at IS NULL;

CREATE TABLE document_files (
  document_id  TEXT PRIMARY KEY REFERENCES documents (id),
  bytes        BLOB NOT NULL,
  stored_at    TEXT NOT NULL
);

-- Attaching a document never creates money: it only links to an existing record.
CREATE TABLE document_links (
  id           TEXT PRIMARY KEY,
  document_id  TEXT NOT NULL REFERENCES documents (id),
  target_type  TEXT NOT NULL CHECK (target_type IN ('transaction', 'purchase', 'occurrence')),
  target_id    TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  deleted_at   TEXT,
  version      INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX document_links_target ON document_links (target_type, target_id);

-- Learned receipt wording → product (R11), e.g. "PANEER BLK 200G" → Paneer.
CREATE TABLE product_aliases (
  id          TEXT PRIMARY KEY,
  alias_text  TEXT NOT NULL,
  product_id  TEXT NOT NULL REFERENCES products (id),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT,
  version     INTEGER NOT NULL DEFAULT 1
);
