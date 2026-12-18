import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { lookupLists } from '../0015_lookup_lists.js';
import { itemStockFields } from '../0016_item_stock_fields.js';
import { productKey, products } from '../0020_products.js';
import { locationMinimums } from '../0021_location_minimums.js';
import { itemExpiry } from '../0022_item_expiry.js';
import { shoppingListStock } from '../0023_shopping_list_stock.js';

function db0() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE locations (id TEXT PRIMARY KEY);
    CREATE TABLE bins (id TEXT PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE bin_items (
      id TEXT PRIMARY KEY, bin_id TEXT NOT NULL REFERENCES bins(id), name TEXT NOT NULL,
      quantity INTEGER DEFAULT NULL, position INTEGER NOT NULL DEFAULT 0, deleted_at TEXT
    );
    CREATE TABLE shopping_list_items (id TEXT PRIMARY KEY, location_id TEXT NOT NULL, name TEXT NOT NULL, origin_bin_id TEXT);
    INSERT INTO locations VALUES ('l1');
    INSERT INTO bins VALUES ('b1', 'Shelf 1'), ('b2', 'Shelf 3');
    INSERT INTO bin_items (id, bin_id, name, quantity, position) VALUES
      ('i1', 'b1', 'Pasta', 2, 0), ('i2', 'b2', ' pasta ', 3, 0), ('i3', 'b2', 'Rice', 1, 1);
    INSERT INTO shopping_list_items VALUES ('s1', 'l1', 'Milk', NULL);
  `);
  for (const m of [lookupLists, itemStockFields]) m.sqlite!(db);
  return db;
}

describe('migrations 0020-0023 (products, minimums, expiry, shopping list)', () => {
  it('links items of the same name to one product and is safe to run twice', () => {
    const db = db0();
    for (const m of [products, locationMinimums, itemExpiry, shoppingListStock]) m.sqlite!(db);
    const rows = db.prepare('SELECT id, product_id FROM bin_items ORDER BY id').all() as Array<{ id: string; product_id: string }>;
    expect(rows[0].product_id).toBe(rows[1].product_id);
    expect(rows[2].product_id).not.toBe(rows[0].product_id);
    expect(db.prepare('SELECT COUNT(*) AS n FROM products').get()).toEqual({ n: 2 });
    for (const m of [products, locationMinimums, itemExpiry, shoppingListStock]) m.sqlite!(db);
    expect(db.prepare('SELECT COUNT(*) AS n FROM products').get()).toEqual({ n: 2 });
  });

  it('adds expiry and keeps existing shopping entries as manual with amount 1', () => {
    const db = db0();
    for (const m of [products, locationMinimums, itemExpiry, shoppingListStock]) m.sqlite!(db);
    expect(db.prepare('SELECT expiry_date FROM bin_items WHERE id = ?').get('i1')).toEqual({ expiry_date: null });
    expect(db.prepare('SELECT source, amount_needed, product_id FROM shopping_list_items').get()).toEqual({ source: 'manual', amount_needed: 1, product_id: null });
  });

  it('allows one automatic entry per product and location', () => {
    const db = db0();
    for (const m of [products, locationMinimums, itemExpiry, shoppingListStock]) m.sqlite!(db);
    const ins = db.prepare("INSERT INTO shopping_list_items (id, location_id, name, product_id, source) VALUES (?, 'l1', 'Pasta', 'p1', 'automatic')");
    ins.run('a1');
    expect(() => ins.run('a2')).toThrow();
  });

  it('productKey trims and lowercases', () => {
    expect(productKey('  Toilet Paper ')).toBe('toilet paper');
  });
});
