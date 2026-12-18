import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../lib/httpErrors.js';
import { getMinimum, productStock } from '../lib/products.js';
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

export { router as productsRoutes };
