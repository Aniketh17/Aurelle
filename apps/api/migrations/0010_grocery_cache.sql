-- Server-only cache of azlabs.ai grocery price & store lookups. Not synced to devices.
CREATE TABLE grocery_cache (
  cache_key   TEXT PRIMARY KEY,
  data        TEXT NOT NULL,
  fetched_at  TEXT NOT NULL
);
