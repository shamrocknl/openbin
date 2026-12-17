import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { buildJob, getDymoTarget, pngToBitmap, sendToTarget } from '../lib/dymoPrinter.js';
import type { Bitmap1 } from '../lib/dymoProtocol.js';
import { HttpError, ValidationError } from '../lib/httpErrors.js';
import { authenticate } from '../middleware/auth.js';
import { requireLocationMemberOrAbove } from '../middleware/locationAccess.js';

const router = Router();

const MAX_LABELS = 100;
const MAX_COPIES = 20;

/** Tells the client whether to offer the Dymo option at all. */
router.get('/status', authenticate, (_req, res) => {
  const target = getDymoTarget();
  res.json({ enabled: target !== null, kind: target?.kind ?? null });
});

router.post('/', authenticate, requireLocationMemberOrAbove(), asyncHandler(async (req, res) => {
  const target = getDymoTarget();
  if (!target) throw new HttpError(404, 'NOT_CONFIGURED', 'Direct Dymo printing is not configured (set DYMO_PRINTER)');

  const { locationId, labels } = req.body ?? {};
  if (typeof locationId !== 'string') throw new ValidationError('locationId is required');

  if (!Array.isArray(labels) || labels.length === 0) throw new ValidationError('labels must be a non-empty array');
  if (labels.length > MAX_LABELS) throw new ValidationError(`labels exceeds maximum of ${MAX_LABELS}`);

  const images: Array<{ bitmap: Bitmap1; copies: number }> = [];
  let total = 0;
  for (const [i, l] of labels.entries()) {
    if (!l || typeof l.png !== 'string') throw new ValidationError(`labels[${i}].png must be a base64 string`);
    const copies = l.copies === undefined ? 1 : l.copies;
    if (!Number.isInteger(copies) || copies < 1 || copies > MAX_COPIES) {
      throw new ValidationError(`labels[${i}].copies must be 1-${MAX_COPIES}`);
    }
    total += copies;
    let bitmap: Bitmap1;
    try {
      bitmap = await pngToBitmap(Buffer.from(l.png, 'base64'));
    } catch {
      throw new ValidationError(`labels[${i}].png is not a valid image`);
    }
    images.push({ bitmap, copies });
  }
  if (total > 200) throw new ValidationError('Too many labels in one job (max 200)');

  let job: Buffer;
  try {
    job = buildJob(images);
  } catch (err) {
    throw new ValidationError(err instanceof Error ? err.message : 'Could not build print job');
  }
  try {
    await sendToTarget(target, job);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown error';
    throw new HttpError(502, 'PRINTER_UNAVAILABLE', `Could not reach the Dymo printer: ${msg}`);
  }
  res.json({ printed: total });
}));

export { router as dymoPrintRoutes };
