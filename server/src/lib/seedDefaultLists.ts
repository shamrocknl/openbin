import crypto from 'node:crypto';
import type { DatabaseEngine } from '../db/types.js';

const SEED_KEY = 'seed_default_lists_v1';

export const DEFAULT_UNITS: Array<{ name: string; abbreviation: string }> = [
  { name: 'pcs', abbreviation: 'pcs' },
  { name: 'pack', abbreviation: 'pack' },
  { name: 'can', abbreviation: 'can' },
  { name: 'bottle', abbreviation: 'btl' },
  { name: 'jar', abbreviation: 'jar' },
  { name: 'roll', abbreviation: 'roll' },
];

export const DEFAULT_BIN_TYPES: Array<{ name: string; icon: string; color: string; kind: 'durable' | 'consumable' | 'perishable' }> = [
  { name: 'Plastic storage box', icon: 'Container', color: '', kind: 'durable' },
  { name: 'Moving box', icon: 'Package', color: '', kind: 'durable' },
  { name: 'IKEA Samla', icon: 'Boxes', color: '', kind: 'durable' },
  { name: 'Drawer', icon: 'Rows3', color: '', kind: 'durable' },
  { name: 'Pantry cupboard', icon: 'DoorClosed', color: '', kind: 'perishable' },
  { name: 'Pantry shelf', icon: 'Library', color: '', kind: 'perishable' },
  { name: 'Fridge / freezer', icon: 'Refrigerator', color: '', kind: 'perishable' },
  { name: 'Supply cupboard', icon: 'SprayCan', color: '', kind: 'consumable' },
  { name: 'Wardrobe / clothes box', icon: 'Shirt', color: '', kind: 'durable' },
];

/**
 * Insert the starting units and bin types once per database. Guarded by a settings
 * flag so rows the family deleted or renamed are never re-created on the next start.
 */
export async function seedDefaultLists(eng: DatabaseEngine): Promise<void> {
  const done = await eng.query('SELECT 1 FROM settings WHERE key = $1', [SEED_KEY]);
  if (done.rows.length > 0) return;

  for (const u of DEFAULT_UNITS) {
    await eng.query(
      'INSERT INTO units (id, name, abbreviation) VALUES ($1, $2, $3) ON CONFLICT (name) DO NOTHING',
      [crypto.randomUUID(), u.name, u.abbreviation],
    );
  }
  for (const t of DEFAULT_BIN_TYPES) {
    await eng.query(
      'INSERT INTO bin_types (id, name, icon, color, default_item_kind) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (name) DO NOTHING',
      [crypto.randomUUID(), t.name, t.icon, t.color, t.kind],
    );
  }
  await eng.query("INSERT INTO settings (key, value) VALUES ($1, '1') ON CONFLICT (key) DO NOTHING", [SEED_KEY]);
}
