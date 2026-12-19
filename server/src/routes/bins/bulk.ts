import { Router } from 'express';
import { d, query, withTransaction } from '../../db.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { getMemberRole, requireAdmin, requireMemberOrAbove, verifyAreaInLocation, verifyBinAccess, verifyLocationMembership } from '../../lib/binAccess.js';
import { type MoveResult, moveBin } from '../../lib/binMove.js';
import { BIN_SELECT_COLS, fetchBinById } from '../../lib/binQueries.js';
import { insertBinWithItems } from '../../lib/binUpdateHelpers.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../lib/httpErrors.js';
import { assertLocationWritable } from '../../lib/planGate.js';
import { logRouteActivity } from '../../lib/routeHelpers.js';
import { validateBinName } from '../../lib/validation.js';

const router = Router();

export const BULK_CREATE_MAX = 25;

// POST /api/bins/bulk-create — create N empty, unnamed bins (e.g. a stack of
// moving boxes) in one call. Each bin gets a normal random 6-character short
// code. Bins start 'inactive' unless status: 'active' is passed.
// Body: { locationId, count, areaId?, status? }
router.post('/bulk-create', asyncHandler(async (req, res) => {
  const { locationId, areaId, status } = req.body ?? {};
  const count = Number(req.body?.count);

  if (!locationId || typeof locationId !== 'string') {
    throw new ValidationError('locationId is required');
  }
  if (!Number.isInteger(count) || count < 1 || count > BULK_CREATE_MAX) {
    throw new ValidationError(`count must be a whole number between 1 and ${BULK_CREATE_MAX}`);
  }
  if (status !== undefined && status !== 'active' && status !== 'inactive') {
    throw new ValidationError('status must be "active" or "inactive"');
  }

  await requireMemberOrAbove(locationId, req.user!.id, 'create bins');
  await assertLocationWritable(locationId);
  if (areaId) await verifyAreaInLocation(areaId, locationId);

  const bins: Record<string, unknown>[] = [];
  for (let i = 0; i < count; i++) {
    const bin = await insertBinWithItems({
      locationId,
      name: '',
      areaId: areaId || null,
      notes: '',
      tags: [],
      icon: '',
      color: '',
      cardStyle: '',
      createdBy: req.user!.id,
      visibility: 'location',
      status: status ?? 'inactive',
      items: [],
    }, req.user!.id);
    bins.push(bin);
  }

  logRouteActivity(req, {
    entityType: 'bin',
    locationId,
    action: 'create',
    entityName: `${count} empty bins`,
    changes: { bulk_create: { old: null, new: bins.map((b) => b.short_code) } },
  });

  res.status(201).json({ results: bins, count: bins.length });
}));

// POST /api/bins/:id/move — move a bin. Body: { locationId, areaId?, mode?, backBy? }
// mode: 'permanent' (default, new home), 'temporary' (remembers home, optional backBy date),
// 'home' (return to the remembered home; locationId not needed).
router.post('/:id/move', asyncHandler(async (req, res) => {
  const result = await moveBin(req.params.id, req.user!.id, req.body ?? {});
  logMoveActivity(req, req.params.id, result);
  res.json(result.bin);
}));

// POST /api/bins/bulk-move — move up to 25 bins in one go. Body: { ids, locationId?, areaId?, mode?, backBy? }
router.post('/bulk-move', asyncHandler(async (req, res) => {
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.some((i) => typeof i !== 'string')) {
    throw new ValidationError('ids must be a non-empty array');
  }
  if (ids.length > BULK_CREATE_MAX) throw new ValidationError(`You can move at most ${BULK_CREATE_MAX} bins at once`);
  const moved: unknown[] = [];
  const failed: Array<{ id: string; message: string }> = [];
  for (const id of ids) {
    try {
      const result = await moveBin(id, req.user!.id, req.body);
      logMoveActivity(req, id, result);
      moved.push(result.bin);
    } catch (err) {
      failed.push({ id, message: (err as Error).message });
    }
  }
  res.json({ results: moved, count: moved.length, failed });
}));

// GET /api/bins/away?location_id= — bins that belong here but are elsewhere, and visitors from other locations
router.get('/away', asyncHandler(async (req, res) => {
  const locationId = String(req.query.location_id ?? '');
  if (!locationId) throw new ValidationError('location_id is required');
  if (!await verifyLocationMembership(locationId, req.user!.id)) throw new ForbiddenError('Not a member of this location');
  const rows = await query(
    `SELECT ${BIN_SELECT_COLS()}, (SELECT cl.name FROM locations cl WHERE cl.id = b.location_id) AS location_name FROM bins b LEFT JOIN areas a ON a.id = b.area_id
     WHERE b.deleted_at IS NULL AND b.home_location_id IS NOT NULL
       AND (b.home_location_id = $1 OR b.location_id = $1)
       AND (b.location_id IN (SELECT location_id FROM location_members WHERE user_id = $2))
     ORDER BY b.back_by_date IS NULL, b.back_by_date, b.name`,
    [locationId, req.user!.id],
  );
  const results = rows.rows.map((b: any) => ({ ...b, direction: b.home_location_id === locationId ? 'away' : 'visiting' }));
  res.json({ results, count: results.length });
}));

