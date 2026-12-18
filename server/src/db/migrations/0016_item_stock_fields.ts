import type Database from 'better-sqlite3';
import type { Migration } from './types.js';

/**
 * Stock fields on items: kind, category, unit, status, size, owner.
 * Existing items become Durable, in stock; items without a quantity get quantity 1.
 * The quantity column stays nullable on upgraded databases (SQLite cannot add NOT NULL
 * in place); the API always writes a whole number >= 0.
 */
function safeAlterSqlite(db: Database.Database, sql: string): void {
  try {
    db.prepare(sql).run();
  } catch (err) {
    if (/duplicate column name/i.test(String((err as Error)?.message ?? ''))) return;
    throw err;
  }
}

const SQLITE_COLUMNS = [
  "ALTER TABLE bin_items ADD COLUMN kind TEXT NOT NULL DEFAULT 'durable' CHECK (kind IN ('durable', 'consumable', 'perishable'))",
  'ALTER TABLE bin_items ADD COLUMN category_id TEXT REFERENCES categories(id) ON DELETE SET NULL',
  'ALTER TABLE bin_items ADD COLUMN unit_id TEXT REFERENCES units(id) ON DELETE SET NULL',
  "ALTER TABLE bin_items ADD COLUMN status TEXT NOT NULL DEFAULT 'in_stock' CHECK (status IN ('in_stock', 'out_of_stock'))",
  'ALTER TABLE bin_items ADD COLUMN size TEXT',
  'ALTER TABLE bin_items ADD COLUMN owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL',
];

const PG_COLUMNS = [
  "ALTER TABLE bin_items ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'durable' CHECK (kind IN ('durable', 'consumable', 'perishable'))",
  'ALTER TABLE bin_items ADD COLUMN IF NOT EXISTS category_id TEXT REFERENCES categories(id) ON DELETE SET NULL',
  'ALTER TABLE bin_items ADD COLUMN IF NOT EXISTS unit_id TEXT REFERENCES units(id) ON DELETE SET NULL',
  "ALTER TABLE bin_items ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'in_stock' CHECK (status IN ('in_stock', 'out_of_stock'))",
  'ALTER TABLE bin_items ADD COLUMN IF NOT EXISTS size TEXT',
  'ALTER TABLE bin_items ADD COLUMN IF NOT EXISTS owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL',
];

export const itemStockFields: Migration = {
  name: '0016_item_stock_fields',
  sqlite(db) {
    for (const sql of SQLITE_COLUMNS) safeAlterSqlite(db, sql);
    db.prepare('UPDATE bin_items SET quantity = 1 WHERE quantity IS NULL').run();
    db.prepare('CREATE INDEX IF NOT EXISTS idx_bin_items_category ON bin_items(category_id)').run();
  },
  async postgres(pool) {
    for (const sql of PG_COLUMNS) await pool.query(sql);
    await pool.query('UPDATE bin_items SET quantity = 1 WHERE quantity IS NULL');
    await pool.query('CREATE INDEX IF NOT EXISTS idx_bin_items_category ON bin_items(category_id)');
  },
};
