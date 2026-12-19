import { generateUuid, query } from '../db.js';

export type ItemEventAction = 'added' | 'used' | 'restocked' | 'used_up' | 'removed' | 'moved' | 'edited' | 'bin_moved' | 'bin_lent' | 'bin_returned';

type QueryFn = <T = any>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;

export interface ItemEventInput {
  binId: string;
  itemId: string | null;
  itemName: string;
  action: ItemEventAction;
  quantityDelta?: number | null;
  quantityAfter?: number | null;
  detail?: string | null;
  userId?: string | null;
}

/** Append one row to the bin's item history. */
export async function recordItemEvent(e: ItemEventInput, q: QueryFn = query): Promise<void> {
  await q(
    `INSERT INTO bin_item_events (id, bin_id, item_id, item_name, action, quantity_delta, quantity_after, detail, user_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [generateUuid(), e.binId, e.itemId, e.itemName, e.action, e.quantityDelta ?? null, e.quantityAfter ?? null, e.detail ?? null, e.userId ?? null],
  );
}
