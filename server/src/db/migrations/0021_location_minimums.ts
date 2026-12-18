import type { Migration } from './types.js';

/** Minimum stock of a product at one location (applies to all bins of that location). */
const SQLITE_SQL = `
  CREATE TABLE IF NOT EXISTS location_minimums (
    product_id  TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
    min_stock   INTEGER NOT NULL CHECK (min_stock >= 0),
    PRIMARY KEY (product_id, location_id)
  );
  CREATE INDEX IF NOT EXISTS idx_location_minimums_location ON location_minimums(location_id);
`;

export const locationMinimums: Migration = {
  name: '0021_location_minimums',
  sqlite(db) {
    db.exec(SQLITE_SQL);
  },
  async postgres(pool) {
    await pool.query(SQLITE_SQL);
  },
};
