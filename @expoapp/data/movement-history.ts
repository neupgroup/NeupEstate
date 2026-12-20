import { estateDatabase } from '@neup/core/database/estate';

export type MovementHistoryEntry = {
  id: string;
  account_id: string;
  owner_id: string;
  device_id: string;
  coordinates: string;
  positional_info: string;
  activity: string;
  device_info: string;
  recorded_at: string;
  sent_at: string | null;
};

// Create the device-local movement table before background tasks write samples.
export function initializeMovementHistory() {
  estateDatabase.execSync(`
    CREATE TABLE IF NOT EXISTS movement_history (
      id TEXT PRIMARY KEY NOT NULL,
      account_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      coordinates VARCHAR(24) NOT NULL,
      positional_info TEXT NOT NULL DEFAULT '[]',
      activity TEXT NOT NULL DEFAULT '[]',
      device_info TEXT NOT NULL DEFAULT '[]',
      recorded_at TEXT NOT NULL,
      sent_at TEXT
    );
    CREATE INDEX IF NOT EXISTS movement_history_account_id_idx ON movement_history(account_id);
    CREATE INDEX IF NOT EXISTS movement_history_owner_id_idx ON movement_history(owner_id);
    CREATE INDEX IF NOT EXISTS movement_history_device_id_idx ON movement_history(device_id);
    CREATE INDEX IF NOT EXISTS movement_history_recorded_at_idx ON movement_history(recorded_at);
  `);
}

// Store a location sample using JSON text for the SQLite JSONB-shaped fields.
export function saveMovementHistory(entry: Omit<MovementHistoryEntry, 'sent_at'>) {
  estateDatabase.runSync(
    `INSERT INTO movement_history
      (id, account_id, owner_id, device_id, coordinates, positional_info, activity, device_info, recorded_at, sent_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    entry.id,
    entry.account_id,
    entry.owner_id,
    entry.device_id,
    entry.coordinates.slice(0, 24),
    entry.positional_info,
    entry.activity,
    entry.device_info,
    entry.recorded_at,
  );
}

// Read the next bounded batch of samples belonging to the current signed-in account.
export function getUnsentMovementHistory(accountId: string, limit = 100) {
  const rows = estateDatabase.getAllSync<MovementHistoryEntry>(
    `SELECT * FROM movement_history
     WHERE account_id = ? AND sent_at IS NULL
     ORDER BY recorded_at ASC LIMIT ?`,
    accountId,
    Math.min(Math.max(limit, 1), 100),
  );
  return rows.map(({ id, owner_id, device_id, coordinates, positional_info, activity, device_info, recorded_at }) => ({
    id,
    owner_id,
    device_id,
    coordinates,
    positional_info: parseJson(positional_info),
    activity: parseJson(activity),
    device_info: parseJson(device_info),
    recorded_at,
  }));
}

// Read the newest locally recorded movement entries for a single owner profile.
export function getMovementHistory(ownerId: string, limit = 5000) {
  return estateDatabase.getAllSync<MovementHistoryEntry>(
    `SELECT * FROM movement_history WHERE owner_id = ? ORDER BY recorded_at DESC LIMIT ?`,
    ownerId,
    Math.min(Math.max(limit, 1), 5000),
  );
}

// Remove one local movement entry after its server copy has also been removed.
export function deleteMovementHistory(id: string) {
  estateDatabase.runSync('DELETE FROM movement_history WHERE id = ?', id);
}

// Mark only server-acknowledged rows as sent so failed uploads remain retryable.
export function markMovementHistorySent(ids: string[], sentAt = new Date().toISOString()) {
  if (!ids.length) return;
  const placeholders = ids.map(() => '?').join(', ');
  estateDatabase.runSync(
    `UPDATE movement_history SET sent_at = ? WHERE id IN (${placeholders})`,
    sentAt,
    ...ids,
  );
}

// Decode JSON fields stored as SQLite text before returning a sample to the uploader.
function parseJson(value: string) {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}