function logMoveActivity(req: any, id: string, r: MoveResult) {
  const changes = { location: { old: r.fromName, new: r.toName } };
  logRouteActivity(req, { entityType: 'bin', locationId: r.fromLocationId, action: 'move_out', entityId: id, entityName: r.bin.name, changes });
  logRouteActivity(req, { entityType: 'bin', locationId: r.toLocationId, action: 'move_in', entityId: id, entityName: r.bin.name, changes });
}

// POST /api/bins/:id/duplicate — duplicate a bin
router.post('/:id/duplicate', asyncHandler(async (req, res) => {
  const { id } = req.params;

  const access = await verifyBinAccess(id, req.user!.id);
  if (!access) {
    throw new NotFoundError('Bin not found');
  }

  await requireMemberOrAbove(access.locationId, req.user!.id, 'duplicate bins');

  // assertBinCreationAllowed check is performed inside the transaction (via assertLimitUserId)

  // Fetch the source bin
  const src = await fetchBinById(id, { excludeDeleted: true });
  if (!src) {
    throw new NotFoundError('Bin not found');
  }

  const newName = req.body.name ? String(req.body.name).trim() : (src.name ? `Copy of ${src.name}` : '');
  if (req.body.name) validateBinName(req.body.name);

  // Copy items from source
  const itemsResult = await query<{ name: string; position: number; quantity: number | null; kind: string; category_id: string | null; unit_id: string | null; size: string | null; owner_user_id: string | null }>(
    'SELECT name, position, quantity, kind, category_id, unit_id, size, owner_user_id FROM bin_items WHERE bin_id = $1 AND deleted_at IS NULL ORDER BY position',
    [id]
  );

  // custom_fields is already deserialized by db.ts JSON_COLUMNS
  const srcCustomFields =
    src.custom_fields && typeof src.custom_fields === 'object' && Object.keys(src.custom_fields).length > 0
      ? (src.custom_fields as Record<string, string>)
      : undefined;

  const newBin = await insertBinWithItems({
    locationId: src.location_id,
    name: newName,
    areaId: src.area_id || null,
    notes: src.notes || '',
    tags: src.tags || [],
    icon: src.icon || '',
    color: src.color || '',
    cardStyle: src.card_style || '',
    createdBy: req.user!.id,
    visibility: src.visibility || 'location',
    typeId: src.type_id || null,
    items: itemsResult.rows,
    customFields: srcCustomFields,
  }, req.user!.id);

  logRouteActivity(req, { entityType: 'bin', locationId: access.locationId, action: 'duplicate', entityId: newBin.id, entityName: newBin.name });

  res.status(201).json(newBin);
}));

// PUT /api/bins/:id/add-tags — add tags to a bin (merge, don't replace)
router.put('/:id/add-tags', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { tags } = req.body;

  if (!tags || !Array.isArray(tags)) {
    throw new ValidationError('tags array is required');
  }

  // Validate each tag
  const cleanedTags: string[] = [];
  for (const tag of tags) {
    if (typeof tag !== 'string') throw new ValidationError('Each tag must be a string');
    const trimmed = tag.trim();
    if (trimmed.length === 0) continue;
    if (trimmed.length > 100) throw new ValidationError('Tag too long (max 100 characters)');
    cleanedTags.push(trimmed);
  }

  const access = await verifyBinAccess(id, req.user!.id);
  if (!access) {
    throw new NotFoundError('Bin not found');
  }

  await requireMemberOrAbove(access.locationId, req.user!.id, 'add tags to bins');

  // Fetch existing tags, merge in JS, then update
  const existing = await query<{ tags: string[] }>(
    'SELECT tags FROM bins WHERE id = $1 AND deleted_at IS NULL',
    [id]
  );

  if (existing.rows.length === 0) {
    throw new NotFoundError('Bin not found');
  }

  const currentTags: string[] = existing.rows[0].tags || [];
  const mergedTags = [...new Set([...currentTags, ...cleanedTags])];

  if (mergedTags.length > 50) {
    throw new ValidationError('Too many tags (max 50 total)');
  }

  const result = await query(
    `UPDATE bins SET tags = $1, updated_at = ${d.now()}
     WHERE id = $2 AND deleted_at IS NULL
     RETURNING id, tags`,
    [mergedTags, id]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Bin not found');
  }

  res.json(result.rows[0]);
}));

export default router;
