import type { Migration } from './types.js';

/**
 * Shared (instance-wide) maintained lists: item categories, units and bin types.
 * They are not tied to a location, so the same list serves every location.
 * Default rows are inserted once at start-up by `seedDefaultLists()`.
 */
const SQLITE_SQL = `
  CREATE TABLE IF NOT EXISTS categories (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL UNIQUE,
    color      TEXT NOT NULL DEFAULT '',
    icon       TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS units (
    id           TEXT PRIMARY KEY,
    name         TEXT NOT NULL UNIQUE,
    abbreviation TEXT NOT NULL DEFAULT '',
    created_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS bin_types (
    id                TEXT PRIMARY KEY,
    name              TEXT NOT NULL UNIQUE,
    icon              TEXT NOT NULL DEFAULT '',
    color             TEXT NOT NULL DEFAULT '',
    default_item_kind TEXT NOT NULL DEFAULT 'durable' CHECK (default_item_kind IN ('durable', 'consumable', 'perishable')),
    created_at        TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
  );
`;

const PG_SQL = SQLITE_SQL.replaceAll("(datetime('now'))", '(NOW())');

export const lookupLists: Migration = {
  name: '0015_lookup_lists',
  sqlite(db) {
    db.exec(SQLITE_SQL);
  },
  async postgres(pool) {
    await pool.query(PG_SQL);
  },
};
