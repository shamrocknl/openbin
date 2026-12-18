import type Database from 'better-sqlite3';
import type { Migration } from './types.js';

/**
 * Shopping list entries know their product, the amount needed, the bin they go back to
 * and where they came from (manual, used_up or automatic). At most one automatic entry
 * exists per product and location.
 */
const SQLITE_COLUMNS = [
  'ALTER TABLE shopping_list_items ADD COLUMN product_id TEXT',
  'ALTER TABLE shopping_list_items ADD COLUMN amount_needed INTEGER NOT NULL DEFAULT 1',
  'ALTER TABLE shopping_list_items ADD COLUMN target_bin_id TEXT',
  "ALTER TABLE shopping_list_items ADD COLUMN source TEXT NOT NULL DEFAULT 'manual'",
];
const PG_COLUMNS = SQLITE_COLUMNS.map((s) => s.replace('ADD COLUMN', 'ADD COLUMN IF NOT EXISTS'));
const INDEX_SQL = "CREATE UNIQUE INDEX IF NOT EXISTS idx_shopping_auto_unique ON shopping_list_items(location_id, product_id) WHERE source = 'automatic'";

export const shoppingListStock: Migration = {
  name: '0023_shopping_list_stock',
  sqlite(db: Database.Database) {
    for (const sql of SQLITE_COLUMNS) {
      try {
        db.prepare(sql).run();
      } catch (err) {
        if (!/duplicate column name/i.test(String((err as Error)?.message ?? ''))) throw err;
      }
    }
    db.prepare(INDEX_SQL).run();
  },
  async postgres(pool) {
    for (const sql of PG_COLUMNS) await pool.query(sql);
    await pool.query(INDEX_SQL);
  },
};
