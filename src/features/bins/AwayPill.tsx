import { Plane } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Bin } from '@/types';

/** "Away from X" label for a bin that is not at its home location. Nothing when it is at home. */
export function awayLabel(bin: Pick<Bin, 'home_location_id' | 'home_location_name' | 'back_by_date'>): string | null {
  if (!bin.home_location_id) return null;
  const home = bin.home_location_name || 'home';
  return bin.back_by_date ? `Away from ${home}, back by ${bin.back_by_date}` : `Away from ${home}`;
}

export function isOverdue(backBy: string | null | undefined, today = new Date().toISOString().slice(0, 10)): boolean {
  return !!backBy && backBy < today;
}

export function AwayPill({ bin, className }: { bin: Pick<Bin, 'home_location_id' | 'home_location_name' | 'back_by_date'>; className?: string }) {
  const label = awayLabel(bin);
  if (!label) return null;
  const overdue = isOverdue(bin.back_by_date);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium',
        overdue ? 'bg-red-500/15 text-red-600 dark:text-red-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
        className,
      )}
    >
      <Plane className="h-3 w-3" aria-hidden="true" />
      {label}
    </span>
  );
}
