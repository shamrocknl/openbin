import type Database from 'better-sqlite3';
import type { Migration } from './types.js';

/**
 * Item detail panel: free-text notes and one photo per item.
 * photo_id points at a photo of the same bin (no foreign key: the photos table is
 * created after bin_items in the schema files; the API clears it when the photo goes).
 */
function safeAlterSqlite(db: Database.Database, sql: string): void {
  try {
    db.prepare(sql).run();
  } catch (err) {
    if (/duplicate column name/i.test(String((err as Error)?.message ?? ''))) return;
    throw err;
  }
}

export const itemNotesPhoto: Migration = {
  name: '0019_item_notes_photo',
  sqlite(db) {
    safeAlterSqlite(db, "ALTER TABLE bin_items ADD COLUMN notes TEXT NOT NULL DEFAULT ''");
    safeAlterSqlite(db, 'ALTER TABLE bin_items ADD COLUMN photo_id TEXT');
  },
  async postgres(pool) {
    await pool.query("ALTER TABLE bin_items ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT ''");
    await pool.query('ALTER TABLE bin_items ADD COLUMN IF NOT EXISTS photo_id TEXT');
  },
};
