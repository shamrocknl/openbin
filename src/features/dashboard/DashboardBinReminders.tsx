import { BellRing } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { moveBin } from '@/features/bins/useBins';
import { type DueReminder, useDueReminders } from '@/features/bins/useLentBins';
import { binLabel } from '@/lib/binLabel';
import { cn, flatCard } from '@/lib/utils';
import { SectionHeader } from './DashboardWidgets';

/** Season reminders that are due, each with a one-tap Move (a temporary move). */
export function DashboardBinReminders({ locationId, canWrite }: { locationId: string; canWrite: boolean }) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { reminders } = useDueReminders(locationId);
  if (reminders.length === 0) return null;

  async function move(b: DueReminder) {
    const r = b.reminder;
    try {
      await moveBin(b.id, { mode: 'temporary', locationId: r.targetLocationId, areaId: r.targetAreaId });
      showToast({ message: `${binLabel(b)} moved to ${b.target_area_name || b.target_location_name}` });
    } catch {
      showToast({ message: 'Failed to move', variant: 'error' });
    }
  }

  return (
    <section aria-labelledby="dash-reminders" className="flex flex-col gap-2">
      <SectionHeader id="dash-reminders" icon={BellRing} title={`Reminders (${reminders.length})`} />
      <div className={cn(flatCard, 'p-2')}>
        <ul className="flex flex-col">
          {reminders.map((b) => (
            <li key={b.id} className="flex items-center gap-3 px-2.5 py-2 min-h-[52px]">
              <button type="button" className="flex-1 min-w-0 text-left" onClick={() => navigate(`/bin/${b.id}`)}>
                <p className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">{b.reminder.message}</p>
                <p className="text-[11.5px] text-[var(--text-tertiary)] truncate">{binLabel(b)} → {b.target_area_name ? `${b.target_area_name}, ` : ''}{b.target_location_name}</p>
              </button>
              {canWrite && <Button size="sm" onClick={() => void move(b)}>Move</Button>}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
