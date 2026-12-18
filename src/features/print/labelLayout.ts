import type { LabelFormat } from './labelFormats';
import { computeCodeFontSize, isVerticalLayout } from './labelFormats';
import { MONO_CODE_WIDTH_EMS } from './pdfConstants';
import { parsePaddingPt, toPoints } from './pdfUnits';
import type { LabelDirection } from './usePrintSettings';

/** Max scale factor for name font relative to its static size */
const MAX_NAME_SCALE = 2.5;

/**
 * Rendering mode determined by label options and bin state.
 * - plain-qr: QR code visible
 * - icon-only: No QR, standalone icon displayed
 * - text-only: No QR or icon, only text elements
 */
export type LabelMode = 'plain-qr' | 'icon-only' | 'text-only';

export interface LabelLayoutInput {
  /** Cell dimensions from the label format */
  format: LabelFormat;
  /** Whether the bin has a QR data URL available */
  hasQrData: boolean;
  /** Whether the bin has a resolvable color (i.e. resolveColor returned a preset) */
  hasColor: boolean;
  /** Whether the bin has a short code (bin ID) */
  hasCode: boolean;
  /** Whether the bin has an icon */
  hasIcon: boolean;
  /** Label direction override */
  labelDirection?: LabelDirection;
  /** Label visibility options */
  showQrCode: boolean;
  showBinName: boolean;
  showIcon: boolean;
  showBinCode: boolean;
  showColorSwatch: boolean;
  /** Font size multiplier (labelOptions.fontScale); the code under the QR follows it */
  codeScale?: number;
  /** Optional free-text header printed at the top of the label */
  headerText?: string;
}

/**
 * Shared derived layout values consumed by both the HTML preview (LabelCell)
 * and the PDF renderer (generateLabelPDF). Single source of truth for:
 * - Rendering mode selection
 * - Whether the cell should render with a full-bleed color background
 * - Code font sizing
 * - Element visibility flags
 */
export interface LabelLayoutResult {
  /** Which rendering mode to use */
  mode: LabelMode;
  /** Whether the layout is portrait (vertical stacking) */
  isPortrait: boolean;
  /** Whether the short code should appear under the QR image */
  codeUnderQr: boolean;
  /** Whether the cell background should render in the bin's color (full bleed) */
  useColoredCell: boolean;
  /** Font size for the code rendered under the QR, in points */
  qrCodeFontSizePt: number;
  /** Content area padding parsed from the format, in points */
  contentPadPt: { top: number; right: number; bottom: number; left: number };
  /** QR size in points */
  qrSizePt: number;
  /** Code font size in points (for standalone code, not under-QR) */
  codeFontSizePt: number;
  /** Name font size in points */
  nameFontSizePt: number;
  /** Header text (trimmed), '' when none */
  headerText: string;
  /** Header font size in points (0 when no header) */
  headerFontSizePt: number;
  /** Vertical space taken by the header in points (0 when no header) */
  headerHeightPt: number;
  /** Width of the QR block (QR plus the wider code beneath it), in points */
  qrBlockWidthPt: number;
}

/**
 * Compute derived layout values shared between HTML and PDF renderers.
 * Both renderers call this to get consistent mode, sizing, and visibility.
 */
