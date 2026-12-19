import { apiFetch } from '@/lib/api';
import { Events, notify } from '@/lib/eventBus';
import type { ItemEvent, ItemKind } from '@/types';

export interface ItemStockResult {
  id: string;
  quantity: number;
  status: 'in_stock' | 'out_of_stock';
}

function refresh(quiet?: boolean) {
  if (!quiet) notify(Events.BINS);
}

/** Some was used (consumable, perishable). */
export async function consumeItem(binId: string, itemId: string, amount = 1, quiet = false): Promise<ItemStockResult> {
  const r = await apiFetch<ItemStockResult>(`/api/bins/${binId}/items/${itemId}/use`, { method: 'POST', body: { amount } });
  refresh(quiet);
  return r;
}

/** Bought more (consumable, perishable). */
export async function restockItem(binId: string, itemId: string, amount = 1, quiet = false, expiryDate?: string | null): Promise<ItemStockResult> {
  const r = await apiFetch<ItemStockResult>(`/api/bins/${binId}/items/${itemId}/restock`, { method: 'POST', body: { amount, ...(expiryDate ? { expiryDate } : {}) } });
  refresh(quiet);
  return r;
}

/** Gone, buy again: quantity 0 and onto the shopping list. */
export async function markItemUsedUp(binId: string, itemId: string): Promise<ItemStockResult & { shoppingListEntryId: string | null }> {
  const r = await apiFetch<ItemStockResult & { shoppingListEntryId: string | null }>(`/api/bins/${binId}/items/${itemId}/used-up`, { method: 'POST' });
  notify(Events.BINS);
  notify(Events.SHOPPING_LIST);
  return r;
}

/** Gone, not needed again: hidden from the bin, kept in history. */
export async function removeItem(binId: string, itemId: string): Promise<void> {
  await apiFetch(`/api/bins/${binId}/items/${itemId}/remove`, { method: 'POST' });
  notify(Events.BINS);
}

/** Undo a Remove. */
export async function restoreItem(binId: string, itemId: string): Promise<void> {
  await apiFetch(`/api/bins/${binId}/items/${itemId}/restore`, { method: 'POST' });
  notify(Events.BINS);
}

export async function moveItem(binId: string, itemId: string, toBinId: string): Promise<void> {
  await apiFetch(`/api/bins/${binId}/items/${itemId}/move`, { method: 'POST', body: { toBinId } });
  notify(Events.BINS);
}

export interface ItemDetailsInput {
  name: string;
  quantity?: number;
  kind?: ItemKind;
  categoryId?: string | null;
  unitId?: string | null;
  size?: string | null;
  ownerUserId?: string | null;
  ownerName?: string | null;
  notes?: string;
  photoId?: string | null;
  expiryDate?: string | null;
  minStock?: number | null;
}

/** Edit an item's details (name, quantity, kind, category, unit, size). */
export async function updateItemDetails(binId: string, itemId: string, body: ItemDetailsInput): Promise<void> {
  await apiFetch(`/api/bins/${binId}/items/${itemId}`, { method: 'PUT', body });
  notify(Events.BINS);
}

/**
 * Set kind and/or category on several items at once (Contents multi-select).
 * Items that cannot change (e.g. a checked-out durable item changing kind) are reported, not fatal.
 */
export async function updateItemsKindCategory(
  binId: string,
  items: Array<{ id: string; name: string }>,
  patch: { kind?: ItemKind; categoryId?: string | null },
): Promise<{ updated: number; failed: string[] }> {
  const results = await Promise.allSettled(
    items.map((i) => apiFetch(`/api/bins/${binId}/items/${i.id}`, { method: 'PUT', body: { name: i.name, ...patch } })),
  );
  notify(Events.BINS);
  const failed = items.filter((_, idx) => results[idx].status === 'rejected').map((i) => i.name);
  return { updated: items.length - failed.length, failed };
}

/** Total stock and minimum of a product at a location (item panel). */
export async function fetchProductStock(productId: string, locationId: string): Promise<{ total: number; min_stock: number | null }> {
  return apiFetch(`/api/products/${productId}/stock?location_id=${encodeURIComponent(locationId)}`);
}

export async function fetchItemEvents(binId: string, limit = 50, offset = 0): Promise<{ results: ItemEvent[]; count: number }> {
  return apiFetch<{ results: ItemEvent[]; count: number }>(`/api/bins/${binId}/events?limit=${limit}&offset=${offset}`);
}
