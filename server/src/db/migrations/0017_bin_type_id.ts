import type Database from 'better-sqlite3';
import type { Migration } from './types.js';

/** Adds `bins.type_id` (optional bin type). Existing bins stay untyped. */
export const binTypeId: Migration = {
  name: '0017_bin_type_id',
  sqlite(db: Database.Database) {
    try {
      db.prepare('ALTER TABLE bins ADD COLUMN type_id TEXT REFERENCES bin_types(id) ON DELETE SET NULL').run();
    } catch (err) {
      if (!/duplicate column name/i.test(String((err as Error)?.message ?? ''))) throw err;
    }
    db.prepare('CREATE INDEX IF NOT EXISTS idx_bins_type ON bins(type_id)').run();
  },
  async postgres(pool) {
    await pool.query('ALTER TABLE bins ADD COLUMN IF NOT EXISTS type_id TEXT REFERENCES bin_types(id) ON DELETE SET NULL');
    await pool.query('CREATE INDEX IF NOT EXISTS idx_bins_type ON bins(type_id)');
  },
};
