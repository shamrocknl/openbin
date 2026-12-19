import { getQrConfig } from './qrConfig';

/**
 * QR and label payload: a normal HTTPS link that any phone camera can open.
 * The base is PUBLIC_BASE_URL (from the server), else the origin the app is
 * opened from. Pure so it can be tested with and without a configured base.
 */
export function buildBinQrPayload(shortCode: string, publicBaseUrl?: string | null, origin = ''): string {
  const base = (publicBaseUrl || origin).replace(/\/+$/, '');
  return `${base}/b/${encodeURIComponent(shortCode)}`;
}

export function getBinQrPayload(shortCode: string): string {
  return buildBinQrPayload(shortCode, getQrConfig().publicBaseUrl, window.location.origin);
}