export function computeLabelLayout(input: LabelLayoutInput): LabelLayoutResult {
  const { format, hasQrData, hasColor, hasCode, hasIcon, labelDirection } = input;
  const { showQrCode, showBinName, showBinCode, showColorSwatch, showIcon } = input;

  const codeScale = input.codeScale && input.codeScale > 0 ? input.codeScale : 1;
  const headerText = (input.headerText ?? '').trim();

  const isPortrait = isVerticalLayout(format, labelDirection);
  const qrAvailable = showQrCode && hasQrData;
  const useColoredCell = showColorSwatch && hasColor;
  const codeUnderQr = qrAvailable && showBinCode && hasCode;

  // Determine mode
  let mode: LabelMode;
  if (qrAvailable) {
    mode = 'plain-qr';
  } else if (showIcon && hasIcon && !showQrCode) {
    mode = 'icon-only';
  } else {
    mode = 'text-only';
  }

  // Font metrics (base values from format)
  const baseNameFontPt = parseFloat(format.nameFontSize);
  const codeFontSizePt = computeCodeFontSize(format, labelDirection);

  // Cell and content dimensions
  const contentPadPt = parsePaddingPt(format.padding);
  const cellHPt = toPoints(format.cellHeight);
  const cellWPt = toPoints(format.cellWidth);
  const headerFontSizePt = headerText ? Math.max(5, baseNameFontPt * 0.7) : 0;
  const headerHeightPt = headerText ? headerFontSizePt * 1.2 + 2 : 0;
  const contentHeightPt = cellHPt - contentPadPt.top - contentPadPt.bottom - headerHeightPt;
  const contentWidthPt = cellWPt - contentPadPt.left - contentPadPt.right;

  // --- Dynamic QR sizing: grow QR to fill available space ---
  const staticQrSizePt = toPoints(format.qrSize);
  let qrSizePt = staticQrSizePt;

  if (mode === 'plain-qr') {
    const codeRatio = codeUnderQr ? codeScale / MONO_CODE_WIDTH_EMS : 0;
    const widthDiv = codeUnderQr ? Math.max(1, codeScale) : 1;
    let heightQr: number;
    let widthQr: number;

    if (isPortrait) {
      // Fixed text elements (don't scale with QR)
      let fixedTextPt = 0;
      let textCount = 0;
      if (!codeUnderQr && showBinCode && hasCode) { fixedTextPt += codeFontSizePt; textCount++; }
      if (showBinName) textCount++; // name height is variable (co-scales with QR)
      if (textCount > 1) fixedTextPt += textCount - 1; // 1pt inter-element gaps

      const gapPt = textCount > 0 ? 2 : 0;
      const avail = contentHeightPt - fixedTextPt - gapPt;

      // Name co-scales proportionally with QR: name = baseNameFont * (QR / staticQR)
      const nameRatio = showBinName && staticQrSizePt > 0 ? baseNameFontPt / staticQrSizePt : 0;
      const qrM = 1 + codeRatio;
      heightQr = avail / (qrM + nameRatio);

      // Cap name growth at MAX_NAME_SCALE, recompute QR with fixed name
      if (staticQrSizePt > 0 && heightQr / staticQrSizePt > MAX_NAME_SCALE) {
        const cappedNamePt = baseNameFontPt * MAX_NAME_SCALE;
        const availForQr = avail - (showBinName ? cappedNamePt : 0);
        heightQr = availForQr / qrM;
      }

      widthQr = contentWidthPt / widthDiv;
    } else {
      // Landscape: QR constrained by content height
      heightQr = contentHeightPt / (1 + codeRatio);

      // Width: leave room for text column beside QR
      const hasText = (!codeUnderQr && showBinCode && hasCode) || showBinName;
      const minTextWidthPt = hasText ? baseNameFontPt * 3 : 0;
      const gapWidthPt = hasText ? 4 : 0;
      widthQr = (contentWidthPt - gapWidthPt - minTextWidthPt) / widthDiv;
    }

    const optimalQrSizePt = Math.max(0, Math.min(heightQr, widthQr));
    qrSizePt = Math.max(staticQrSizePt, optimalQrSizePt);
  }

  // Scale name font proportionally to QR growth, capped at MAX_NAME_SCALE
  const nameScale = staticQrSizePt > 0
    ? Math.min(qrSizePt / staticQrSizePt, MAX_NAME_SCALE)
    : 1;
  const nameFontSizePt = baseNameFontPt * Math.max(1, nameScale);

  // Derived values from (potentially enlarged) QR size
  const qrCodeFontSizePt = (qrSizePt / MONO_CODE_WIDTH_EMS) * (codeUnderQr ? codeScale : 1);
  const qrBlockWidthPt = codeUnderQr ? qrSizePt * Math.max(1, codeScale) : qrSizePt;

  return {
    mode,
    isPortrait,
    codeUnderQr,
    useColoredCell,
    qrCodeFontSizePt,
    contentPadPt,
    qrSizePt,
    codeFontSizePt,
    nameFontSizePt,
    headerText,
    headerFontSizePt,
    headerHeightPt,
    qrBlockWidthPt,
  };
}
