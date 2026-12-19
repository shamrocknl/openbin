import type Database from 'better-sqlite3';
import type { Migration } from './types.js';

/**
 * Where a bin belongs. bins.location_id / area_id stay the bin's current position; the home
 * columns are only set while the bin is away (empty = at home). back_by_date is optional.
 */
const COLUMNS = ['home_location_id TEXT', 'home_area_id TEXT', 'back_by_date TEXT'];

export const binHome: Migration = {
  name: '0024_bin_home',
  sqlite(db: Database.Database) {
    for (const col of COLUMNS) {
      try {
        db.prepare(`ALTER TABLE bins ADD COLUMN ${col}`).run();
      } catch (err) {
        if (!/duplicate column name/i.test(String((err as Error)?.message ?? ''))) throw err;
      }
    }
  },
  async postgres(pool) {
    for (const col of COLUMNS) {
      await pool.query(`ALTER TABLE bins ADD COLUMN IF NOT EXISTS ${col}`);
    }
  },
};
