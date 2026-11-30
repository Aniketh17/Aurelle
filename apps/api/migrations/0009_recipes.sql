-- AURELLE Phase 8 — recipes. Built-in recipes ship as versioned code (packages/core); the
-- database holds your own recipes, favourites, and explicit product → ingredient mappings.

ALTER TABLE products ADD COLUMN ingredient_id TEXT;

CREATE TABLE user_recipes (
  id                TEXT PRIMARY KEY,
  title             TEXT NOT NULL,
  summary           TEXT,
  servings          INTEGER NOT NULL CHECK (servings BETWEEN 1 AND 20),
  minutes           INTEGER NOT NULL CHECK (minutes BETWEEN 1 AND 600),
  difficulty        TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium')),
  ingredients_json  TEXT NOT NULL,
  steps_json        TEXT NOT NULL,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  deleted_at        TEXT,
  version           INTEGER NOT NULL DEFAULT 1
);

-- id = recipe id (built-in or user). Soft-deleted = no longer a favourite.
CREATE TABLE recipe_favourites (
  id          TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT,
  version     INTEGER NOT NULL DEFAULT 1
);
