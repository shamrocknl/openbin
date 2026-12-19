import { d, generateUuid, isUniqueViolation, query, withTransaction } from '../db.js';
import { computeChanges } from './activityLog.js';
import { fetchBinById } from './binQueries.js';
import { replaceCustomFieldValues } from './customFieldHelpers.js';
import { assertItemRefsExist, defaultKindForBin, type ItemInput, parseItemInput, statusForQuantity } from './itemFields.js';
import { assertBinCreationAllowedTx } from './planGate.js';
import { generateShortCode } from './shortCode.js';

export function buildBinSetClauses(fields: {
  name?: unknown;
  areaId?: unknown;
  notes?: unknown;
  tags?: unknown;
  icon?: unknown;
  color?: unknown;
  cardStyle?: unknown;
  visibility?: unknown;
  status?: unknown;
  typeId?: string | null;
}): { setClauses: string[]; params: unknown[]; nextParamIdx: number } {
  const setClauses: string[] = [`updated_at = ${d.now()}`];
  const params: unknown[] = [];
  let paramIdx = 1;

  if (fields.name !== undefined) {
    setClauses.push(`name = $${paramIdx++}`);
    params.push(fields.name);
  }
  if (fields.areaId !== undefined) {
    setClauses.push(`area_id = $${paramIdx++}`);
    params.push(fields.areaId || null);
  }
  if (fields.notes !== undefined) {
    setClauses.push(`notes = $${paramIdx++}`);
    params.push(fields.notes);
  }
  if (fields.tags !== undefined) {
    setClauses.push(`tags = $${paramIdx++}`);
    params.push(fields.tags);
  }
  if (fields.icon !== undefined) {
    setClauses.push(`icon = $${paramIdx++}`);
    params.push(fields.icon);
  }
  if (fields.color !== undefined) {
    setClauses.push(`color = $${paramIdx++}`);
    params.push(fields.color);
  }
  if (fields.cardStyle !== undefined) {
    setClauses.push(`card_style = $${paramIdx++}`);
    params.push(fields.cardStyle);
  }
  if (fields.visibility !== undefined) {
    setClauses.push(`visibility = $${paramIdx++}`);
    params.push(fields.visibility);
  }
  if (fields.status !== undefined) {
    setClauses.push(`status = $${paramIdx++}`);
    params.push(fields.status);
  }

  if (fields.typeId !== undefined) {
    setClauses.push(`type_id = $${paramIdx++}`);
    params.push(fields.typeId);
  }

  return { setClauses, params, nextParamIdx: paramIdx };
}

export interface ItemChanges {
  items_added?: { old: null; new: string[] };
  items_removed?: { old: string[]; new: null };
}

interface ExistingItemRow {
  id: string;
  name: string;
  quantity: number | null;
  kind: string;
  category_id: string | null;
  unit_id: string | null;
  size: string | null;
  owner_user_id: string | null;
  owner_name: string | null;
}

/**
 * Replace a bin's item list with `newItems`, keeping what the caller did not mention.
 * An incoming item is matched to an existing one by `id`, otherwise by name (each existing
 * row is used once). Matched rows are updated in place, so their checkouts, kind, category,
 * unit, size and owner survive; unmatched existing rows are deleted; the rest are inserted.
 */
