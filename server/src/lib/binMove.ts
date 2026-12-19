import { d, query, withTransaction } from '../db.js';
import { getMemberRole, requireMemberOrAbove, verifyAreaInLocation, verifyBinAccess } from './binAccess.js';
import { fetchBinById } from './binQueries.js';
import { remapCustomFieldsForMove } from './customFieldHelpers.js';
import { ForbiddenError, NotFoundError, ValidationError } from './httpErrors.js';
import { recordItemEvent } from './itemEvents.js';
import { syncLocationShopping } from './products.js';

export type MoveMode = 'temporary' | 'permanent' | 'home';

export interface MoveRequest {
  locationId?: string;
  areaId?: string | null;
  mode?: MoveMode;
  backBy?: string | null;
}

export interface MoveResult {
  bin: NonNullable<Awaited<ReturnType<typeof fetchBinById>>>;
  fromLocationId: string;
  toLocationId: string;
  fromName: string;
  toName: string;
  detail: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function locationName(id: string): Promise<string> {
  const r = await query<{ name: string }>('SELECT name FROM locations WHERE id = $1', [id]);
  return r.rows[0]?.name ?? '';
}

/**
 * Move one bin. bins.location_id / area_id stay the bin's current position; while a bin is
 * away, home_location_id / home_area_id remember where it belongs.
 *  - temporary: remember home (once), move to the target, optional back_by_date
 *  - permanent: the target becomes the new home (home columns cleared)
 *  - home: return to home_location_id / home_area_id
 */
export async function moveBin(binId: string, userId: string, req: MoveRequest): Promise<MoveResult> {
  const mode: MoveMode = req.mode ?? 'permanent';
  if (!['temporary', 'permanent', 'home'].includes(mode)) throw new ValidationError('mode must be temporary, permanent or home');

  const access = await verifyBinAccess(binId, userId);
  if (!access) throw new NotFoundError('Bin not found');
  await requireMemberOrAbove(access.locationId, userId, 'move bins');

  const current = (await query<{ location_id: string; area_id: string | null; home_location_id: string | null; home_area_id: string | null }>(
    'SELECT location_id, area_id, home_location_id, home_area_id FROM bins WHERE id = $1', [binId],
  )).rows[0];

  let targetLocationId = req.locationId;
  let targetAreaId: string | null = req.areaId || null;
  let homeLocationId: string | null = null;
  let homeAreaId: string | null = null;
  let backBy: string | null = null;

  if (mode === 'home') {
    if (!current.home_location_id) throw new ValidationError('Bin is already at home');
    targetLocationId = current.home_location_id;
    targetAreaId = current.home_area_id;
    if (targetAreaId) {
      const ok = await query('SELECT 1 FROM areas WHERE id = $1 AND location_id = $2', [targetAreaId, targetLocationId]);
      if (ok.rows.length === 0) targetAreaId = null;
    }
  } else {
    if (!targetLocationId) throw new ValidationError('locationId is required');
    if (mode === 'temporary') {
      if (req.backBy) {
        if (!DATE.test(req.backBy)) throw new ValidationError('backBy must be a date (YYYY-MM-DD)');
        backBy = req.backBy;
      }
      // Already away: keep the original home. Moving back to it ends the trip.
      homeLocationId = current.home_location_id ?? current.location_id;
      homeAreaId = current.home_location_id ? current.home_area_id : current.area_id;
      // Back where it belongs (same location and area): the trip is over.
      if (targetLocationId === homeLocationId && (targetAreaId ?? null) === (homeAreaId ?? null)) {
        homeLocationId = null;
        homeAreaId = null;
        backBy = null;
      }
    }
  }

  const sameLocation = targetLocationId === current.location_id;
  if (sameLocation && (targetAreaId ?? null) === (current.area_id ?? null)) {
    throw new ValidationError('Bin is already in this location');
  }
  if (!targetLocationId) throw new ValidationError('locationId is required');

  const targetRole = await getMemberRole(targetLocationId, userId);
  if (!targetRole) throw new ForbiddenError('Not a member of target location');
  if (targetRole === 'viewer') throw new ForbiddenError('Viewers cannot move bins into a location');
  if (targetAreaId) await verifyAreaInLocation(targetAreaId, targetLocationId);

  const fromName = await locationName(current.location_id);
  const toName = await locationName(targetLocationId);
  const skipFieldCreation = targetRole !== 'admin';

  await withTransaction(async (tx) => {
    await tx(
      `UPDATE bins SET location_id = $1, area_id = $2, home_location_id = $3, home_area_id = $4, back_by_date = $5, updated_at = ${d.now()} WHERE id = $6`,
      [targetLocationId, targetAreaId, homeLocationId, homeAreaId, backBy, binId],
    );
    if (!sameLocation) await remapCustomFieldsForMove(binId, current.location_id, targetLocationId as string, skipFieldCreation, tx);
  });

  const bin = (await fetchBinById(binId))!;
  const how = mode === 'home' ? 'returned home' : mode === 'temporary' ? `temporarily${backBy ? `, back by ${backBy}` : ''}` : 'permanently';
  const detail = sameLocation ? `Area changed in ${toName}` : `${fromName} → ${toName} (${how})`;
  await recordItemEvent({ binId, itemId: null, itemName: bin.name, action: 'bin_moved', detail, userId });

  // Stock counts at the bin's current location, so both shopping lists may change.
  if (!sameLocation) {
    await syncLocationShopping(current.location_id, userId);
    await syncLocationShopping(targetLocationId, userId);
  }

  return { bin, fromLocationId: current.location_id, toLocationId: targetLocationId, fromName, toName, detail };
}
