import { describe, expect, it } from 'vitest';
import type { ShoppingListEntry } from '@/types';
import { groupByCategory, shoppingListText } from '../shoppingText';

function entry(over: Partial<ShoppingListEntry>): ShoppingListEntry {
  return {
    id: 'e', location_id: 'l1', location_name: 'Oosterhout', name: 'Pasta', origin_bin_id: null, origin_bin_name: null,
    origin_bin_icon: null, origin_bin_color: null, origin_bin_trashed: false, created_by: 'u', created_by_name: 'U',
    created_at: '', amount_needed: 1, ...over,
  } as ShoppingListEntry;
}

describe('groupByCategory', () => {
  it('sorts categories alphabetically with Other last', () => {
    const groups = groupByCategory([
      entry({ id: '1', category_name: null }),
      entry({ id: '2', category_name: 'Hardware' }),
      entry({ id: '3', category_name: 'Food' }),
    ]);
    expect(groups.map((g) => g.category)).toEqual(['Food', 'Hardware', 'Other']);
  });
});

describe('shoppingListText', () => {
  it('writes amount, unit and bin, grouped by category', () => {
    const text = shoppingListText([
      entry({ name: 'Pasta', amount_needed: 7, category_name: 'Food', target_bin_name: 'Shelf 1' }),
      entry({ name: 'Screws', amount_needed: 2, category_name: 'Hardware', unit_name: 'pack', unit_abbreviation: 'pk' }),
    ]);
    expect(text).toBe('Shopping list\n\nFood\n- Pasta ×7 (Shelf 1)\nHardware\n- Screws ×2 pk');
  });

  it('adds a heading per location when several are listed', () => {
    const text = shoppingListText([
      entry({ name: 'Milk' }),
      entry({ name: 'Wood', location_name: 'Zeeland', location_id: 'l2' }),
    ]);
    expect(text).toContain('Oosterhout:');
    expect(text).toContain('Zeeland:');
  });
});
