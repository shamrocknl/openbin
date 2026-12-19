import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { spareElsewhere } from '../lib/crossLocation.js';
import { getMinimum, productHasItems, productStock, syncLocationShopping } from '../lib/products.js';
import { authenticate } from '../middleware/auth.js';
import { requireLocationMember } from '../middleware/locationAccess.js';

export const tripRouter = Router();
tripRouter.use(authenticate);

// GET /api/locations/:locationId/trip — what to take when going to this location
tripRouter.get(
  '/:locationId/trip',
  requireLocationMember('locationId'),
  asyncHandler(async (req, res) => {
    const { locationId } = req.params;
    const userId = req.user!.id;
    await syncLocationShopping(locationId, userId);

    // 1. Below the minimum here, with spare stock somewhere else
    const mins = await query<{ product_id: string; name: string }>(
      'SELECT lm.product_id, p.name FROM location_minimums lm JOIN products p ON p.id = lm.product_id WHERE lm.location_id = $1 ORDER BY p.name',
      [locationId],
    );
    const restock = [];
    for (const m of mins.rows) {
      if (!(await productHasItems(m.product_id))) continue;
      const min = (await getMinimum(m.product_id, locationId)) ?? 0;
      const stock = await productStock(m.product_id, locationId);
      if (stock >= min) continue;
      const spare = await spareElsewhere(m.product_id, locationId, userId);
      if (spare.length === 0) continue;
      restock.push({ product_id: m.product_id, name: m.name, needed: min - stock, stock, min_stock: min, spare });
    }

    // 2. Planned: "bring next trip"
    const bring = await query(
      `SELECT bi.id AS item_id, bi.name, bi.quantity, b.id AS bin_id, b.name AS bin_name, b.short_code AS bin_code, b.location_id, l.name AS location_name
       FROM bin_items bi JOIN bins b ON b.id = bi.bin_id JOIN locations l ON l.id = b.location_id
       WHERE bi.bring_to_location_id = $1 AND bi.deleted_at IS NULL AND b.deleted_at IS NULL
         AND (b.visibility = 'location' OR b.created_by = $2)
       ORDER BY bi.name`,
      [locationId, userId],
    );

    // 3. Clothes and other items with an owner that are kept elsewhere
    const owned = await query(
      `SELECT bi.id AS item_id, bi.name, bi.quantity, bi.size, bi.owner_user_id, COALESCE(u.display_name, bi.owner_name) AS owner_name,
              b.id AS bin_id, b.name AS bin_name, b.short_code AS bin_code, b.tags, b.location_id, l.name AS location_name
       FROM bin_items bi JOIN bins b ON b.id = bi.bin_id JOIN locations l ON l.id = b.location_id
       LEFT JOIN users u ON u.id = bi.owner_user_id
       JOIN location_members lm ON lm.location_id = b.location_id AND lm.user_id = $2
       WHERE (bi.owner_user_id IS NOT NULL OR bi.owner_name IS NOT NULL) AND b.location_id <> $1 AND bi.deleted_at IS NULL AND b.deleted_at IS NULL
         AND (b.visibility = 'location' OR b.created_by = $2)
       ORDER BY COALESCE(u.display_name, bi.owner_name), bi.name LIMIT 300`,
      [locationId, userId],
    );

    res.json({ location_id: locationId, restock, bring: bring.rows, owned: owned.rows });
  }),
);
