import type { Bin } from '@/types';

type BinLike = Pick<Bin, 'short_code' | 'name'>;

/**
 * Plain-text label for a bin: the permanent short code, followed by the
 * optional display name — e.g. "KTPXYW · Kitchen pans" or just "KTPXYW".
 * Use wherever a bin is referred to in text (toasts, dialogs, aria labels).
 */
export function binLabel(bin: BinLike): string {
  const name = bin.name?.trim();
  return name ? `${bin.short_code} · ${name}` : bin.short_code;
}

/** True when the bin is folded / out of use. Missing status means active. */
export function isBinInactive(bin: Pick<Bin, 'status'>): boolean {
  return bin.status === 'inactive';
}
