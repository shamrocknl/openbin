import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { pruneOrphanProductsMigration as migration } from '../0028_prune_orphan_products.js';

function db0() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE products (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE location_minimums (product_id TEXT, location_id TEXT, min_stock INTEGER);
    CREATE TABLE bin_items (id TEXT PRIMARY KEY, bin_id TEXT, product_id TEXT, deleted_at TEXT);
    CREATE TABLE shopping_list_items (id TEXT PRIMARY KEY, product_id TEXT, source TEXT);
    INSERT INTO products VALUES ('kept', 'Pasta'), ('ghost', 'Rice'), ('manual', 'Soap'), ('removed', 'Tea');
    INSERT INTO location_minimums VALUES ('kept', 'l1', 3), ('ghost', 'l1', 4), ('manual', 'l1', 2), ('removed', 'l1', 1);
    INSERT INTO bin_items VALUES ('i1', 'b1', 'kept', NULL), ('i2', 'b1', 'removed', '2026-12-01');
    INSERT INTO shopping_list_items VALUES ('s1', 'ghost', 'automatic'), ('s2', 'manual', 'manual'), ('s3', 'kept', 'automatic');
  `);
  return db;
}

describe('0028 prune orphan products', () => {
  it('removes products without live items, with their minimums and automatic entries; keeps the rest', () => {
    const db = db0();
    migration.sqlite!(db);
    expect(db.prepare('SELECT id FROM products ORDER BY id').all()).toEqual([{ id: 'kept' }, { id: 'manual' }]);
    expect(db.prepare('SELECT product_id FROM location_minimums ORDER BY product_id').all()).toEqual([{ product_id: 'kept' }, { product_id: 'manual' }]);
    expect(db.prepare('SELECT id FROM shopping_list_items ORDER BY id').all()).toEqual([{ id: 's2' }, { id: 's3' }]);
    // a removed item no longer points to the deleted product
    expect(db.prepare("SELECT product_id FROM bin_items WHERE id = 'i2'").get()).toEqual({ product_id: null });
  });

  it('is safe to run twice', () => {
    const db = db0();
    migration.sqlite!(db);
    migration.sqlite!(db);
    expect(db.prepare('SELECT COUNT(*) AS n FROM products').get()).toEqual({ n: 2 });
  });
});
