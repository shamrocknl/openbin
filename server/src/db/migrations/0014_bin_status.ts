import type Database from 'better-sqlite3';
import type { Migration } from './types.js';

/**
 * Adds `bins.status` ('active' | 'inactive'). Inactive bins are physically
 * out of use (e.g. a folded moving box) but keep their short code and label.
 * Existing bins default to 'active'.
 */
function safeAlterSqlite(db: Database.Database, sql: string): void {
  try {
    db.prepare(sql).run();
  } catch (err) {
    const msg = String((err as Error)?.message ?? '');
    if (/duplicate column name/i.test(msg)) return;
    throw err;
  }
}

export const binStatus: Migration = {
  name: '0014_bin_status',
  sqlite(db) {
    safeAlterSqlite(db, "ALTER TABLE bins ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive'))");
    db.prepare('CREATE INDEX IF NOT EXISTS idx_bins_location_status ON bins(location_id, status)').run();
  },
  async postgres(pool) {
    await pool.query(
      "ALTER TABLE bins ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive'))",
    );
    await pool.query('CREATE INDEX IF NOT EXISTS idx_bins_location_status ON bins(location_id, status)');
  },
};
