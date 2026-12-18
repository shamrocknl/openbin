import type Database from 'better-sqlite3';
import type { Migration } from './types.js';

/** Expiry date of an item (perishable), stored as YYYY-MM-DD. */
export const itemExpiry: Migration = {
  name: '0022_item_expiry',
  sqlite(db: Database.Database) {
    try {
      db.prepare('ALTER TABLE bin_items ADD COLUMN expiry_date TEXT').run();
    } catch (err) {
      if (!/duplicate column name/i.test(String((err as Error)?.message ?? ''))) throw err;
    }
  },
  async postgres(pool) {
    await pool.query('ALTER TABLE bin_items ADD COLUMN IF NOT EXISTS expiry_date TEXT');
  },
};
