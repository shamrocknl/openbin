import { Router } from 'express';
import { generateUuid, query, withTransaction } from '../db.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { requireMemberOrAbove, verifyBinAccess } from '../lib/binAccess.js';
import { type SpareElsewhere, spareElsewhere } from '../lib/crossLocation.js';
import { NotFoundError, ValidationError } from '../lib/httpErrors.js';
import { recordItemEvent } from '../lib/itemEvents.js';
import { defaultKindForBin, normalizeExpiryDate } from '../lib/itemFields.js';
import { ensureProduct, linkUnlinkedItems, syncLocationShopping } from '../lib/products.js';
import { logRouteActivity } from '../lib/routeHelpers.js';
import { authenticate } from '../middleware/auth.js';
import { requireLocationMember } from '../middleware/locationAccess.js';

const MAX_NAME_LEN = 200;
const MAX_BULK = 50;

// ── Bin-nested router (mounted at /api/bins) ─────────────────────────
export const binShoppingListRouter = Router();
binShoppingListRouter.use(authenticate);

// POST /api/bins/:id/shopping-list — bulk-add from a bin (undo-toast path)
binShoppingListRouter.post('/:id/shopping-list', asyncHandler(async (req, res) => {
  const { id: binId } = req.params;
  const userId = req.user!.id;
  const rawNames: unknown = req.body?.names;

  if (!Array.isArray(rawNames)) {
    throw new ValidationError('names must be an array');
  }
  if (rawNames.length === 0) {
    throw new ValidationError('names must not be empty');
  }
  if (rawNames.length > MAX_BULK) {
    throw new ValidationError(`names must contain at most ${MAX_BULK} items`);
  }
  const names: string[] = [];
  for (const n of rawNames) {
    if (typeof n !== 'string') throw new ValidationError('each name must be a string');
    const trimmed = n.trim();
    if (!trimmed) throw new ValidationError('names cannot be empty strings');
    if (trimmed.length > MAX_NAME_LEN) throw new ValidationError(`name too long (max ${MAX_NAME_LEN})`);
    names.push(trimmed);
  }

  const access = await verifyBinAccess(binId, userId);
  if (!access) throw new NotFoundError('Bin not found');

  await requireMemberOrAbove(access.locationId, userId, 'add to shopping list');

  const inserted = await withTransaction(async (txQuery) => {
    const rows: Array<{ id: string; name: string }> = [];
    for (const name of names) {
      const id = generateUuid();
      await txQuery(
        `INSERT INTO shopping_list_items (id, location_id, name, origin_bin_id, created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, access.locationId, name, binId, userId, new Date().toISOString()],
      );
      rows.push({ id, name });
    }
    return rows;
  });

  // Fetch with JOIN so the client gets the full entry shape in one shot.
  const placeholders = inserted.map((_, i) => `$${i + 1}`).join(', ');
  const entries = await query<{
    id: string;
    location_id: string;
    name: string;
    origin_bin_id: string | null;
    origin_bin_name: string | null;
    origin_bin_icon: string | null;
    origin_bin_color: string | null;
    origin_bin_deleted_at: string | null;
    created_by: string;
    created_by_name: string;
    created_at: string;
  }>(
    `SELECT s.id, s.location_id, s.name, s.origin_bin_id,
            b.name AS origin_bin_name, b.icon AS origin_bin_icon, b.color AS origin_bin_color,
            b.deleted_at AS origin_bin_deleted_at,
            s.created_by, u.display_name AS created_by_name, s.created_at
     FROM shopping_list_items s
     LEFT JOIN bins b ON b.id = s.origin_bin_id
     JOIN users u ON u.id = s.created_by
     WHERE s.id IN (${placeholders})
     ORDER BY s.created_at ASC, s.id ASC`,
    inserted.map((e) => e.id),
  );

  logRouteActivity(req, {
    locationId: access.locationId,
    action: 'create',
    entityType: 'shopping_list',
    entityId: binId,
    entityName: access.name,
    changes: { added: { old: null, new: names } },
  });

  const mapped = entries.rows.map((r) => ({
    id: r.id,
    location_id: r.location_id,
    name: r.name,
    origin_bin_id: r.origin_bin_id,
    origin_bin_name: r.origin_bin_name,
    origin_bin_icon: r.origin_bin_icon,
    origin_bin_color: r.origin_bin_color,
    origin_bin_trashed: r.origin_bin_deleted_at !== null,
    created_by: r.created_by,
    created_by_name: r.created_by_name,
    created_at: r.created_at,
  }));

  res.status(201).json({ entries: mapped, count: mapped.length });
}));

export default binShoppingListRouter;

// ── Location-nested router (mounted at /api/locations) ────────────────
export const locationShoppingListRouter = Router();
locationShoppingListRouter.use(authenticate);

interface ShoppingRow {
  id: string;
  location_id: string;
  location_name: string;
  name: string;
  origin_bin_id: string | null;
  origin_bin_name: string | null;
  origin_bin_icon: string | null;
  origin_bin_color: string | null;
  origin_bin_deleted_at: string | null;
  product_id: string | null;
  amount_needed: number;
  source: string;
  target_bin_id: string | null;
  target_bin_name: string | null;
  category_id: string | null;
  category_name: string | null;
  unit_name: string | null;
  unit_abbreviation: string | null;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
}

/** Entries of the given locations that this user may see, newest first. */
async function listEntries(locationIds: string[], userId: string) {
  if (locationIds.length === 0) return [];
  const marks = locationIds.map((_, i) => `$${i + 2}`).join(', ');
  const result = await query<ShoppingRow>(
    `SELECT s.id, s.location_id, l.name AS location_name, s.name, s.origin_bin_id,
            b.name AS origin_bin_name, b.icon AS origin_bin_icon, b.color AS origin_bin_color,
            b.deleted_at AS origin_bin_deleted_at,
            s.product_id, s.amount_needed, s.source, s.target_bin_id, tb.name AS target_bin_name,
            p.category_id, c.name AS category_name, un.name AS unit_name, un.abbreviation AS unit_abbreviation,
            s.created_by, u.display_name AS created_by_name, s.created_at
     FROM shopping_list_items s
     JOIN locations l ON l.id = s.location_id
     LEFT JOIN bins b ON b.id = s.origin_bin_id
     LEFT JOIN bins tb ON tb.id = s.target_bin_id
     LEFT JOIN products p ON p.id = s.product_id
     LEFT JOIN categories c ON c.id = p.category_id
     LEFT JOIN units un ON un.id = p.default_unit_id
     LEFT JOIN users u ON u.id = s.created_by
     WHERE s.location_id IN (${marks})
       AND (
         s.origin_bin_id IS NULL
         OR b.visibility = 'location'
         OR (b.visibility = 'private' AND b.created_by = $1)
       )
     ORDER BY s.created_at DESC`,
    [userId, ...locationIds],
  );
  return result.rows.map((r) => ({
    id: r.id,
    location_id: r.location_id,
    location_name: r.location_name,
    name: r.name,
    origin_bin_id: r.origin_bin_id,
    origin_bin_name: r.origin_bin_name,
    origin_bin_icon: r.origin_bin_icon,
    origin_bin_color: r.origin_bin_color,
    origin_bin_trashed: r.origin_bin_deleted_at !== null,
    product_id: r.product_id,
    amount_needed: Number(r.amount_needed ?? 1),
    source: r.source,
    target_bin_id: r.target_bin_id,
    target_bin_name: r.target_bin_name,
    category_id: r.category_id,
    category_name: r.category_name,
    unit_name: r.unit_name,
    unit_abbreviation: r.unit_abbreviation,
    created_by: r.created_by,
    created_by_name: r.created_by_name ?? '',
    created_at: r.created_at,
    spare_elsewhere: [] as SpareElsewhere[],
  }));
}

/** Add a hint to entries for products that sit above their minimum at another location. */
async function withSpare<T extends { product_id: string | null; location_id: string; spare_elsewhere: SpareElsewhere[] }>(rows: T[], userId: string): Promise<T[]> {
  for (const row of rows) {
    if (row.product_id) row.spare_elsewhere = await spareElsewhere(row.product_id, row.location_id, userId);
  }
  return rows;
}

// GET /api/locations/:locationId/shopping-list
locationShoppingListRouter.get(
  '/:locationId/shopping-list',
  requireLocationMember('locationId'),
  asyncHandler(async (req, res) => {
    const { locationId } = req.params;
    const userId = req.user!.id;
    // Entries for products below their minimum are brought up to date whenever the list is read.
    await syncLocationShopping(locationId, userId);
    const rows = await withSpare(await listEntries([locationId], userId), userId);
    res.json({ results: rows, count: rows.length });
  }),
);

// ── Flat router for entry-level ops (mounted at /api/shopping-list) ──
export const shoppingListRouter = Router();
shoppingListRouter.use(authenticate);

// GET /api/shopping-list?location_id= — entries across all of the user's locations (or one)
shoppingListRouter.get('/', asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const filter = typeof req.query.location_id === 'string' && req.query.location_id ? req.query.location_id : null;
  const mine = await query<{ location_id: string }>('SELECT location_id FROM location_members WHERE user_id = $1', [userId]);
  let ids = mine.rows.map((r) => r.location_id);
  if (filter) ids = ids.filter((l) => l === filter);
  for (const locationId of ids) await syncLocationShopping(locationId, userId);
  const rows = await withSpare(await listEntries(ids, userId), userId);
  res.json({ results: rows, count: rows.length });
}));

// POST /api/shopping-list/:id/purchase { amount?, binId?, expiryDate? } — bought: quantity goes up in the bin
shoppingListRouter.post('/:id/purchase', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;

  const entry = await query<{
    id: string;
    location_id: string;
    name: string;
    origin_bin_id: string | null;
    product_id: string | null;
    amount_needed: number;
    target_bin_id: string | null;
  }>(
    'SELECT id, location_id, name, origin_bin_id, product_id, amount_needed, target_bin_id FROM shopping_list_items WHERE id = $1',
    [id],
  );
  if (entry.rows.length === 0) throw new NotFoundError('Shopping list entry not found');
  const row = entry.rows[0];

  await requireMemberOrAbove(row.location_id, userId, 'mark shopping list item as bought');

  const rawAmount = req.body?.amount ?? row.amount_needed ?? 1;
  if (typeof rawAmount !== 'number' || !Number.isFinite(rawAmount) || rawAmount < 1) {
    throw new ValidationError('amount must be a whole number of 1 or more');
  }
  const amount = Math.floor(rawAmount);
  const expiryDate = normalizeExpiryDate(req.body?.expiryDate);
  const explicitBin = typeof req.body?.binId === 'string' && req.body.binId !== '';
  const binId: string | null = explicitBin ? req.body.binId : (row.target_bin_id ?? row.origin_bin_id);

  let restored: { binId: string; itemId: string; name: string } | null = null;
  let restoredBinName: string | null = null;
  if (binId) {
    const bin = await query<{ id: string; name: string; location_id: string; deleted_at: string | null; visibility: string; created_by: string | null; status: string | null }>(
      'SELECT id, name, location_id, deleted_at, visibility, created_by, status FROM bins WHERE id = $1',
      [binId],
    );
    const b = bin.rows[0];
    const binVisible = b
      && b.deleted_at === null
      && (b.visibility === 'location' || b.created_by === userId);
    if (explicitBin && (!binVisible || b.location_id !== row.location_id)) {
      throw new ValidationError('Choose a bin of this location');
    }
    if (explicitBin && (b.status ?? 'active') !== 'active') {
      throw new ValidationError('Inactive bins cannot hold items');
    }
    if (binVisible && b.location_id === row.location_id) {
      restoredBinName = b.name;
      const nowIso = new Date().toISOString();
      let itemId = '';
      await withTransaction(async (tx) => {
        // Restock the matching item in this bin (a used-up one first); otherwise add it.
        const match = await tx<{ id: string; name: string; quantity: number | null; kind: string }>(
          `SELECT id, name, quantity, kind FROM bin_items
           WHERE bin_id = $1 AND deleted_at IS NULL
             AND ((product_id IS NOT NULL AND product_id = $2) OR LOWER(name) = LOWER($3))
           ORDER BY CASE WHEN quantity = 0 THEN 0 ELSE 1 END, position LIMIT 1`,
          [b.id, row.product_id, row.name],
        );
        const found = match.rows[0];
        if (found) {
          itemId = found.id;
          const after = (found.quantity ?? 0) + amount;
          await tx(
            `UPDATE bin_items SET quantity = $1, status = 'in_stock', expiry_date = COALESCE($2, expiry_date), updated_at = $3 WHERE id = $4`,
            [after, found.kind === 'perishable' ? (expiryDate ?? null) : null, nowIso, found.id],
          );
          await recordItemEvent({
            binId: b.id, itemId, itemName: found.name, action: 'restocked',
            quantityDelta: amount, quantityAfter: after, detail: 'bought', userId,
          }, tx);
        } else {
          // Copy kind, category and unit from the same product elsewhere, else the bin type default.
          const template = await tx<{ kind: string; category_id: string | null; unit_id: string | null }>(
            `SELECT bi.kind, bi.category_id, bi.unit_id FROM bin_items bi JOIN bins bb ON bb.id = bi.bin_id
             WHERE bb.location_id = $1 AND bi.deleted_at IS NULL AND bi.product_id IS NOT NULL AND bi.product_id = $2
             ORDER BY bi.updated_at DESC LIMIT 1`,
            [row.location_id, row.product_id],
          );
          const kind = template.rows[0]?.kind ?? await defaultKindForBin(b.id, tx);
          const posResult = await tx<{ max_pos: number | null }>('SELECT MAX(position) AS max_pos FROM bin_items WHERE bin_id = $1', [b.id]);
          itemId = generateUuid();
          await tx(
            `INSERT INTO bin_items (id, bin_id, name, quantity, status, kind, category_id, unit_id, product_id, expiry_date, position, created_at, updated_at)
             VALUES ($1, $2, $3, $4, 'in_stock', $5, $6, $7, $8, $9, $10, $11, $12)`,
            [itemId, b.id, row.name, amount, kind, template.rows[0]?.category_id ?? null, template.rows[0]?.unit_id ?? null, row.product_id, kind === 'perishable' ? (expiryDate ?? null) : null, (posResult.rows[0]?.max_pos ?? -1) + 1, nowIso, nowIso],
          );
          await recordItemEvent({
            binId: b.id, itemId, itemName: row.name, action: 'added',
            quantityDelta: amount, quantityAfter: amount, detail: 'bought', userId,
          }, tx);
        }
        await tx('UPDATE bins SET updated_at = $1 WHERE id = $2', [nowIso, b.id]);
        await tx('DELETE FROM shopping_list_items WHERE id = $1', [id]);
      });
      restored = { binId: b.id, itemId, name: row.name };
    } else {
      // Origin bin is gone or invisible: just delete the entry.
      await query('DELETE FROM shopping_list_items WHERE id = $1', [id]);
    }
  } else {
    // No bin: just delete the entry.
    await query('DELETE FROM shopping_list_items WHERE id = $1', [id]);
  }

  // A partial purchase leaves the rest on the automatic list.
  await syncLocationShopping(row.location_id, userId);

  logRouteActivity(req, {
    locationId: row.location_id,
    action: 'delete',
    entityType: 'shopping_list',
    entityId: id,
    entityName: row.name,
    changes: {
      purchased: {
        old: row.name,
        new: restoredBinName ? `${amount} → ${restoredBinName}` : null,
      },
    },
  });

  if (restored) {
    logRouteActivity(req, {
      locationId: row.location_id,
      action: 'update',
      entityType: 'bin',
      entityId: restored.binId,
      entityName: row.name,
      changes: { items_added: { old: null, new: [row.name] } },
    });
  }

  res.json({ deleted: true, restored });
}));

// DELETE /api/shopping-list/:id — remove without purchase
shoppingListRouter.delete('/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;

  const entry = await query<{ id: string; location_id: string; name: string }>(
    'SELECT id, location_id, name FROM shopping_list_items WHERE id = $1',
    [id],
  );
  if (entry.rows.length === 0) throw new NotFoundError('Shopping list entry not found');

  const row = entry.rows[0];
  await requireMemberOrAbove(row.location_id, userId, 'remove shopping list item');

  await query('DELETE FROM shopping_list_items WHERE id = $1', [id]);

  logRouteActivity(req, {
    locationId: row.location_id,
    action: 'delete',
    entityType: 'shopping_list',
    entityId: id,
    entityName: row.name,
    changes: { removed: { old: row.name, new: null } },
  });

  res.json({ ok: true });
}));

// POST /api/locations/:locationId/shopping-list — manual add
locationShoppingListRouter.post(
  '/:locationId/shopping-list',
  requireLocationMember('locationId'),
  asyncHandler(async (req, res) => {
    const { locationId } = req.params;
    const userId = req.user!.id;
    const rawName: unknown = req.body?.name;
    const rawOriginBinId: unknown = req.body?.originBinId;
    const rawProductId: unknown = req.body?.productId;

    if (typeof rawName !== 'string') throw new ValidationError('name is required');
    const name = rawName.trim();
    if (!name) throw new ValidationError('name cannot be empty');
    if (name.length > MAX_NAME_LEN) throw new ValidationError(`name too long (max ${MAX_NAME_LEN})`);

    let originBinId: string | null = null;
    if (rawOriginBinId != null && rawOriginBinId !== '') {
      if (typeof rawOriginBinId !== 'string') throw new ValidationError('originBinId must be a string');
      const access = await verifyBinAccess(rawOriginBinId, userId);
      if (!access || access.locationId !== locationId) {
        throw new NotFoundError('Bin not found');
      }
      originBinId = rawOriginBinId;
    }

    await requireMemberOrAbove(locationId, userId, 'add to shopping list');

    // Linked to an existing item: the product it belongs to, and the bin it goes back to.
    let productId: string | null = null;
    if (rawProductId != null && rawProductId !== '') {
      if (typeof rawProductId !== 'string') throw new ValidationError('productId must be a string');
      const product = await query<{ id: string }>('SELECT id FROM products WHERE id = $1', [rawProductId]);
      if (product.rows.length === 0) throw new NotFoundError('Product not found');
      productId = rawProductId;
    } else if (originBinId) {
      // Chosen from a bin: link by name, the same way items are linked to products.
      await linkUnlinkedItems(locationId);
      productId = await ensureProduct(name);
    }

    const id = generateUuid();
    await query(
      `INSERT INTO shopping_list_items (id, location_id, name, origin_bin_id, product_id, target_bin_id, created_by, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, locationId, name, originBinId, productId, originBinId, userId, new Date().toISOString()],
    );

    const result = await query<{
      id: string;
      location_id: string;
      name: string;
      origin_bin_id: string | null;
      origin_bin_name: string | null;
      origin_bin_icon: string | null;
      origin_bin_color: string | null;
      origin_bin_deleted_at: string | null;
      created_by: string;
      created_by_name: string;
      created_at: string;
    }>(
      `SELECT s.id, s.location_id, s.name, s.origin_bin_id,
              b.name AS origin_bin_name, b.icon AS origin_bin_icon, b.color AS origin_bin_color,
              b.deleted_at AS origin_bin_deleted_at,
              s.created_by, u.display_name AS created_by_name, s.created_at
       FROM shopping_list_items s
       LEFT JOIN bins b ON b.id = s.origin_bin_id
       JOIN users u ON u.id = s.created_by
       WHERE s.id = $1`,
      [id],
    );

    const row = result.rows[0];
    const entry = {
      id: row.id,
      location_id: row.location_id,
      name: row.name,
      origin_bin_id: row.origin_bin_id,
      origin_bin_name: row.origin_bin_name,
      origin_bin_icon: row.origin_bin_icon,
      origin_bin_color: row.origin_bin_color,
      origin_bin_trashed: row.origin_bin_deleted_at !== null,
      created_by: row.created_by,
      created_by_name: row.created_by_name,
      created_at: row.created_at,
    };

    logRouteActivity(req, {
      locationId,
      action: 'create',
      entityType: 'shopping_list',
      entityId: id,
      entityName: name,
      changes: { added: { old: null, new: name } },
    });

    res.status(201).json({ entry });
  }),
);
