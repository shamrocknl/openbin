import type Database from 'better-sqlite3';
import type { Migration } from './types.js';

/** bin_items.bring_to_location_id: "bring this next trip to <location>" (empty = not planned). */
export const itemBring: Migration = {
  name: '0025_item_bring',
  sqlite(db: Database.Database) {
    try {
      db.prepare('ALTER TABLE bin_items ADD COLUMN bring_to_location_id TEXT').run();
    } catch (err) {
      if (!/duplicate column name/i.test(String((err as Error)?.message ?? ''))) throw err;
    }
  },
  async postgres(pool) {
    await pool.query('ALTER TABLE bin_items ADD COLUMN IF NOT EXISTS bring_to_location_id TEXT');
  },
};
