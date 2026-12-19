import { apiFetch } from '@/lib/api';
import { notifyBinsChanged } from './useBins';

export interface SeasonReminder {
  message: string;
  month: number;
  day: number;
  targetLocationId: string;
  targetAreaId: string | null;
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function parseSeasonReminder(raw: string | null | undefined): SeasonReminder | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (v && typeof v.message === 'string' && Number.isInteger(v.month) && typeof v.targetLocationId === 'string') {
      return { message: v.message, month: v.month, day: Number.isInteger(v.day) ? v.day : 1, targetLocationId: v.targetLocationId, targetAreaId: v.targetAreaId ?? null };
    }
  } catch {
    // not JSON
  }
  return null;
}

export function reminderWhen(r: Pick<SeasonReminder, 'month' | 'day'>): string {
  return `from ${r.day > 1 ? `${r.day} ` : ''}${MONTHS[r.month - 1]}`;
}

/** Overdue when the back-by date (YYYY-MM-DD) is before today. */
export function isLentOverdue(backBy: string | null | undefined, today = new Date().toISOString().slice(0, 10)): boolean {
  return !!backBy && backBy < today;
}

export async function lendBin(id: string, to: string, backBy?: string): Promise<void> {
  await apiFetch(`/api/bins/${id}/lend`, { method: 'POST', body: { to, ...(backBy ? { backBy } : {}) } });
  notifyBinsChanged();
}

export async function returnLentBin(id: string): Promise<void> {
  await apiFetch(`/api/bins/${id}/return-lent`, { method: 'POST' });
  notifyBinsChanged();
}

export async function saveSeasonReminder(id: string, r: SeasonReminder | null): Promise<void> {
  await apiFetch(`/api/bins/${id}/season-reminder`, { method: 'PUT', body: r ? { ...r } : { clear: true } });
  notifyBinsChanged();
}