export async function replaceBinItems(binId: string, newItems: unknown[]): Promise<ItemChanges | null> {
  const inputs: Array<{ input: ItemInput; position: number }> = [];
  newItems.forEach((raw, position) => {
    const input = parseItemInput(raw);
    if (input) inputs.push({ input, position });
  });
  await assertItemRefsExist(inputs.map((i) => i.input));

  const existing = await query<ExistingItemRow>(
    'SELECT id, name, quantity, kind, category_id, unit_id, size, owner_user_id, owner_name FROM bin_items WHERE bin_id = $1 AND deleted_at IS NULL ORDER BY position',
    [binId],
  );
  const oldItemNames = existing.rows.map((r) => r.name);
  const defaultKind = await defaultKindForBin(binId);

  await withTransaction(async (tx) => {
    const unused = new Map(existing.rows.map((r) => [r.id, r]));
    const byName = (name: string) => {
      const lower = name.toLowerCase();
      for (const row of unused.values()) if (row.name.toLowerCase() === lower) return row;
      return undefined;
    };

    for (const { input, position } of inputs) {
      const match = (input.id && unused.get(input.id)) || byName(input.name);
      if (match) {
        unused.delete(match.id);
        const quantity = input.quantity ?? match.quantity ?? 1;
        await tx(
          `UPDATE bin_items SET product_id = CASE WHEN LOWER(TRIM(name)) = LOWER(TRIM($1)) THEN product_id ELSE NULL END, name = $1, quantity = $2, status = $3, kind = $4, category_id = $5, unit_id = $6, size = $7, owner_user_id = $8, owner_name = $11, position = $9, updated_at = ${d.now()} WHERE id = $10`,
          [
            input.name,
            quantity,
            statusForQuantity(quantity),
            input.kind ?? match.kind,
            input.categoryId === undefined ? match.category_id : input.categoryId,
            input.unitId === undefined ? match.unit_id : input.unitId,
            input.size === undefined ? match.size : input.size,
            input.ownerUserId === undefined ? match.owner_user_id : input.ownerUserId,
            position,
            match.id,
            input.ownerName === undefined ? match.owner_name : input.ownerName,
          ],
        );
      } else {
        await insertBinItem(tx, binId, input, position, defaultKind);
      }
    }
    for (const row of unused.values()) {
      await tx('DELETE FROM bin_items WHERE id = $1', [row.id]);
    }
  });

  const newItemNames = inputs.map((i) => i.input.name);
  const added = newItemNames.filter((n: string) => !oldItemNames.includes(n));
  const removed = oldItemNames.filter((n) => !newItemNames.includes(n));

  if (added.length === 0 && removed.length === 0) return null;

  const changes: ItemChanges = {};
  if (added.length > 0) changes.items_added = { old: null, new: added };
  if (removed.length > 0) changes.items_removed = { old: removed, new: null };
  return changes;
}

