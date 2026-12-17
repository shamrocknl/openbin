import { mmToPx } from './thermalPresets';

/** LabelWriter 400/450 print head: 672 dots at 300 dpi (about 56 mm). */
export const DYMO_DPI = 300;
export const DYMO_MAX_HEAD_MM = 56;

export interface DymoLabelSize {
  key: string;
  name: string;
  /** Long side, runs along the feed direction (mm). Drawn as the image width. */
  lengthMm: number;
  /** Short side, runs across the print head (mm). Drawn as the image height. */
  widthMm: number;
}

/** Common LabelWriter rolls. Images are drawn landscape; the server rotates them for the head. */
export const DYMO_LABEL_SIZES: DymoLabelSize[] = [
  { key: '30252', name: 'Address (30252)', lengthMm: 89, widthMm: 28 },
  { key: '30336', name: 'Small multi-purpose (30336)', lengthMm: 54, widthMm: 25 },
  { key: '30334', name: 'Medium multi-purpose (30334)', lengthMm: 57, widthMm: 32 },
  { key: '30332', name: 'Square 25 mm (30332)', lengthMm: 25, widthMm: 25 },
  { key: '30330', name: 'Return address (30330)', lengthMm: 51, widthMm: 19 },
  { key: '99015', name: 'Multi-purpose (99015)', lengthMm: 70, widthMm: 54 },
  { key: '30321', name: 'Large address (30321)', lengthMm: 89, widthMm: 36 },
];

export type DymoOrientation = 'landscape' | 'portrait';

/**
 * Image size as the label is read. Landscape runs the long side left to right;
 * portrait stands the label up, so the short side is horizontal and the QR sits above the text.
 */
export function dymoCanvasSize(
  lengthMm: number,
  widthMm: number,
  orientation: DymoOrientation = 'landscape',
): { width: number; height: number } {
  const w = Math.min(Math.max(widthMm, 8), DYMO_MAX_HEAD_MM);
  const long = Math.max(8, mmToPx(lengthMm, DYMO_DPI));
  const short = Math.max(8, mmToPx(w, DYMO_DPI));
  return orientation === 'portrait' ? { width: short, height: long } : { width: long, height: short };
}
