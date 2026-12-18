import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import type { DatabaseEngine } from '../../db/types.js';
import { DEFAULT_BIN_TYPES, DEFAULT_UNITS, seedDefaultLists } from '../seedDefaultLists.js';

function makeEngine() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE units (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, abbreviation TEXT NOT NULL DEFAULT '');
    CREATE TABLE bin_types (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, icon TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '', default_item_kind TEXT NOT NULL);
  `);
  const eng = {
    query: async (sql: string, params: unknown[] = []) => {
      const stmt = db.prepare(sql.replace(/\$(\d+)/g, '?'));
      if (stmt.reader) return { rows: stmt.all(...params) };
      stmt.run(...params);
      return { rows: [] };
    },
  } as unknown as DatabaseEngine;
  return { db, eng };
}

describe('seedDefaultLists', () => {
  it('inserts the starting units and bin types once', async () => {
    const { db, eng } = makeEngine();
    await seedDefaultLists(eng);
    expect((db.prepare('SELECT COUNT(*) n FROM units').get() as { n: number }).n).toBe(DEFAULT_UNITS.length);
    expect((db.prepare('SELECT COUNT(*) n FROM bin_types').get() as { n: number }).n).toBe(DEFAULT_BIN_TYPES.length);
  });

  it('does not bring back rows that were deleted', async () => {
    const { db, eng } = makeEngine();
    await seedDefaultLists(eng);
    db.prepare("DELETE FROM units WHERE name = 'jar'").run();
    await seedDefaultLists(eng);
    expect(db.prepare("SELECT 1 FROM units WHERE name = 'jar'").get()).toBeUndefined();
  });
});
