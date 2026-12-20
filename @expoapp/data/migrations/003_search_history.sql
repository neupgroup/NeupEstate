-- Stores submitted search phrases on the device for search suggestions.
CREATE TABLE IF NOT EXISTS search_history (
  id TEXT PRIMARY KEY NOT NULL,
  query TEXT NOT NULL,
  searched_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS search_history_searched_at_idx ON search_history(searched_at);
