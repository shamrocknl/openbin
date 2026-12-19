import { Router } from 'express';
import { d, query } from '../db.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { ValidationError } from '../lib/httpErrors.js';
import { authenticate } from '../middleware/auth.js';

export const globalSearchRouter = Router();
globalSearchRouter.use(authenticate);

const LIMIT = 50;

const PLACE_COLUMNS = `b.id AS bin_id, b.name AS bin_name, b.short_code, b.status AS bin_status, b.location_id, l.name AS location_name,
       COALESCE(a.name, '') AS area_name, b.home_location_id, hl.name AS home_location_name,
       COALESCE(ha.name, '') AS home_area_name, b.checked_out_to`;

const PLACE_JOINS = `JOIN locations l ON l.id = b.location_id
     JOIN location_members lm ON lm.location_id = b.location_id AND lm.user_id = $2
     LEFT JOIN areas a ON a.id = b.area_id
     LEFT JOIN locations hl ON hl.id = b.home_location_id
     LEFT JOIN areas ha ON ha.id = b.home_area_id`;

/** Where something is, as one line: "in Living room (home: Garage)". */
export function placeText(r: { area_name: string; location_name: string; home_location_id: string | null; home_area_name: string; home_location_name: string | null }): string {
  const here = r.area_name || r.location_name;
  if (!r.home_location_id) return `in ${here}`;
  return `in ${here} (home: ${r.home_area_name || r.home_location_name})`;
}

// GET /api/search?q= — items and bins at every location the user belongs to
globalSearchRouter.get('/', asyncHandler(async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) throw new ValidationError('q is required');
  const userId = req.user!.id;

  const bins = await query<Record<string, any>>(
    `SELECT ${PLACE_COLUMNS}
     FROM bins b ${PLACE_JOINS}
     WHERE b.deleted_at IS NULL AND (b.visibility = 'location' OR b.created_by = $2)
       AND (${d.fuzzyMatch('b.name', '$1')} OR ${d.fuzzyMatch("COALESCE(a.name, '')", '$1')})
     ORDER BY b.name LIMIT ${LIMIT}`,
    [q, userId],
  );

  const items = await query<Record<string, any>>(
    `SELECT bi.id AS item_id, bi.name, bi.quantity, bi.expiry_date, bi.bring_to_location_id, bl.name AS bring_to_location_name, ${PLACE_COLUMNS}
     FROM bin_items bi JOIN bins b ON b.id = bi.bin_id ${PLACE_JOINS}
     LEFT JOIN locations bl ON bl.id = bi.bring_to_location_id
     WHERE b.deleted_at IS NULL AND bi.deleted_at IS NULL AND (b.visibility = 'location' OR b.created_by = $2)
       AND ${d.fuzzyMatch('bi.name', '$1')}
     ORDER BY bi.name LIMIT ${LIMIT}`,
    [q, userId],
  );

  const withPlace = <T extends Record<string, any>>(r: T) => ({ ...r, place: placeText(r as any) });
  res.json({
    bins: bins.rows.map(withPlace),
    items: items.rows.map((r) => ({
      ...withPlace(r),
      // Marked "bring next trip" and not there yet: still on its way
      in_transit: !!r.bring_to_location_id && r.bring_to_location_id !== r.location_id,
    })),
  });
}));
