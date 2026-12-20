import type Database from 'better-sqlite3';
import type { Migration } from './types.js';

/** Backfill: oldest photo first (created_at, then id) within each bin. */
const BACKFILL = `UPDATE photos SET position = (
  SELECT COUNT(*) FROM photos p2
  WHERE p2.bin_id = photos.bin_id
    AND (p2.created_at < photos.created_at OR (p2.created_at = photos.created_at AND p2.id < photos.id))
)`;

/** photos.position: the packing order of the photos in a bin (0 = first). */
export const photoPosition: Migration = {
  name: '0029_photo_position',
  sqlite(db: Database.Database) {
    try {
      db.prepare('ALTER TABLE photos ADD COLUMN position INTEGER NOT NULL DEFAULT 0').run();
    } catch (err) {
      if (/duplicate column name/i.test(String((err as Error)?.message ?? ''))) return;
      throw err;
    }
    db.prepare(BACKFILL).run();
  },
  async postgres(pool) {
    const had = await pool.query(
      "SELECT 1 FROM information_schema.columns WHERE table_name = 'photos' AND column_name = 'position'",
    );
    if (had.rows.length > 0) return;
    await pool.query('ALTER TABLE photos ADD COLUMN position INTEGER NOT NULL DEFAULT 0');
    await pool.query(BACKFILL);
  },
};
