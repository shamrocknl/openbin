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
export async function restockItem(binId: string, itemId: string, amount = 1, quiet = false): Promise<ItemStockResult> {
  const r = await apiFetch<ItemStockResult>(`/api/bins/${binId}/items/${itemId}/restock`, { method: 'POST', body: { amount } });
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
}

/** Edit an item's details (name, quantity, kind, category, unit, size). */
export async function updateItemDetails(binId: string, itemId: string, body: ItemDetailsInput): Promise<void> {
  await apiFetch(`/api/bins/${binId}/items/${itemId}`, { method: 'PUT', body });
  notify(Events.BINS);
}

export async function fetchItemEvents(binId: string, limit = 50, offset = 0): Promise<{ results: ItemEvent[]; count: number }> {
  return apiFetch<{ results: ItemEvent[]; count: number }>(`/api/bins/${binId}/events?limit=${limit}&offset=${offset}`);
}
