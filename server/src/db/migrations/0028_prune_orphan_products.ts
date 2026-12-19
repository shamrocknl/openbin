import type Database from 'better-sqlite3';
import type { Migration } from './types.js';

/**
 * One-off cleanup: products that no live item points to any more (their last bin was deleted
 * permanently) still had minimums, which showed as "below minimum" ghosts. Removes those products
 * with their minimums and automatic shopping entries. Products with items (also in the trash) and
 * products on a manual shopping list stay. Nothing else is touched.
 */
const ORPHANS = `
  SELECT p.id FROM products p
  WHERE NOT EXISTS (SELECT 1 FROM bin_items bi WHERE bi.product_id = p.id AND bi.deleted_at IS NULL)
    AND NOT EXISTS (SELECT 1 FROM shopping_list_items s WHERE s.product_id = p.id AND s.source <> 'automatic')`;

export const pruneOrphanProductsMigration: Migration = {
  name: '0028_prune_orphan_products',
  sqlite(db: Database.Database) {
    db.prepare(`DELETE FROM shopping_list_items WHERE source = 'automatic' AND product_id IN (${ORPHANS})`).run();
    db.prepare(`DELETE FROM location_minimums WHERE product_id IN (${ORPHANS})`).run();
    db.prepare(`UPDATE bin_items SET product_id = NULL WHERE product_id IN (${ORPHANS})`).run();
    db.prepare(`DELETE FROM products WHERE id IN (${ORPHANS})`).run();
  },
  async postgres(pool) {
    await pool.query(`DELETE FROM shopping_list_items WHERE source = 'automatic' AND product_id IN (${ORPHANS})`);
    await pool.query(`DELETE FROM location_minimums WHERE product_id IN (${ORPHANS})`);
    await pool.query(`UPDATE bin_items SET product_id = NULL WHERE product_id IN (${ORPHANS})`);
    await pool.query(`DELETE FROM products WHERE id IN (${ORPHANS})`);
  },
};
