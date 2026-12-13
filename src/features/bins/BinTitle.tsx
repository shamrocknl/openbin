import { Highlight } from '@/components/ui/highlight';
import { isBinInactive } from '@/lib/binLabel';
import { cn } from '@/lib/utils';
import type { Bin } from '@/types';

interface BinTitleProps {
  bin: Pick<Bin, 'short_code' | 'name' | 'status'>;
  searchQuery?: string;
  className?: string;
  /** Hide the "Inactive" pill (e.g. where status is shown elsewhere). */
  hideStatus?: boolean;
}

/**
 * A bin's title: the permanent short code, always shown, plus the optional
 * display name. Renders inline so callers control size/weight via className.
 */
export function BinTitle({ bin, searchQuery = '', className, hideStatus }: BinTitleProps) {
  const name = bin.name?.trim();
  return (
    <span className={cn('inline-flex items-baseline gap-1.5 min-w-0', className)}>
      <span className="font-mono tracking-[0.06em] shrink-0">
        <Highlight text={bin.short_code} query={searchQuery} />
      </span>
      {name && (
        <>
          <span aria-hidden="true" className="opacity-50 shrink-0">·</span>
          <span className="truncate min-w-0">
            <Highlight text={name} query={searchQuery} />
          </span>
        </>
      )}
      {!hideStatus && isBinInactive(bin) && (
        <span className="shrink-0 self-center rounded-[var(--radius-full)] bg-[var(--bg-input)] px-1.5 py-px text-[10px] font-medium uppercase tracking-wide text-[var(--text-tertiary)]">
          Inactive
        </span>
      )}
    </span>
  );
}