/** Insert one item row. Quantity defaults to 1 and kind to the bin type's default. */
export async function insertBinItem(
  tx: (sql: string, params?: unknown[]) => Promise<unknown>,
  binId: string,
  input: ItemInput,
  position: number,
  defaultKind: string,
): Promise<{ id: string; quantity: number }> {
  const id = generateUuid();
  const quantity = input.quantity ?? 1;
  await tx(
    `INSERT INTO bin_items (id, bin_id, name, quantity, status, kind, category_id, unit_id, size, owner_user_id, position)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [id, binId, input.name, quantity, statusForQuantity(quantity), input.kind ?? defaultKind, input.categoryId ?? null, input.unitId ?? null, input.size ?? null, input.ownerUserId ?? null, position],
  );
  return { id, quantity };
}

export async function resolveAreaNameChanges(
  changes: Record<string, { old: unknown; new: unknown }>,
  oldAreaId: string | null,
  newAreaId: string | null,
): Promise<void> {
  if (!changes.area_id) return;

  const oldAreaName = oldAreaId
    ? ((await query<{ name: string }>('SELECT name FROM areas WHERE id = $1', [oldAreaId])).rows[0]?.name ?? '')
    : '';
  const newAreaName = newAreaId
    ? ((await query<{ name: string }>('SELECT name FROM areas WHERE id = $1', [newAreaId])).rows[0]?.name ?? '')
    : '';

  delete changes.area_id;
  changes.area = { old: oldAreaName || null, new: newAreaName || null };
}

/**
 * Build an activity-log diff for a bin update. Compares old DB state against
 * the incoming update fields and merges item-level changes.
 * Returns null when nothing changed.
 */
export async function buildBinUpdateDiff(
  oldBin: Record<string, unknown>,
  updates: { name?: unknown; areaId?: unknown; notes?: unknown; tags?: unknown; icon?: unknown; color?: unknown; cardStyle?: unknown; visibility?: unknown; status?: unknown; typeId?: string | null; customFields?: Record<string, string> },
  itemChanges: ItemChanges | null,
): Promise<Record<string, { old: unknown; new: unknown }> | null> {
  const newObj: Record<string, unknown> = {};
  if (updates.name !== undefined) newObj.name = updates.name;
  if (updates.areaId !== undefined) newObj.area_id = updates.areaId || null;
  if (updates.notes !== undefined) newObj.notes = updates.notes;
  if (updates.tags !== undefined) newObj.tags = updates.tags;
  if (updates.icon !== undefined) newObj.icon = updates.icon;
  if (updates.color !== undefined) newObj.color = updates.color;
  if (updates.cardStyle !== undefined) newObj.card_style = updates.cardStyle;
  if (updates.visibility !== undefined) newObj.visibility = updates.visibility;
  if (updates.status !== undefined) newObj.status = updates.status;
  if (updates.typeId !== undefined) newObj.type_id = updates.typeId;

  const binFieldChanges = computeChanges(oldBin, newObj, Object.keys(newObj));

  await resolveAreaNameChanges(
    binFieldChanges ?? {},
    oldBin.area_id as string | null,
    (newObj.area_id as string | null) ?? null,
  );

  const allChanges = { ...(binFieldChanges ?? {}), ...itemChanges };
  return Object.keys(allChanges).length > 0 ? allChanges : null;
}

export interface InsertBinFields {
  locationId: string;
  name: string;
  areaId: string | null;
  notes: string;
  tags: string[] | string;
  icon: string;
  color: string;
  cardStyle: string;
  createdBy: string;
  visibility: string;
  /** 'active' (default) or 'inactive' */
  status?: string;
  typeId?: string | null;
  items: unknown[];
  customFields?: Record<string, string>;
}

/**
 * Insert a new bin with items, retrying on short-code collision.
 * Used by both create and duplicate handlers.
 *
 * When `assertLimitUserId` is provided, the plan bin-count check is performed
 * inside the transaction with a row-level lock (FOR UPDATE on PG) to prevent
 * concurrent requests from bypassing the limit.
 */
export async function insertBinWithItems(fields: InsertBinFields, assertLimitUserId?: string): Promise<Record<string, any>> {
  const binId = generateUuid();
  const maxRetries = 10;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const shortCode = generateShortCode(fields.name);

    try {
      await withTransaction(async (tx) => {
        // Enforce bin creation limit inside the transaction to prevent TOCTOU bypass
        if (assertLimitUserId) {
          await assertBinCreationAllowedTx(assertLimitUserId, tx);
        }

        await tx(
          `INSERT INTO bins (id, short_code, location_id, name, area_id, notes, tags, icon, color, card_style, created_by, visibility, status, type_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
          [binId, shortCode, fields.locationId, (fields.name ?? '').trim(), fields.areaId, fields.notes, fields.tags, fields.icon, fields.color, fields.cardStyle, fields.createdBy, fields.visibility, fields.status ?? 'active', fields.typeId ?? null]
        );

        // Insert items
        const inputs = fields.items.map((raw) => parseItemInput(raw)).filter((i): i is ItemInput => i !== null);
        await assertItemRefsExist(inputs, tx as never);
        const defaultKind = await defaultKindForBin(binId, tx as never);
        for (let i = 0; i < inputs.length; i++) {
          await insertBinItem(tx, binId, inputs[i], i, defaultKind);
        }

        // Insert custom field values
        if (fields.customFields && Object.keys(fields.customFields).length > 0) {
          await replaceCustomFieldValues(binId, fields.customFields, fields.locationId, tx);
        }
      });

      return (await fetchBinById(binId))!;
    } catch (err: unknown) {
      if (isUniqueViolation(err) && attempt < maxRetries) {
        continue;
      }
      throw err;
    }
  }

  throw new Error('Failed to generate unique short code');
}
