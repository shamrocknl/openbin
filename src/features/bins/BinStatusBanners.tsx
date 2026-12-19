import { BellRing, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import type { Bin } from '@/types';
import { isLentOverdue, parseSeasonReminder, reminderWhen, returnLentBin, saveSeasonReminder } from './lendAndReminder';
import { SeasonReminderDialog } from './SeasonReminderDialog';

function dateText(iso: string | null | undefined): string {
  return iso ? new Date(iso.length > 10 ? iso : `${iso}T00:00:00`).toLocaleDateString() : '';
}

/** "Out with Sam since …, back by …" with a Return button; overdue is marked. */
export function LentBanner({ bin, canWrite }: { bin: Bin; canWrite: boolean }) {
  const { showToast } = useToast();
  if (!bin.checked_out_to) return null;
  const overdue = isLentOverdue(bin.checked_out_back_by);
  return (
    <div className="mt-2 flex items-center gap-3 rounded-[var(--radius-lg)] bg-[var(--bg-input)] px-3.5 py-2.5" aria-live="polite">
      <UserRound className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" />
      <p className="flex-1 min-w-0 text-[13px] text-[var(--text-secondary)]">
        <span className="font-semibold text-[var(--text-primary)]">Out with {bin.checked_out_to}</span>
        {bin.checked_out_at ? ` since ${dateText(bin.checked_out_at)}` : ''}
        {bin.checked_out_by_name ? ` (lent by ${bin.checked_out_by_name})` : ''}
        {bin.checked_out_back_by ? `, back by ${dateText(bin.checked_out_back_by)}` : ''}
        {overdue && <span className="ml-2 font-semibold text-red-600 dark:text-red-400">Overdue</span>}
      </p>
      {canWrite && (
        <Button size="sm" onClick={() => returnLentBin(bin.id).catch(() => showToast({ message: 'Failed to return', variant: 'error' }))}>
          Returned
        </Button>
      )}
    </div>
  );
}

/** The bin's season reminder, with set, change and clear. */
export function ReminderCard({ bin, canWrite }: { bin: Bin; canWrite: boolean }) {
  const [open, setOpen] = useState(false);
  const { showToast } = useToast();
  const reminder = parseSeasonReminder(bin.season_reminder);
  if (!reminder && !canWrite) return null;
  return (
    <>
      <div className="mt-2 flex items-center gap-3 rounded-[var(--radius-lg)] bg-[var(--bg-input)] px-3.5 py-2.5">
        <BellRing className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" />
        <p className="flex-1 min-w-0 text-[13px] text-[var(--text-secondary)]">
          {reminder
            ? <><span className="font-semibold text-[var(--text-primary)]">{reminder.message}</span> ({reminderWhen(reminder)})</>
            : 'No season reminder'}
        </p>
        {canWrite && (
          <>
            <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{reminder ? 'Change' : 'Set reminder'}</Button>
            {reminder && (
              <Button size="sm" variant="ghost" onClick={() => saveSeasonReminder(bin.id, null).catch(() => showToast({ message: 'Failed to clear', variant: 'error' }))}>
                Clear
              </Button>
            )}
          </>
        )}
      </div>
      {open && (
        <SeasonReminderDialog open onOpenChange={setOpen} current={reminder} defaultLocationId={bin.location_id} onSave={(r) => saveSeasonReminder(bin.id, r)} />
      )}
    </>
  );
}
