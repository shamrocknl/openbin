import { Router } from 'express';
import { d, generateUuid, query, withTransaction } from '../db.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { isLocationAdmin, requireMemberOrAbove, verifyBinAccess, verifyLocationMembership } from '../lib/binAccess.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../lib/httpErrors.js';
import { recordItemEvent } from '../lib/itemEvents.js';
import {
  assertItemRefsExist,
  defaultKindForBin,
  type ItemInput,
  normalizeExpiryDate,
  normalizeQuantity,
  parseItemInput,
  statusForQuantity,
} from '../lib/itemFields.js';
import { assertLocationWritable } from '../lib/planGate.js';
import { ensureProduct, getMinimum, linkUnlinkedItems, setMinimum, syncLocationShopping, syncProductShopping } from '../lib/products.js';
import { logRouteActivity } from '../lib/routeHelpers.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

/** Verify user can edit a bin (must be bin creator or location admin) */
async function verifyBinEditAccess(binId: string, userId: string) {
  const access = await verifyBinAccess(binId, userId);
  if (!access) throw new NotFoundError('Bin not found');
  await requireMemberOrAbove(access.locationId, userId, 'modify items');
  if (access.createdBy !== userId && !(await isLocationAdmin(access.locationId, userId))) {
    throw new ForbiddenError('Only the bin creator or a location admin can modify items');
  }
  return access;
}

interface ItemRow {
  id: string;
  name: string;
  quantity: number | null;
  kind: string;
  category_id: string | null;
  unit_id: string | null;
  status: string;
  size: string | null;
  owner_user_id: string | null;
  owner_name?: string | null;
  notes?: string | null;
  photo_id?: string | null;
  product_id?: string | null;
  expiry_date?: string | null;
  bring_to_location_id?: string | null;
}

const ITEM_COLUMNS = 'id, name, quantity, kind, category_id, unit_id, status, size, owner_user_id, owner_name, notes, photo_id, product_id, expiry_date, bring_to_location_id';

async function getItem(binId: string, itemId: string): Promise<ItemRow> {
  const r = await query<ItemRow>(
    `SELECT ${ITEM_COLUMNS} FROM bin_items WHERE id = $1 AND bin_id = $2 AND deleted_at IS NULL`,
    [itemId, binId],
  );
  if (r.rows.length === 0) throw new NotFoundError('Item not found');
  return r.rows[0];
}

function itemResponse(row: ItemRow, quantity = row.quantity) {
  return {
    id: row.id,
    name: row.name,
    quantity,
    kind: row.kind,
    category_id: row.category_id,
    unit_id: row.unit_id,
    status: row.status,
    size: row.size,
    owner_user_id: row.owner_user_id,
    owner_name: row.owner_name ?? null,
    notes: row.notes ?? '',
    photo_id: row.photo_id ?? null,
    product_id: row.product_id ?? null,
    expiry_date: row.expiry_date ?? null,
    bring_to_location_id: row.bring_to_location_id ?? null,
  };
}

async function touchBin(binId: string) {
  await query(`UPDATE bins SET updated_at = ${d.now()} WHERE id = $1`, [binId]);
}

async function binName(binId: string): Promise<string | undefined> {
  const r = await query<{ name: string }>('SELECT name FROM bins WHERE id = $1', [binId]);
  return r.rows[0]?.name;
}

function positiveAmount(value: unknown, label = 'amount'): number {
  const n = value === undefined ? 1 : normalizeQuantity(value);
  if (n === undefined || n < 1) throw new ValidationError(`${label} must be a whole number of at least 1`);
  return n;
}

function requireStockKind(row: ItemRow, action: string): void {
  if (row.kind === 'durable') {
    throw new ValidationError(`${action} only applies to consumable and perishable items`);
  }
}

router.use(authenticate);

