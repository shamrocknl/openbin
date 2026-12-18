import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { Migration } from './types.js';

/**
 * Products link items of the same name (trimmed, case-insensitive) so stock can be
 * added up across bins and locations. bin_items.product_id has no foreign key: the
 * schema files create bin_items before products, and the API keeps the link in step.
 */
const SQLITE_SQL = `
  CREATE TABLE IF NOT EXISTS products (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    name_key        TEXT NOT NULL UNIQUE,
    category_id     TEXT REFERENCES categories(id) ON DELETE SET NULL,
    default_unit_id TEXT REFERENCES units(id) ON DELETE SET NULL,
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
  );
`;
const PG_SQL = SQLITE_SQL.replaceAll("(datetime('now'))", '(NOW())');

interface ItemRow {
  id: string;
  name: string;
  category_id: string | null;
  unit_id: string | null;
}

/** name_key used everywhere products are looked up. */
export function productKey(name: string): string {
  return name.trim().toLowerCase();
}

/** Group item rows by product key, keeping the first row's category and unit. */
export function planProducts(items: ItemRow[]): Map<string, { id: string; name: string; category_id: string | null; unit_id: string | null; itemIds: string[] }> {
  const products = new Map<string, { id: string; name: string; category_id: string | null; unit_id: string | null; itemIds: string[] }>();
  for (const item of items) {
    const key = productKey(item.name);
    if (!key) continue;
    const existing = products.get(key);
    if (existing) {
      existing.itemIds.push(item.id);
    } else {
      products.set(key, { id: randomUUID(), name: item.name.trim(), category_id: item.category_id, unit_id: item.unit_id, itemIds: [item.id] });
    }
  }
  return products;
}

function addColumn(db: Database.Database): void {
  try {
    db.prepare('ALTER TABLE bin_items ADD COLUMN product_id TEXT').run();
  } catch (err) {
    if (!/duplicate column name/i.test(String((err as Error)?.message ?? ''))) throw err;
  }
}

export const products: Migration = {
  name: '0020_products',
  sqlite(db) {
    db.exec(SQLITE_SQL);
    addColumn(db);
    db.prepare('CREATE INDEX IF NOT EXISTS idx_bin_items_product ON bin_items(product_id)').run();
    const items = db.prepare('SELECT id, name, category_id, unit_id FROM bin_items WHERE product_id IS NULL ORDER BY position').all() as ItemRow[];
    const insert = db.prepare('INSERT OR IGNORE INTO products (id, name, name_key, category_id, default_unit_id) VALUES (?, ?, ?, ?, ?)');
    const link = db.prepare('UPDATE bin_items SET product_id = (SELECT id FROM products WHERE name_key = ?) WHERE id = ?');
    db.transaction(() => {
      for (const [key, p] of planProducts(items)) {
        insert.run(p.id, p.name, key, p.category_id, p.unit_id);
        for (const id of p.itemIds) link.run(key, id);
      }
    })();
  },
  async postgres(pool) {
    await pool.query(PG_SQL);
    await pool.query('ALTER TABLE bin_items ADD COLUMN IF NOT EXISTS product_id TEXT');
    await pool.query('CREATE INDEX IF NOT EXISTS idx_bin_items_product ON bin_items(product_id)');
    const items = (await pool.query('SELECT id, name, category_id, unit_id FROM bin_items WHERE product_id IS NULL ORDER BY position')).rows as ItemRow[];
    for (const [key, p] of planProducts(items)) {
      await pool.query(
        'INSERT INTO products (id, name, name_key, category_id, default_unit_id) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (name_key) DO NOTHING',
        [p.id, p.name, key, p.category_id, p.unit_id],
      );
      await pool.query('UPDATE bin_items SET product_id = (SELECT id FROM products WHERE name_key = $1) WHERE id = ANY($2::text[])', [key, p.itemIds]);
    }
  },
};
