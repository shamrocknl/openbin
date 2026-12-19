import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { requireMemberOrAbove } from '../lib/binAccess.js';
import { productOverview } from '../lib/crossLocation.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../lib/httpErrors.js';
import { getMinimum, productStock, setMinimum, syncProductShopping } from '../lib/products.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

// GET /api/products/:id/stock?location_id= — total stock and minimum of a product at a location
router.get('/:id/stock', asyncHandler(async (req, res) => {
  const locationId = typeof req.query.location_id === 'string' ? req.query.location_id : '';
  if (!locationId) throw new ValidationError('location_id is required');

  const member = await query('SELECT 1 FROM location_members WHERE location_id = $1 AND user_id = $2', [locationId, req.user!.id]);
  if (member.rows.length === 0) throw new ForbiddenError('Not a member of this location');

  const product = await query<{ id: string; name: string }>('SELECT id, name FROM products WHERE id = $1', [req.params.id]);
  if (product.rows.length === 0) throw new NotFoundError('Product not found');

  res.json({
    product_id: product.rows[0].id,
    name: product.rows[0].name,
    location_id: locationId,
    total: await productStock(product.rows[0].id, locationId),
    min_stock: await getMinimum(product.rows[0].id, locationId),
  });
}));

// GET /api/products/:id/overview — the product at every location the user belongs to
router.get('/:id/overview', asyncHandler(async (req, res) => {
  const product = await query<{ id: string; name: string }>('SELECT id, name FROM products WHERE id = $1', [req.params.id]);
  if (product.rows.length === 0) throw new NotFoundError('Product not found');
  const locations = await productOverview(product.rows[0].id, req.user!.id);
  res.json({ product_id: product.rows[0].id, name: product.rows[0].name, locations });
}));

// PUT /api/products/:id/minimum { locationId, minStock | null } — minimum stock at one location
router.put('/:id/minimum', asyncHandler(async (req, res) => {
  const { locationId, minStock } = req.body ?? {};
  if (typeof locationId !== 'string' || !locationId) throw new ValidationError('locationId is required');
  if (minStock !== null && (!Number.isInteger(minStock) || minStock < 0)) throw new ValidationError('minStock must be a whole number of 0 or more, or null');
  await requireMemberOrAbove(locationId, req.user!.id, 'change the minimum stock');
  const product = await query('SELECT 1 FROM products WHERE id = $1', [req.params.id]);
  if (product.rows.length === 0) throw new NotFoundError('Product not found');
  await setMinimum(req.params.id, locationId, minStock);
  await syncProductShopping(locationId, req.params.id, req.user!.id);
  res.json({ product_id: req.params.id, location_id: locationId, min_stock: minStock });
}));

export { router as productsRoutes };
