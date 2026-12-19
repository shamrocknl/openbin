import { Highlight } from '@/components/ui/highlight';
import { expiryState, formatExpiry } from '@/features/stock/expiry';
import { isBinInactive } from '@/lib/binLabel';
import { cn } from '@/lib/utils';
import type { Bin } from '@/types';

interface BinTitleProps {
  bin: Pick<Bin, 'short_code' | 'name' | 'status'> & { earliest_expiry?: string | null };
  searchQuery?: string;
  className?: string;
  /** Hide the "Inactive" pill (e.g. where status is shown elsewhere). */
  hideStatus?: boolean;
}

/**
 * A bin's title. The permanent short code comes first (bold, the primary identifier); the optional
 * name fills the second slot, smaller and regular weight. Without a name: the code alone.
 * Renders inline so callers control size via className.
 */
export function BinTitle({ bin, searchQuery = '', className, hideStatus }: BinTitleProps) {
  const name = bin.name?.trim();
  return (
    <span className={cn('inline-flex items-baseline gap-2 min-w-0', className)}>
      <span className="font-mono font-bold tracking-[0.06em] shrink-0" data-testid="bin-code">
        <Highlight text={bin.short_code} query={searchQuery} />
      </span>
      {name && (
        <span className="truncate min-w-0 text-[0.8em] font-normal text-[var(--text-secondary)]" data-testid="bin-name">
          <Highlight text={name} query={searchQuery} />
        </span>
      )}
      {(() => {
        const state = expiryState(bin.earliest_expiry);
        if (state !== 'expired' && state !== 'soon') return null;
        return (
          <span
            data-testid="expiry-marker"
            title={`${state === 'expired' ? 'Expired' : 'Expires'} ${formatExpiry(bin.earliest_expiry as string)}`}
            className={cn(
              'shrink-0 self-center rounded-[var(--radius-full)] px-1.5 py-px text-[10px] font-medium uppercase tracking-wide',
              state === 'expired'
                ? 'bg-[var(--destructive-soft)] text-[var(--destructive)]'
                : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
            )}
          >
            {state === 'expired' ? 'Expired' : 'Expires soon'}
          </span>
        );
      })()}
      {!hideStatus && isBinInactive(bin) && (
        <span className="shrink-0 self-center rounded-[var(--radius-full)] bg-[var(--bg-input)] px-1.5 py-px text-[10px] font-medium uppercase tracking-wide text-[var(--text-tertiary)]">
          Inactive
        </span>
      )}
    </span>
  );
}
