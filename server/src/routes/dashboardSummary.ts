import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { verifyLocationMembership } from '../lib/binAccess.js';
import { type ActivityFilter, buildDashboardSummary, normalizeExpiryDays } from '../lib/dashboardSummary.js';
import { ForbiddenError, ValidationError } from '../lib/httpErrors.js';
import { authenticate } from '../middleware/auth.js';

export const dashboardSummaryRouter = Router();
dashboardSummaryRouter.use(authenticate);

// GET /api/dashboard/summary?location_id=&expiry_days=&activity=moves|stock|all
// One request for every dashboard block. Without location_id it covers every location the user belongs to.
dashboardSummaryRouter.get('/summary', asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const raw = typeof req.query.location_id === 'string' ? req.query.location_id : '';
  const scope = raw && raw !== 'all' ? raw : null;
  if (scope && !(await verifyLocationMembership(scope, userId))) throw new ForbiddenError('Not a member of this location');

  const activity = typeof req.query.activity === 'string' ? req.query.activity : 'moves';
  if (!['moves', 'stock', 'all'].includes(activity)) throw new ValidationError('activity must be moves, stock or all');

  res.json(await buildDashboardSummary({
    userId, scope, activity: activity as ActivityFilter,
    expiryDays: req.query.expiry_days === undefined ? undefined : normalizeExpiryDays(req.query.expiry_days),
  }));
}));
