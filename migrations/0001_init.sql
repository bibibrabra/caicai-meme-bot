CREATE TABLE IF NOT EXISTS user_daily_history (
  history_key TEXT PRIMARY KEY,
  recent_ids TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
