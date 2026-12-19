import type { ShoppingListEntry } from '@/types';

export const NO_CATEGORY = 'Other';

function line(e: ShoppingListEntry): string {
  const amount = e.amount_needed ?? 1;
  const unit = e.unit_abbreviation || e.unit_name;
  const qty = amount > 1 || unit ? ` ×${amount}${unit && unit !== 'pcs' ? ` ${unit}` : ''}` : '';
  const bin = e.target_bin_name ?? e.origin_bin_name;
  return `- ${e.name}${qty}${bin ? ` (${bin})` : ''}`;
}

/** Group entries by category name (Other last), keeping the given order inside each group. */
export function groupByCategory(entries: ShoppingListEntry[]): Array<{ category: string; entries: ShoppingListEntry[] }> {
  const groups = new Map<string, ShoppingListEntry[]>();
  for (const e of entries) {
    const key = e.category_name || NO_CATEGORY;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === NO_CATEGORY ? 1 : b === NO_CATEGORY ? -1 : a.localeCompare(b)))
    .map(([category, list]) => ({ category, entries: list }));
}

/** Plain text for WhatsApp: one block per location when several are shown, grouped by category. */
export function shoppingListText(entries: ShoppingListEntry[]): string {
  const byLocation = new Map<string, ShoppingListEntry[]>();
  for (const e of entries) byLocation.set(e.location_name ?? '', [...(byLocation.get(e.location_name ?? '') ?? []), e]);
  const blocks: string[] = [];
  for (const [location, list] of byLocation) {
    const lines: string[] = [];
    if (byLocation.size > 1 && location) lines.push(`${location}:`);
    for (const g of groupByCategory(list)) {
      lines.push(`${g.category}`, ...g.entries.map(line));
    }
    blocks.push(lines.join('\n'));
  }
  return `Shopping list\n\n${blocks.join('\n\n')}`;
}

/** "Spare: 8 at Zeeland (Cupboard)" for an entry whose product is plentiful at another location. */
export function spareText(spare: { location_name: string; spare: number; bin_name: string | null }[]): string {
  return `Spare: ${spare.map((s) => `${s.spare} at ${s.location_name}${s.bin_name ? ` (${s.bin_name})` : ''}`).join(', ')}`;
}
