import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import {
  buildJob,
  formatDymoTarget,
  getDymoSetting,
  getDymoTarget,
  parseDymoTarget,
  pngToBitmap,
  saveDymoSetting,
  sendToTarget,
  testTarget,
} from '../lib/dymoPrinter.js';
import type { Bitmap1 } from '../lib/dymoProtocol.js';
import { ForbiddenError, HttpError, ValidationError } from '../lib/httpErrors.js';
import { authenticate } from '../middleware/auth.js';
import { requireLocationMemberOrAbove } from '../middleware/locationAccess.js';
import { requireAdmin } from '../middleware/requireAdmin.js';

const router = Router();

const MAX_LABELS = 100;
const MAX_COPIES = 20;

/** Tells the client whether to offer printing, and which printer is set. */
router.get('/status', authenticate, asyncHandler(async (_req, res) => {
  const setting = await getDymoSetting();
  const target = parseDymoTarget(setting.value);
  res.json({
    enabled: target !== null,
    kind: target?.kind ?? null,
    printer: setting.value,
    locked: setting.locked,
  });
}));

// PUT /api/print/dymo/config — admin picks the printer in the UI ('' clears it)
router.put('/config', authenticate, requireAdmin, asyncHandler(async (req, res) => {
  if ((await getDymoSetting()).locked) {
    throw new ForbiddenError('The printer is locked by the DYMO_PRINTER environment variable');
  }
  const raw = typeof req.body?.printer === 'string' ? req.body.printer.trim() : '';
  if (raw === '') {
    await saveDymoSetting('');
    res.json({ printer: '' });
    return;
  }
  const target = parseDymoTarget(raw);
  if (!target) throw new ValidationError('Use device:/dev/usb/lp0 or tcp:host[:port]');
  const printer = formatDymoTarget(target);
  await saveDymoSetting(printer);
  res.json({ printer });
}));

// POST /api/print/dymo/test — checks the printer is reachable; prints nothing
router.post('/test', authenticate, requireAdmin, asyncHandler(async (req, res) => {
  const raw = typeof req.body?.printer === 'string' ? req.body.printer.trim() : '';
  const target = raw ? parseDymoTarget(raw) : await getDymoTarget();
  if (!target) throw new ValidationError('Use device:/dev/usb/lp0 or tcp:host[:port]');
  try {
    await testTarget(target);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown error';
    throw new HttpError(502, 'PRINTER_UNAVAILABLE', `Could not reach the printer: ${msg}`);
  }
  res.json({ ok: true });
}));

router.post('/', authenticate, requireLocationMemberOrAbove(), asyncHandler(async (req, res) => {
  const target = await getDymoTarget();
  if (!target) throw new HttpError(404, 'NOT_CONFIGURED', 'Direct Dymo printing is not set up. An admin can pick the printer on the Print page');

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
