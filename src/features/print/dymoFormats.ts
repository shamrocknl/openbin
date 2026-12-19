import type { LabelFormat } from './labelFormats';

/** LabelWriter 400/450 print head: 672 dots at 300 dpi, about 56 mm of printable width. */
export const DYMO_DPI = 300;
export const DYMO_MAX_HEAD_MM = 56;
export const DYMO_FORMAT_PREFIX = 'dymo-';

const MM_PER_INCH = 25.4;

/**
 * Safe margin kept free on every side of a Dymo label. The printer's media guides
 * and die-cut edges eat 2-3 mm, and anything drawn there is clipped. The QR, code
 * text and header are all sized to fit inside this margin.
 */
export function dymoSafeMarginMm(shortMm: number): number {
  if (shortMm >= 30) return 4;
  if (shortMm >= 24) return 2.5;
  return 1.5;
}

function inches(mm: number): number {
  return Math.round((mm / MM_PER_INCH) * 1000) / 1000;
}

/**
 * One Dymo roll as a single-label format. `longMm` runs along the feed
 * direction; the format starts out landscape (long side horizontal), and the
 * Labels-style orientation toggle stands it up.
 */
function dymoFormat(key: string, name: string, longMm: number, shortMm: number): LabelFormat {
  const w = inches(longMm);
  const h = inches(shortMm);
  const shortPt = h * 72;
  const nameFont = Math.round(Math.min(14, Math.max(7, shortPt * 0.17)));
  const codeFont = Math.round(Math.min(18, Math.max(8, shortPt * 0.2)));
  // Only a floor: the layout grows the QR to fill whatever space the label has.
  const qr = Math.round(Math.max(0.25, h * 0.45) * 1000) / 1000;
  const marginPt = Math.round(((dymoSafeMarginMm(shortMm) / MM_PER_INCH) * 72) * 10) / 10;
  return {
    key: `${DYMO_FORMAT_PREFIX}${key}`,
    name,
    columns: 1,
    cellWidth: `${w}in`,
    cellHeight: `${h}in`,
    qrSize: `${qr}in`,
    padding: `${marginPt}pt`,
    nameFontSize: `${nameFont}pt`,
    codeFontSize: `${codeFont}pt`,
    pageMarginTop: '0in',
    pageMarginBottom: '0in',
    pageMarginLeft: '0in',
    pageMarginRight: '0in',
    orientation: 'landscape',
    pageWidth: w,
    pageHeight: h,
  };
}

export const DYMO_FORMATS: LabelFormat[] = [
  dymoFormat('30252', 'Address (30252, 99010)', 89, 28),
  dymoFormat('30321', 'Large address (30321, 99012)', 89, 36),
  dymoFormat('30336', 'Small multi-purpose (30336)', 54, 25),
  dymoFormat('30334', 'Medium multi-purpose (30334)', 57, 32),
  dymoFormat('99015', 'Multi-purpose (99015)', 70, 54),
  dymoFormat('30332', 'Square 25 mm (30332)', 25, 25),
  dymoFormat('30330', 'Return address (30330)', 51, 19),
];

export const DEFAULT_DYMO_FORMAT = `${DYMO_FORMAT_PREFIX}30336`;
