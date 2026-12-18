import type { BinItem } from '@/types';

/** Days ahead (today included) in which an expiry date is shown amber. */
export const EXPIRY_WARN_DAYS = 14;
/** "Expires this week" in the Contents summary. */
export const EXPIRY_WEEK_DAYS = 7;

export type ExpiryState = 'expired' | 'soon' | 'ok';

/** Local calendar date as YYYY-MM-DD. */
export function todayString(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Whole days from `today` to `date` (negative when past). Both are YYYY-MM-DD. */
export function daysUntil(date: string, today: string = todayString()): number {
  const a = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
  const b = Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10)));
  return Math.round((a - b) / 86_400_000);
}

/** Red when the date has passed, amber from today up to 14 days ahead. */
export function expiryState(date: string | null | undefined, today: string = todayString()): ExpiryState | null {
  if (!date) return null;
  const days = daysUntil(date, today);
  if (days < 0) return 'expired';
  if (days <= EXPIRY_WARN_DAYS) return 'soon';
  return 'ok';
}

/** Short date for the list, e.g. "12 Jan 2027". */
export function formatExpiry(date: string): string {
  const d = new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Counts for the summary line. Items out of stock are not counted. */
export function expirySummary(items: Pick<BinItem, 'expiry_date' | 'quantity'>[], today: string = todayString()): { expired: number; thisWeek: number } {
  let expired = 0;
  let thisWeek = 0;
  for (const item of items) {
    if (!item.expiry_date || item.quantity === 0) continue;
    const days = daysUntil(item.expiry_date, today);
    if (days < 0) expired++;
    else if (days <= EXPIRY_WEEK_DAYS) thisWeek++;
  }
  return { expired, thisWeek };
}

/** Text colour classes for an expiry state. */
export function expiryClass(state: ExpiryState | null): string {
  if (state === 'expired') return 'text-[var(--destructive)] font-medium';
  if (state === 'soon') return 'text-amber-600 dark:text-amber-400 font-medium';
  return 'text-[var(--text-tertiary)]';
}
