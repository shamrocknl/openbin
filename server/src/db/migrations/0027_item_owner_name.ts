import type Database from 'better-sqlite3';
import type { Migration } from './types.js';

/** bin_items.owner_name: an owner that has no account (a family member), used when owner_user_id is empty. */
export const itemOwnerName: Migration = {
  name: '0027_item_owner_name',
  sqlite(db: Database.Database) {
    try {
      db.prepare('ALTER TABLE bin_items ADD COLUMN owner_name TEXT').run();
    } catch (err) {
      if (!/duplicate column name/i.test(String((err as Error)?.message ?? ''))) throw err;
    }
  },
  async postgres(pool) {
    await pool.query('ALTER TABLE bin_items ADD COLUMN IF NOT EXISTS owner_name TEXT');
  },
};
