import { UserRound } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { returnLentBin } from './lendAndReminder';
import type { LentBin } from './useLentBins';

/** Lent-out bins with who and back-by date; overdue ones are marked. Shared by the Checked Out page and the dashboard. */
export function LentBinsList({ lent, canWrite, heading = 'Bins lent out' }: { lent: LentBin[]; canWrite: boolean; heading?: string }) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  if (lent.length === 0) return null;
  return (
    <section aria-label={heading} className="flex flex-col gap-2 mb-4">
      <h2 className="flex items-center gap-2 text-[17px] font-semibold text-[var(--text-primary)]"><UserRound className="h-4 w-4 text-[var(--text-tertiary)]" />{heading} ({lent.length})</h2>
      <ul className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
        {lent.map((b) => (
          <li key={b.id} className="flex items-center gap-3 px-3 py-2.5">
            <button type="button" className="flex-1 min-w-0 text-left" onClick={() => navigate(`/bin/${b.id}`)}>
              <p className="font-medium truncate">{b.name || b.short_code}</p>
              <p className={cn('text-[12px] truncate', b.overdue ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-[var(--text-tertiary)]')}>
                Out with {b.checked_out_to}
                {b.checked_out_at ? `, since ${new Date(b.checked_out_at.replace(' ', 'T') + (b.checked_out_at.includes('Z') ? '' : 'Z')).toLocaleDateString()}` : ''}
                {b.checked_out_back_by ? `, back by ${b.checked_out_back_by}` : ''}
                {b.overdue ? ' · Overdue' : ''}
              </p>
            </button>
            {canWrite && (
              <Button size="sm" variant="outline" onClick={() => returnLentBin(b.id).catch(() => showToast({ message: 'Failed to return', variant: 'error' }))}>
                Returned
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
