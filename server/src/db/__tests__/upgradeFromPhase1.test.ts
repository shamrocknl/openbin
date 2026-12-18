import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { POST_MIGRATION_INDEXES } from '../init.js';
import { migrations } from '../migrations/index.js';
import { runSqliteMigrations } from '../migrations/runner.js';

const schema = fs.readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'schema.sqlite.sql'),
  'utf-8',
);

/** A database as it was before Phase 2: the current schema minus everything Phase 2 added. */
function phase1Database(): Database.Database {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = OFF');
  db.exec(schema);
  db.exec(POST_MIGRATION_INDEXES);
  db.exec('DROP INDEX idx_bin_items_product; DROP INDEX idx_shopping_auto_unique;');
  db.exec('DROP TABLE location_minimums; DROP TABLE products;');
  db.exec('ALTER TABLE bin_items DROP COLUMN product_id; ALTER TABLE bin_items DROP COLUMN expiry_date;');
  for (const col of ['product_id', 'amount_needed', 'target_bin_id', 'source']) {
    db.exec(`ALTER TABLE shopping_list_items DROP COLUMN ${col}`);
  }
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY NOT NULL, applied_at TEXT NOT NULL DEFAULT (datetime(\'now\')))');
  for (const m of migrations) {
    if (!/^002[0-3]_/.test(m.name)) db.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(m.name);
  }
  return db;
}

describe('starting on a database from before Phase 2', () => {
  it('loads the schema, runs migrations 0020 to 0023 and creates the indexes', () => {
    const db = phase1Database();
    // This is what init does on every start, in this order.
    expect(() => db.exec(schema)).not.toThrow();
    runSqliteMigrations(db, migrations);
    db.exec(POST_MIGRATION_INDEXES);
    const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all() as { name: string }[];
    const names = indexes.map((i) => i.name);
    expect(names).toContain('idx_bin_items_product');
    expect(names).toContain('idx_shopping_auto_unique');
    db.exec(schema);
    db.exec(POST_MIGRATION_INDEXES);
  });
});
