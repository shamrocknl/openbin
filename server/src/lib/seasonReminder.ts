export interface SeasonReminder {
  message: string;
  /** 1-12 */
  month: number;
  /** 1-28 */
  day: number;
  targetLocationId: string;
  targetAreaId: string | null;
}

/** How long a reminder stays on the dashboard once it is due. */
export const REMINDER_WINDOW_DAYS = 60;

export function parseSeasonReminder(raw: string | null | undefined): SeasonReminder | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (v && typeof v.message === 'string' && Number.isInteger(v.month) && typeof v.targetLocationId === 'string') {
      return { message: v.message, month: v.month, day: Number.isInteger(v.day) ? v.day : 1, targetLocationId: v.targetLocationId, targetAreaId: v.targetAreaId ?? null };
    }
  } catch {
    // not JSON: ignore
  }
  return null;
}

function dayNumber(y: number, m: number, d: number): number {
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

/**
 * Due from the reminder's month and day until REMINDER_WINDOW_DAYS later, in every year.
 * `today` is YYYY-MM-DD.
 */
export function isReminderDue(r: Pick<SeasonReminder, 'month' | 'day'>, today: string): boolean {
  const [y, m, d] = today.split('-').map(Number);
  const now = dayNumber(y, m, d);
  for (const year of [y, y - 1]) {
    const start = dayNumber(year, r.month, r.day);
    if (now >= start && now < start + REMINDER_WINDOW_DAYS) return true;
  }
  return false;
}
