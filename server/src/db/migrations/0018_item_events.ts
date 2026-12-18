import type { Migration } from './types.js';

/**
 * Item history: what happened to an item in a bin (added, used, restocked, used up,
 * removed, moved, edited). Item and bin ids are not foreign keys so history survives
 * hard deletes of the item; it is removed together with the bin.
 */
const SQLITE_SQL = `
  CREATE TABLE IF NOT EXISTS bin_item_events (
    id             TEXT PRIMARY KEY,
    bin_id         TEXT NOT NULL REFERENCES bins(id) ON DELETE CASCADE,
    item_id        TEXT,
    item_name      TEXT NOT NULL,
    action         TEXT NOT NULL,
    quantity_delta INTEGER,
    quantity_after INTEGER,
    detail         TEXT,
    user_id        TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at     TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_bin_item_events_bin ON bin_item_events(bin_id, created_at);
`;

export const itemEvents: Migration = {
  name: '0018_item_events',
  sqlite(db) {
    db.exec(SQLITE_SQL);
  },
  async postgres(pool) {
    await pool.query(SQLITE_SQL.replaceAll("(datetime('now'))", '(NOW())'));
  },
};
