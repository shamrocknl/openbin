import type Database from 'better-sqlite3';
import type { Migration } from './types.js';

/**
 * Lending a bin to a person (checked_out_*) and season reminders.
 * checked_out_back_by is separate from back_by_date, which belongs to temporary moves.
 * season_reminder holds JSON: { message, month, day, targetLocationId, targetAreaId }.
 */
const COLUMNS = ['checked_out_to TEXT', 'checked_out_at TEXT', 'checked_out_by TEXT', 'checked_out_back_by TEXT', 'season_reminder TEXT'];

export const lendAndReminders: Migration = {
  name: '0026_lend_and_reminders',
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
    for (const col of COLUMNS) await pool.query(`ALTER TABLE bins ADD COLUMN IF NOT EXISTS ${col}`);
  },
};
