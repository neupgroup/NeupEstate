import { estateDatabase } from '@neup/core/database/estate';

export type LocalSearchEntry = { id: string; query: string; searched_at: string };

// Create the on-device search history table when search history is first used.
function initializeSearchHistory() {
  estateDatabase.execSync(`
    CREATE TABLE IF NOT EXISTS search_history (
      id TEXT PRIMARY KEY NOT NULL,
      query TEXT NOT NULL,
      searched_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS search_history_searched_at_idx ON search_history(searched_at);
  `);
}

// Generate a UUID for one locally recorded search.
function createSearchId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const randomValue = Math.floor(Math.random() * 16);
    return (character === 'x' ? randomValue : (randomValue & 0x3) | 0x8).toString(16);
  });
}

// Save a submitted non-empty phrase to the device's local search history.
export function recordLocalSearch(query: string) {
  const normalizedQuery = query.trim();
  if (!normalizedQuery) return;
  initializeSearchHistory();
  estateDatabase.runSync(
    'INSERT INTO search_history (id, query, searched_at) VALUES (?, ?, ?)',
    createSearchId(),
    normalizedQuery,
    new Date().toISOString(),
  );
}

// Read the three most recent non-empty searches stored on this device.
export function getRecentLocalSearches(): LocalSearchEntry[] {
  initializeSearchHistory();
  return estateDatabase.getAllSync<LocalSearchEntry>(
    'SELECT id, query, searched_at FROM search_history WHERE TRIM(query) <> \'\' ORDER BY searched_at DESC, rowid DESC LIMIT 3',
  );
}
