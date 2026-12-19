import { Events } from '@/lib/eventBus';
import { useListData } from '@/lib/useListQuery';
import type { Bin } from '@/types';

export type LentBin = Bin & { overdue: boolean };

/** Bins at this location that are lent out to a person. */
export function useLentBins(locationId: string | null | undefined) {
  const { data, isLoading } = useListData<LentBin>(locationId ? `/api/bins/lent?location_id=${encodeURIComponent(locationId)}` : null, [Events.BINS]);
  return { lent: data, isLoading };
}

export type DueReminder = Bin & {
  reminder: { message: string; month: number; day: number; targetLocationId: string; targetAreaId: string | null };
  target_location_name: string;
  target_area_name: string;
};

/** Season reminders that are due for bins at this location. */
export function useDueReminders(locationId: string | null | undefined) {
  const { data, isLoading } = useListData<DueReminder>(locationId ? `/api/bins/reminders?location_id=${encodeURIComponent(locationId)}` : null, [Events.BINS]);
  return { reminders: data, isLoading };
}
