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