// POST /api/bins/:id/items — add items to a bin
router.post('/:id/items', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { items } = req.body;

  if (!items || !Array.isArray(items) || items.length === 0) {
    throw new ValidationError('items array is required');
  }

  const access = await verifyBinEditAccess(id, req.user!.id);

  await assertLocationWritable(access.locationId);

  const statusResult = await query<{ status: string }>('SELECT status FROM bins WHERE id = $1', [id]);
  if (statusResult.rows[0]?.status === 'inactive') {
    throw new ValidationError('Cannot add items to an inactive bin. Mark it active first.');
  }

  const inputs = items.map((i: unknown) => parseItemInput(i)).filter((i): i is ItemInput => i !== null);
  await assertItemRefsExist(inputs);
  const defaultKind = await defaultKindForBin(id);

  const maxResult = await query<{ max_pos: number | null }>(
    'SELECT MAX(position) as max_pos FROM bin_items WHERE bin_id = $1 AND deleted_at IS NULL',
    [id]
  );
  let nextPos = (maxResult.rows[0]?.max_pos ?? -1) + 1;

  const newItems: Array<ReturnType<typeof itemResponse>> = [];
  await withTransaction(async (tx) => {
    for (const input of inputs) {
      const itemId = generateUuid();
      const quantity = input.quantity ?? 1;
      const kind = input.kind ?? defaultKind;
      await tx(
        `INSERT INTO bin_items (id, bin_id, name, quantity, status, kind, category_id, unit_id, size, owner_user_id, position, expiry_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [itemId, id, input.name, quantity, statusForQuantity(quantity), kind, input.categoryId ?? null, input.unitId ?? null, input.size ?? null, input.ownerUserId ?? null, nextPos++, kind === 'perishable' ? (input.expiryDate ?? null) : null],
      );
      await recordItemEvent({ binId: id, itemId, itemName: input.name, action: 'added', quantityDelta: quantity, quantityAfter: quantity, userId: req.user!.id }, tx);
      newItems.push({
        id: itemId, name: input.name, quantity, kind, category_id: input.categoryId ?? null, unit_id: input.unitId ?? null,
        status: statusForQuantity(quantity), size: input.size ?? null, owner_user_id: input.ownerUserId ?? null, owner_name: null, notes: '', photo_id: null, product_id: null, expiry_date: kind === 'perishable' ? (input.expiryDate ?? null) : null, bring_to_location_id: null,
      });
    }
  });

  await touchBin(id);

  logRouteActivity(req, {
    locationId: access.locationId,
    action: 'update',
    entityType: 'bin',
    entityId: id,
    entityName: await binName(id),
    changes: { items_added: { old: null, new: newItems.map((i) => i.name) } },
  });

  res.status(201).json({ items: newItems });
}));

// DELETE /api/bins/:id/items/:itemId — permanently delete an item and its history entries
router.delete('/:id/items/:itemId', asyncHandler(async (req, res) => {
  const { id, itemId } = req.params;

  const access = await verifyBinEditAccess(id, req.user!.id);
  const item = await getItem(id, itemId);

  await query('DELETE FROM bin_item_events WHERE item_id = $1', [itemId]);
  await query('DELETE FROM bin_items WHERE id = $1 AND bin_id = $2', [itemId, id]);
  await touchBin(id);

  logRouteActivity(req, {
    locationId: access.locationId,
    action: 'update',
    entityType: 'bin',
    entityId: id,
    entityName: await binName(id),
    changes: { items_removed: { old: [item.name], new: null } },
  });

  res.json({ success: true });
}));

// PUT /api/bins/:id/items/reorder — reorder items
router.put('/:id/items/reorder', asyncHandler(async (req, res) => {
  const { id } = req.params;
  // Accept both camelCase (canonical) and snake_case (legacy) for backward compatibility.
  const itemIds = req.body.itemIds ?? req.body.item_ids;

  if (!Array.isArray(itemIds) || itemIds.length === 0) {
    throw new ValidationError('itemIds array is required');
  }

  const _access = await verifyBinEditAccess(id, req.user!.id);

  // Verify all item IDs belong to this bin
  const existing = await query<{ id: string }>(
    'SELECT id FROM bin_items WHERE bin_id = $1 AND deleted_at IS NULL',
    [id]
  );
  const binItemIds = new Set(existing.rows.map((r) => r.id));
  for (const itemId of itemIds) {
    if (!binItemIds.has(itemId)) {
      throw new ValidationError('One or more item IDs do not belong to this bin');
    }
  }

  for (let i = 0; i < itemIds.length; i++) {
    await query(
      'UPDATE bin_items SET position = $1 WHERE id = $2 AND bin_id = $3',
      [i, itemIds[i], id]
    );
  }

  res.json({ success: true });
}));

// PUT /api/bins/:id/items/:itemId/bring { locationId | null } — plan to bring the item to a location on the next trip
router.put('/:id/items/:itemId/bring', asyncHandler(async (req, res) => {
  const { id, itemId } = req.params;
  const locationId = req.body?.locationId ?? null;
  const access = await verifyBinEditAccess(id, req.user!.id);
  await getItem(id, itemId);
  if (locationId !== null) {
    if (typeof locationId !== 'string' || !(await verifyLocationMembership(locationId, req.user!.id))) {
      throw new ForbiddenError('Not a member of that location');
    }
    if (locationId === access.locationId) throw new ValidationError('The item is already at that location');
  }
  await query('UPDATE bin_items SET bring_to_location_id = $1 WHERE id = $2 AND bin_id = $3', [locationId, itemId, id]);
  res.json({ id: itemId, bring_to_location_id: locationId });
}));

// PUT /api/bins/:id/items/:itemId — edit an item (name, quantity, kind, category, unit, size, owner)
router.put('/:id/items/:itemId', asyncHandler(async (req, res) => {
  const { id, itemId } = req.params;

  if (!req.body?.name || typeof req.body.name !== 'string' || !req.body.name.trim()) {
    throw new ValidationError('name is required');
  }
  const input = parseItemInput(req.body);
  if (!input) throw new ValidationError('name is required');

  const access = await verifyBinEditAccess(id, req.user!.id);
  await assertLocationWritable(access.locationId);
  await assertItemRefsExist([input]);

  const current = await getItem(id, itemId);
  const oldQuantity = current.quantity ?? 1;
  const newQuantity = input.quantity ?? oldQuantity;

  const next = {
    kind: input.kind ?? current.kind,
    category_id: input.categoryId === undefined ? current.category_id : input.categoryId,
    unit_id: input.unitId === undefined ? current.unit_id : input.unitId,
    size: input.size === undefined ? current.size : input.size,
    owner_user_id: input.ownerUserId === undefined ? current.owner_user_id : input.ownerUserId,
    owner_name: input.ownerName === undefined ? (current.owner_name ?? null) : input.ownerName,
    notes: input.notes === undefined ? (current.notes ?? '') : input.notes,
    photo_id: input.photoId === undefined ? (current.photo_id ?? null) : input.photoId,
    // Only perishable items have an expiry date.
    expiry_date: null as string | null,
    // A renamed item is linked to the product of its new name.
    product_id: current.name.trim().toLowerCase() === input.name.trim().toLowerCase() ? (current.product_id ?? null) : null,
  };
  next.expiry_date = next.kind === 'perishable'
    ? (input.expiryDate === undefined ? (current.expiry_date ?? null) : input.expiryDate)
    : null;
  if (next.photo_id && next.photo_id !== current.photo_id) {
    const photo = await query('SELECT 1 FROM photos WHERE id = $1 AND bin_id = $2', [next.photo_id, id]);
    if (photo.rows.length === 0) throw new ValidationError('Photo does not belong to this bin');
  }

  if (input.minStock !== undefined && input.minStock !== null && next.kind === 'durable') {
    throw new ValidationError('Minimum stock is for consumable and perishable items');
  }

  if (next.kind !== 'durable' && current.kind === 'durable') {
    const active = await query('SELECT 1 FROM item_checkouts WHERE item_id = $1 AND returned_at IS NULL', [itemId]);
    if (active.rows.length > 0) throw new ValidationError('Return the item before changing its kind');
  }

  await query(
    `UPDATE bin_items SET name = $1, quantity = $2, status = $3, kind = $4, category_id = $5, unit_id = $6, size = $7, owner_user_id = $8, notes = $9, photo_id = $10, expiry_date = $11, product_id = $12, owner_name = $15, updated_at = ${d.now()} WHERE id = $13 AND bin_id = $14`,
    [input.name, newQuantity, statusForQuantity(newQuantity), next.kind, next.category_id, next.unit_id, next.size, next.owner_user_id, next.notes, next.photo_id, next.expiry_date, next.product_id, itemId, id, next.owner_name],
  );
  await touchBin(id);

  // Minimum stock belongs to the product at this location, not to the item.
  await linkUnlinkedItems(access.locationId);
  if (input.minStock !== undefined) {
    const productId = (await query<{ product_id: string | null }>('SELECT product_id FROM bin_items WHERE id = $1', [itemId])).rows[0]?.product_id;
    if (productId) await setMinimum(productId, access.locationId, input.minStock);
  }
  await syncLocationShopping(access.locationId, req.user!.id);

  const changes: Record<string, { old: unknown; new: unknown }> = {};
  if (current.name !== input.name) {
    changes.items_renamed = { old: current.name, new: input.name };
  }
  if (oldQuantity !== newQuantity) {
    changes.items_quantity = { old: { name: input.name, qty: oldQuantity }, new: { name: input.name, qty: newQuantity } };
  }
  const otherChanged = current.kind !== next.kind || current.category_id !== next.category_id || current.unit_id !== next.unit_id
    || current.size !== next.size || current.owner_user_id !== next.owner_user_id || (current.owner_name ?? null) !== next.owner_name
    || (current.notes ?? '') !== next.notes || (current.photo_id ?? null) !== next.photo_id
    || (current.expiry_date ?? null) !== next.expiry_date;
  if (otherChanged) {
    changes.items_edited = { old: current.name, new: input.name };
  }
  if (Object.keys(changes).length > 0) {
    await recordItemEvent({
      binId: id, itemId, itemName: input.name, action: 'edited',
      quantityDelta: newQuantity - oldQuantity || null, quantityAfter: newQuantity, userId: req.user!.id,
    });
    logRouteActivity(req, {
      locationId: access.locationId,
      action: 'update',
      entityType: 'bin',
      entityId: id,
      entityName: await binName(id),
      changes,
    });
  }

  res.json(itemResponse({ ...current, name: input.name, ...next, quantity: newQuantity, status: statusForQuantity(newQuantity) }));
}));

// PATCH /api/bins/:id/items/:itemId/quantity — set quantity (stepper). 0 keeps the item as "out of stock".
router.patch('/:id/items/:itemId/quantity', asyncHandler(async (req, res) => {
  const { id, itemId } = req.params;
  const { quantity } = req.body;

  if (typeof quantity !== 'number' || !Number.isFinite(quantity)) {
    throw new ValidationError('quantity must be a number');
  }

  const access = await verifyBinEditAccess(id, req.user!.id);
  await assertLocationWritable(access.locationId);

  const item = await getItem(id, itemId);
  const oldQuantity = item.quantity ?? 1;
  const newQuantity = Math.max(0, Math.floor(quantity));
  const delta = newQuantity - oldQuantity;

  await query(
    `UPDATE bin_items SET quantity = $1, status = $2, updated_at = ${d.now()} WHERE id = $3 AND bin_id = $4`,
    [newQuantity, statusForQuantity(newQuantity), itemId, id],
  );
  await touchBin(id);

  if (delta !== 0) {
    const action = item.kind === 'durable' ? 'edited' : delta < 0 ? 'used' : 'restocked';
    await recordItemEvent({ binId: id, itemId, itemName: item.name, action, quantityDelta: delta, quantityAfter: newQuantity, userId: req.user!.id });
    logRouteActivity(req, {
      locationId: access.locationId,
      action: 'update',
      entityType: 'bin',
      entityId: id,
      entityName: await binName(id),
      changes: { items_quantity: { old: { name: item.name, qty: oldQuantity }, new: { name: item.name, qty: newQuantity } } },
    });
  }

  res.json({ id: itemId, quantity: newQuantity, status: statusForQuantity(newQuantity) });
}));

// POST /api/bins/:id/items/:itemId/use { amount } — some was used (consumable, perishable)
router.post('/:id/items/:itemId/use', asyncHandler(async (req, res) => {
  const { id, itemId } = req.params;
  const amount = positiveAmount(req.body?.amount);

  const access = await verifyBinEditAccess(id, req.user!.id);
  await assertLocationWritable(access.locationId);
  const item = await getItem(id, itemId);
  requireStockKind(item, 'Use');

  const oldQuantity = item.quantity ?? 0;
  const newQuantity = Math.max(0, oldQuantity - amount);
  await query(
    `UPDATE bin_items SET quantity = $1, status = $2, updated_at = ${d.now()} WHERE id = $3`,
    [newQuantity, statusForQuantity(newQuantity), itemId],
  );
  await touchBin(id);
  await recordItemEvent({
    binId: id, itemId, itemName: item.name, action: 'used',
    quantityDelta: newQuantity - oldQuantity, quantityAfter: newQuantity, userId: req.user!.id,
  });
  res.json({ id: itemId, quantity: newQuantity, status: statusForQuantity(newQuantity) });
}));

// POST /api/bins/:id/items/:itemId/restock { amount } — bought more (consumable, perishable)
router.post('/:id/items/:itemId/restock', asyncHandler(async (req, res) => {
  const { id, itemId } = req.params;
  const amount = positiveAmount(req.body?.amount);

  const access = await verifyBinEditAccess(id, req.user!.id);
  await assertLocationWritable(access.locationId);
  const item = await getItem(id, itemId);
  requireStockKind(item, 'Restock');

  const oldQuantity = item.quantity ?? 0;
  const newQuantity = oldQuantity + amount;
  // Optional new expiry date for the bought batch (perishables only).
  const expiryDate = item.kind === 'perishable' ? normalizeExpiryDate(req.body?.expiryDate) : undefined;
  await query(
    `UPDATE bin_items SET quantity = $1, status = $2, expiry_date = COALESCE($3, expiry_date), updated_at = ${d.now()} WHERE id = $4`,
    [newQuantity, statusForQuantity(newQuantity), expiryDate ?? null, itemId],
  );
  await touchBin(id);
  await recordItemEvent({
    binId: id, itemId, itemName: item.name, action: 'restocked',
    quantityDelta: amount, quantityAfter: newQuantity, userId: req.user!.id,
  });
  res.json({ id: itemId, quantity: newQuantity, status: statusForQuantity(newQuantity) });
}));

// POST /api/bins/:id/items/:itemId/used-up — gone, buy again: quantity 0 and onto the shopping list
router.post('/:id/items/:itemId/used-up', asyncHandler(async (req, res) => {
  const { id, itemId } = req.params;
  const userId = req.user!.id;

  const access = await verifyBinEditAccess(id, userId);
  await assertLocationWritable(access.locationId);
  const item = await getItem(id, itemId);
  const oldQuantity = item.quantity ?? 0;

  let shoppingListEntryId: string | null = null;
  await withTransaction(async (tx) => {
    await tx(
      `UPDATE bin_items SET quantity = 0, status = 'out_of_stock', updated_at = ${d.now()} WHERE id = $1`,
      [itemId],
    );
    const existing = await tx<{ id: string }>(
      'SELECT id FROM shopping_list_items WHERE location_id = $1 AND origin_bin_id = $2 AND LOWER(name) = LOWER($3)',
      [access.locationId, id, item.name],
    );
    // A product with a minimum is handled by its automatic entry (below), no second entry.
    const productId = item.product_id
      ?? (item.kind !== 'durable' ? await ensureProduct(item.name, { categoryId: item.category_id, unitId: item.unit_id }, tx) : null);
    if (productId && !item.product_id) await tx('UPDATE bin_items SET product_id = $1 WHERE id = $2', [productId, itemId]);
    const hasMinimum = productId ? (await getMinimum(productId, access.locationId, tx)) !== null : false;
    if (hasMinimum) {
      shoppingListEntryId = await syncProductShopping(access.locationId, productId as string, userId, tx);
    } else if (existing.rows.length === 0) {
      shoppingListEntryId = generateUuid();
      await tx(
        `INSERT INTO shopping_list_items (id, location_id, name, origin_bin_id, product_id, amount_needed, target_bin_id, source, created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, 1, $4, 'used_up', $6, $7)`,
        [shoppingListEntryId, access.locationId, item.name, id, productId, userId, new Date().toISOString()],
      );
    }
    await recordItemEvent({
      binId: id, itemId, itemName: item.name, action: 'used_up',
      quantityDelta: -oldQuantity, quantityAfter: 0, userId,
    }, tx);
  });
  await touchBin(id);
  res.json({ id: itemId, quantity: 0, status: 'out_of_stock', shoppingListEntryId });
}));

// POST /api/bins/:id/items/:itemId/remove — gone, not needed again (kept in history, hidden from the bin)
router.post('/:id/items/:itemId/remove', asyncHandler(async (req, res) => {
  const { id, itemId } = req.params;

  const access = await verifyBinEditAccess(id, req.user!.id);
  await assertLocationWritable(access.locationId);
  const item = await getItem(id, itemId);

  const active = await query('SELECT 1 FROM item_checkouts WHERE item_id = $1 AND returned_at IS NULL', [itemId]);
  if (active.rows.length > 0) throw new ValidationError('Return the item before removing it');

  await query(`UPDATE bin_items SET deleted_at = ${d.now()}, updated_at = ${d.now()} WHERE id = $1`, [itemId]);
  await touchBin(id);
  await recordItemEvent({
    binId: id, itemId, itemName: item.name, action: 'removed',
    quantityDelta: -(item.quantity ?? 0), quantityAfter: 0, userId: req.user!.id,
  });
  logRouteActivity(req, {
    locationId: access.locationId,
    action: 'update',
    entityType: 'bin',
    entityId: id,
    entityName: await binName(id),
    changes: { items_removed: { old: [item.name], new: null } },
  });
  res.json({ success: true });
}));

// POST /api/bins/:id/items/:itemId/restore — undo a Remove
router.post('/:id/items/:itemId/restore', asyncHandler(async (req, res) => {
  const { id, itemId } = req.params;

  const access = await verifyBinEditAccess(id, req.user!.id);
  await assertLocationWritable(access.locationId);
  const r = await query<ItemRow>(
    `SELECT ${ITEM_COLUMNS} FROM bin_items WHERE id = $1 AND bin_id = $2 AND deleted_at IS NOT NULL`,
    [itemId, id],
  );
  if (r.rows.length === 0) throw new NotFoundError('Item not found');
  const maxResult = await query<{ max_pos: number | null }>(
    'SELECT MAX(position) as max_pos FROM bin_items WHERE bin_id = $1 AND deleted_at IS NULL',
    [id],
  );
  await query(
    `UPDATE bin_items SET deleted_at = NULL, position = $1, updated_at = ${d.now()} WHERE id = $2`,
    [(maxResult.rows[0]?.max_pos ?? -1) + 1, itemId],
  );
  await touchBin(id);
  await recordItemEvent({
    binId: id, itemId, itemName: r.rows[0].name, action: 'added',
    quantityDelta: r.rows[0].quantity ?? 0, quantityAfter: r.rows[0].quantity ?? 0, detail: 'restored', userId: req.user!.id,
  });
  res.json(itemResponse(r.rows[0]));
}));

// POST /api/bins/:id/items/:itemId/move { toBinId } — put the item in another bin (also at another location)
router.post('/:id/items/:itemId/move', asyncHandler(async (req, res) => {
  const { id, itemId } = req.params;
  const toBinId = req.body?.toBinId ?? req.body?.to_bin_id;
  if (typeof toBinId !== 'string' || !toBinId) throw new ValidationError('toBinId is required');
  if (toBinId === id) throw new ValidationError('The item is already in this bin');

  const userId = req.user!.id;
  const access = await verifyBinEditAccess(id, userId);
  await assertLocationWritable(access.locationId);
  const target = await verifyBinEditAccess(toBinId, userId);
  await assertLocationWritable(target.locationId);

  const targetState = await query<{ status: string; deleted_at: string | null }>('SELECT status, deleted_at FROM bins WHERE id = $1', [toBinId]);
  if (targetState.rows[0]?.deleted_at) throw new NotFoundError('Target bin not found');
  if (targetState.rows[0]?.status === 'inactive') {
    throw new ValidationError('Cannot move items into an inactive bin. Mark it active first.');
  }

  const item = await getItem(id, itemId);
  const active = await query('SELECT 1 FROM item_checkouts WHERE item_id = $1 AND returned_at IS NULL', [itemId]);
  if (active.rows.length > 0) throw new ValidationError('Return the item before moving it');

  const maxResult = await query<{ max_pos: number | null }>(
    'SELECT MAX(position) as max_pos FROM bin_items WHERE bin_id = $1 AND deleted_at IS NULL',
    [toBinId],
  );
  await withTransaction(async (tx) => {
    await tx(
      `UPDATE bin_items SET bin_id = $1, photo_id = NULL, position = $2,
         bring_to_location_id = CASE WHEN bring_to_location_id = $4 THEN NULL ELSE bring_to_location_id END,
         updated_at = ${d.now()} WHERE id = $3`,
      [toBinId, (maxResult.rows[0]?.max_pos ?? -1) + 1, itemId, target.locationId],
    );
    await recordItemEvent({
      binId: id, itemId, itemName: item.name, action: 'moved', quantityAfter: item.quantity,
      detail: `to ${target.name}`, userId,
    }, tx);
    await recordItemEvent({
      binId: toBinId, itemId, itemName: item.name, action: 'moved', quantityAfter: item.quantity,
      detail: `from ${access.name}`, userId,
    }, tx);
  });
  await touchBin(id);
  await touchBin(toBinId);
  if (access.locationId !== target.locationId) {
    await syncLocationShopping(access.locationId, userId);
    await syncLocationShopping(target.locationId, userId);
  } else {
    await syncLocationShopping(access.locationId, userId);
  }

  logRouteActivity(req, {
    locationId: access.locationId,
    action: 'update',
    entityType: 'bin',
    entityId: id,
    entityName: access.name,
    changes: { items_removed: { old: [item.name], new: null } },
  });
  logRouteActivity(req, {
    locationId: target.locationId,
    action: 'update',
    entityType: 'bin',
    entityId: toBinId,
    entityName: target.name,
    changes: { items_added: { old: null, new: [item.name] } },
  });

  res.json({ id: itemId, binId: toBinId });
}));

// GET /api/bins/:id/events — item history of a bin, newest first
router.get('/:id/events', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const access = await verifyBinAccess(id, req.user!.id);
  if (!access) throw new NotFoundError('Bin not found');

  const limit = Math.min(200, Math.max(1, Number.parseInt(String(req.query.limit ?? '50'), 10) || 50));
  const offset = Math.max(0, Number.parseInt(String(req.query.offset ?? '0'), 10) || 0);

  const total = await query<{ n: number }>('SELECT COUNT(*) AS n FROM bin_item_events WHERE bin_id = $1', [id]);
  const rows = await query(
    `SELECT e.id, e.bin_id, e.item_id, e.item_name, e.action, e.quantity_delta, e.quantity_after, e.detail, e.created_at,
            e.user_id, COALESCE(u.display_name, '') AS user_name
     FROM bin_item_events e LEFT JOIN users u ON u.id = e.user_id
     WHERE e.bin_id = $1 ORDER BY e.created_at DESC, e.id DESC LIMIT $2 OFFSET $3`,
    [id, limit, offset],
  );
  res.json({ results: rows.rows, count: Number(total.rows[0]?.n ?? 0) });
}));

export default router;
