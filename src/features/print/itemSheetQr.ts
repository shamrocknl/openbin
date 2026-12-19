import { batchGenerateQRDataURLs, type QrBinRef } from '@/lib/qr';
import { batchGenerateStyledQRDataURLs } from '@/lib/styledQr';
import { isDefaultQrStyle, type QrStyleOptions } from './usePrintSettings';

/**
 * Generate QR data URLs for every bin shown on the printable item sheet.
 * Picks styled vs plain generation by style. Returns an empty Map on failure
 * so the sheet still renders (without QRs) instead of getting stuck on "Generating…".
 */
export async function generateItemSheetQrMap(
  bins: QrBinRef[],
  sizePx: number,
  style: QrStyleOptions,
): Promise<Map<string, string>> {
  if (bins.length === 0) return new Map();

  try {
    if (isDefaultQrStyle(style)) {
      return await batchGenerateQRDataURLs(bins, sizePx);
    }
    return await batchGenerateStyledQRDataURLs(bins, sizePx, style);
  } catch {
    return new Map();
  }
}
