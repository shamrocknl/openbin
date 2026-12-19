import { ChevronRight, MapPin } from 'lucide-react';
import type React from 'react';
import { useState } from 'react';
import { cn, flatCard } from '@/lib/utils';

export function SectionHeader({
  id,
  icon: Icon,
  title,
  action,
}: {
  id?: string;
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="row-spread">
      <h2 id={id} className="flex items-center gap-2 text-[17px] font-semibold text-[var(--text-primary)]">
        {Icon && <Icon className="h-4 w-4 text-[var(--text-tertiary)]" />}
        {title}
      </h2>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="flex items-center gap-0.5 text-[13px] font-medium text-[var(--accent)] min-h-[44px] py-2 -my-2 px-2 -mx-2"
        >
          {action.label}
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}


/** Card that holds the rows of one dashboard block. */
export function BlockCard({ children }: { children: React.ReactNode }) {
  return <div className={cn(flatCard, 'p-2 min-w-0')}>{children}</div>;
}

/** One-line empty state; a block keeps its place on the page. */
export function EmptyLine({ children }: { children: React.ReactNode }) {
  return <p className="px-3 py-5 text-[13px] text-[var(--text-tertiary)] text-center">{children}</p>;
}

type ChipTone = 'neutral' | 'warning' | 'danger' | 'info';

const CHIP_TONES: Record<ChipTone, string> = {
  neutral: 'bg-[var(--bg-input)] text-[var(--text-secondary)]',
  warning: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  danger: 'bg-red-500/15 text-red-600 dark:text-red-400',
  info: 'bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] text-[var(--accent)]',
};

export function Chip({ tone = 'neutral', children, className, ...rest }: { tone?: ChipTone; children: React.ReactNode; className?: string } & React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span {...rest} className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap', CHIP_TONES[tone], className)}>
      {children}
    </span>
  );
}

/** The location a row belongs to. Every row shows one. */
export function LocationChip({ name }: { name: string }) {
  return (
    <Chip data-testid="location-chip">
      <MapPin className="h-3 w-3" aria-hidden="true" />
      {name}
    </Chip>
  );
}

/** "Show all N" / "Show fewer" under a list that is cut at `limit` rows; expands in place. */
export function useShowAll<T>(rows: T[], limit = 5) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? rows : rows.slice(0, limit);
  const toggle = rows.length > limit ? (
    <button
      type="button"
      onClick={() => setExpanded((v) => !v)}
      className="w-full text-center text-[13px] font-medium text-[var(--accent)] min-h-[44px] rounded-[var(--radius-sm)] hover:bg-[var(--bg-hover)]"
    >
      {expanded ? 'Show fewer' : `Show all ${rows.length}`}
    </button>
  ) : null;
  return { shown, toggle };
}
