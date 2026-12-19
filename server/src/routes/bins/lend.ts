import { Router } from 'express';
import { d, query } from '../../db.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { requireMemberOrAbove, verifyAreaInLocation, verifyBinAccess, verifyLocationMembership } from '../../lib/binAccess.js';
import { BIN_SELECT_COLS, fetchBinById } from '../../lib/binQueries.js';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../lib/httpErrors.js';
import { recordItemEvent } from '../../lib/itemEvents.js';
import { logRouteActivity } from '../../lib/routeHelpers.js';
import { isReminderDue, parseSeasonReminder } from '../../lib/seasonReminder.js';

const router = Router();
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const today = () => new Date().toISOString().slice(0, 10);

async function writableBin(binId: string, userId: string, action: string) {
  const access = await verifyBinAccess(binId, userId);
  if (!access) throw new NotFoundError('Bin not found');
  await requireMemberOrAbove(access.locationId, userId, action);
  return access;
}

// POST /api/bins/:id/lend { to, backBy? } — lend the bin to a person
router.post('/:id/lend', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  const to = typeof req.body?.to === 'string' ? req.body.to.trim() : '';
  if (!to || to.length > 80) throw new ValidationError('to must be a name of 1 to 80 characters');
  const backBy = req.body?.backBy ? String(req.body.backBy) : null;
  if (backBy && !DATE.test(backBy)) throw new ValidationError('backBy must be a date (YYYY-MM-DD)');

  const access = await writableBin(id, userId, 'lend bins');
  const current = await query<{ checked_out_to: string | null }>('SELECT checked_out_to FROM bins WHERE id = $1', [id]);
  if (current.rows[0]?.checked_out_to) throw new ConflictError('Bin is already lent out');

  await query(
    `UPDATE bins SET checked_out_to = $1, checked_out_at = ${d.now()}, checked_out_by = $2, checked_out_back_by = $3, updated_at = ${d.now()} WHERE id = $4`,
    [to, userId, backBy, id],
  );
  const bin = (await fetchBinById(id))!;
  await recordItemEvent({ binId: id, itemId: null, itemName: bin.name, action: 'bin_lent', detail: `to ${to}${backBy ? `, back by ${backBy}` : ''}`, userId });
  logRouteActivity(req, { locationId: access.locationId, action: 'update', entityType: 'bin', entityId: id, entityName: bin.name, changes: { lent_to: { old: null, new: to } } });
  res.json(bin);
}));

// POST /api/bins/:id/return-lent — the bin is back
router.post('/:id/return-lent', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  const access = await writableBin(id, userId, 'return bins');
  const current = await query<{ checked_out_to: string | null }>('SELECT checked_out_to FROM bins WHERE id = $1', [id]);
  const was = current.rows[0]?.checked_out_to;
  if (!was) throw new ValidationError('Bin is not lent out');

  await query(
    `UPDATE bins SET checked_out_to = NULL, checked_out_at = NULL, checked_out_by = NULL, checked_out_back_by = NULL, updated_at = ${d.now()} WHERE id = $1`,
    [id],
  );
  const bin = (await fetchBinById(id))!;
  await recordItemEvent({ binId: id, itemId: null, itemName: bin.name, action: 'bin_returned', detail: `from ${was}`, userId });
  logRouteActivity(req, { locationId: access.locationId, action: 'update', entityType: 'bin', entityId: id, entityName: bin.name, changes: { lent_to: { old: was, new: null } } });
  res.json(bin);
}));

async function requireMember(req: any): Promise<string> {
  const locationId = String(req.query.location_id ?? '');
  if (!locationId) throw new ValidationError('location_id is required');
  if (!await verifyLocationMembership(locationId, req.user!.id)) throw new ForbiddenError('Not a member of this location');
  return locationId;
}

// GET /api/bins/lent?location_id= — bins that are lent out, overdue ones flagged
router.get('/lent', asyncHandler(async (req, res) => {
  const locationId = await requireMember(req);
  const rows = await query<Record<string, any>>(
    `SELECT ${BIN_SELECT_COLS()} FROM bins b LEFT JOIN areas a ON a.id = b.area_id
     WHERE b.deleted_at IS NULL AND b.location_id = $1 AND b.checked_out_to IS NOT NULL
       AND (b.visibility = 'location' OR b.created_by = $2)
     ORDER BY b.checked_out_back_by IS NULL, b.checked_out_back_by, b.name`,
    [locationId, req.user!.id],
  );
  const now = today();
  const results = rows.rows.map((b) => ({ ...b, overdue: !!b.checked_out_back_by && b.checked_out_back_by < now }));
  res.json({ results, count: results.length });
}));

// PUT /api/bins/:id/season-reminder { message, month, day?, targetLocationId, targetAreaId? } or { clear: true }
router.put('/:id/season-reminder', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  await writableBin(id, userId, 'change reminders');

  let value: string | null = null;
  if (!req.body?.clear) {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const month = req.body?.month;
    const day = req.body?.day ?? 1;
    const { targetLocationId, targetAreaId } = req.body ?? {};
    if (!message || message.length > 200) throw new ValidationError('message must be 1 to 200 characters');
    if (!Number.isInteger(month) || month < 1 || month > 12) throw new ValidationError('month must be 1 to 12');
    if (!Number.isInteger(day) || day < 1 || day > 28) throw new ValidationError('day must be 1 to 28');
    if (typeof targetLocationId !== 'string' || !(await verifyLocationMembership(targetLocationId, userId))) {
      throw new ForbiddenError('Not a member of the target location');
    }
    if (targetAreaId) await verifyAreaInLocation(targetAreaId, targetLocationId);
    value = JSON.stringify({ message, month, day, targetLocationId, targetAreaId: targetAreaId || null });
  }
  await query(`UPDATE bins SET season_reminder = $1, updated_at = ${d.now()} WHERE id = $2`, [value, id]);
  res.json(await fetchBinById(id));
}));

// GET /api/bins/reminders?location_id= — reminders that are due for bins at this location
router.get('/reminders', asyncHandler(async (req, res) => {
  const locationId = await requireMember(req);
  const rows = await query<Record<string, any>>(
    `SELECT ${BIN_SELECT_COLS()} FROM bins b LEFT JOIN areas a ON a.id = b.area_id
     WHERE b.deleted_at IS NULL AND b.location_id = $1 AND b.season_reminder IS NOT NULL
       AND (b.visibility = 'location' OR b.created_by = $2)
     ORDER BY b.name`,
    [locationId, req.user!.id],
  );
  const now = today();
  const results = [];
  for (const b of rows.rows) {
    const r = parseSeasonReminder(b.season_reminder);
    if (!r || !isReminderDue(r, now)) continue;
    // Already where the reminder wants it: nothing left to do
    if (r.targetLocationId === b.location_id && (r.targetAreaId ?? null) === (b.area_id ?? null)) continue;
    const target = await query<{ name: string; area_name: string | null }>(
      'SELECT l.name, (SELECT a.name FROM areas a WHERE a.id = $2) AS area_name FROM locations l WHERE l.id = $1',
      [r.targetLocationId, r.targetAreaId],
    );
    results.push({ ...b, reminder: r, target_location_name: target.rows[0]?.name ?? '', target_area_name: target.rows[0]?.area_name ?? '' });
  }
  res.json({ results, count: results.length });
}));

export default router;
