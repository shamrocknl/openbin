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

describe('starting on a database from before Phase 3', () => {
  it('adds the home columns to bins and keeps existing bins at home', () => {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = OFF');
    db.exec(schema);
    db.exec(POST_MIGRATION_INDEXES);
    for (const col of ['home_location_id', 'home_area_id', 'back_by_date', 'checked_out_to', 'checked_out_at', 'checked_out_by', 'checked_out_back_by', 'season_reminder']) db.exec(`ALTER TABLE bins DROP COLUMN ${col}`);
    db.exec('ALTER TABLE bin_items DROP COLUMN bring_to_location_id');
    db.exec('ALTER TABLE bin_items DROP COLUMN owner_name');
    db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY NOT NULL, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");
    for (const m of migrations) {
      if (!/^00(2[4-9]|[3-9]\d)_/.test(m.name)) db.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(m.name);
    }
    db.prepare("INSERT INTO bins (id, location_id, name, short_code) VALUES ('b1', 'l1', 'Old bin', 'ABC123')").run();

    expect(() => db.exec(schema)).not.toThrow();
    runSqliteMigrations(db, migrations);
    db.exec(POST_MIGRATION_INDEXES);

    const row = db.prepare('SELECT home_location_id, home_area_id, back_by_date FROM bins WHERE id = ?').get('b1');
    expect(row).toEqual({ home_location_id: null, home_area_id: null, back_by_date: null });
    expect(db.prepare('SELECT checked_out_to, season_reminder FROM bins WHERE id = ?').get('b1')).toEqual({ checked_out_to: null, season_reminder: null });
    expect(() => db.prepare('SELECT bring_to_location_id, owner_name FROM bin_items').all()).not.toThrow();
  });
});
