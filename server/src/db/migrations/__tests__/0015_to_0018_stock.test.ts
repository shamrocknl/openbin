import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { lookupLists } from '../0015_lookup_lists.js';
import { itemStockFields } from '../0016_item_stock_fields.js';
import { binTypeId } from '../0017_bin_type_id.js';
import { itemEvents } from '../0018_item_events.js';

function legacyDb() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE bins (id TEXT PRIMARY KEY, name TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '');
    CREATE TABLE bin_items (
      id TEXT PRIMARY KEY,
      bin_id TEXT NOT NULL REFERENCES bins(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      quantity INTEGER DEFAULT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT INTO bins (id, name, notes) VALUES ('b1', 'Garage box', 'keep dry');
    INSERT INTO bin_items (id, bin_id, name, quantity) VALUES ('i1', 'b1', 'Drill', NULL), ('i2', 'b1', 'Screws', 40);
  `);
  return db;
}

function runAll(db: Database.Database) {
  for (const m of [lookupLists, itemStockFields, binTypeId, itemEvents]) m.sqlite!(db);
}

describe('migrations 0015-0018 (stock fields)', () => {
  it('turns every existing item into a Durable item in stock and keeps entered quantities', () => {
    const db = legacyDb();
    runAll(db);
    const rows = db.prepare('SELECT id, kind, quantity, status, category_id, unit_id FROM bin_items ORDER BY id').all() as Array<Record<string, unknown>>;
    expect(rows).toEqual([
      { id: 'i1', kind: 'durable', quantity: 1, status: 'in_stock', category_id: null, unit_id: null },
      { id: 'i2', kind: 'durable', quantity: 40, status: 'in_stock', category_id: null, unit_id: null },
    ]);
    db.close();
  });

  it('leaves bin name and notes untouched and adds an empty type', () => {
    const db = legacyDb();
    runAll(db);
    expect(db.prepare('SELECT name, notes, type_id FROM bins').get()).toEqual({ name: 'Garage box', notes: 'keep dry', type_id: null });
    db.close();
  });

  it('is idempotent', () => {
    const db = legacyDb();
    runAll(db);
    expect(() => runAll(db)).not.toThrow();
    expect((db.prepare('SELECT COUNT(*) AS n FROM bin_items').get() as { n: number }).n).toBe(2);
    db.close();
  });

  it('creates the lookup and event tables', () => {
    const db = legacyDb();
    runAll(db);
    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((t) => t.name);
    expect(tables).toEqual(expect.arrayContaining(['categories', 'units', 'bin_types', 'bin_item_events']));
    db.close();
  });
});
