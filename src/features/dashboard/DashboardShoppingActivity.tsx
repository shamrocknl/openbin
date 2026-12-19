import { Activity, ShoppingCart } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { cn, relativeTime } from '@/lib/utils';
import { BlockCard, Chip, EmptyLine, LocationChip, SectionHeader } from './DashboardWidgets';
import type { ActivityFilter, ActivityRow, ShoppingRow } from './useDashboardSummary';

/** One row per location: name, count, the first items. */
export function DashboardShoppingBlock({ rows }: { rows: ShoppingRow[] }) {
  const navigate = useNavigate();
  const { setActiveLocationId } = useAuth();
  return (
    <section aria-labelledby="dash-shopping" className="flex flex-col gap-2 min-w-0" data-testid="block-shopping">
      <SectionHeader id="dash-shopping" icon={ShoppingCart} title="Shopping lists" />
      <BlockCard>
        {rows.length === 0 ? (
          <EmptyLine>Nothing to buy</EmptyLine>
        ) : (
          <ul className="flex flex-col">
            {rows.map((r) => (
              <li key={r.location_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-2.5 py-2 min-h-[52px]" data-testid="shopping-row">
                <div className="flex-1 min-w-[160px] flex flex-col gap-0.5">
                  <p className="text-[13.5px] font-medium text-[var(--text-primary)]">
                    {r.location_name} <span className="text-[var(--text-tertiary)] font-normal">· {r.count} {r.count === 1 ? 'item' : 'items'}</span>
                  </p>
                  <p className="text-[12px] text-[var(--text-tertiary)] truncate">
                    {r.count === 0 ? 'Nothing to buy' : `${r.first_items.join(', ')}${r.count > r.first_items.length ? ', …' : ''}`}
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => { setActiveLocationId(r.location_id); navigate('/shopping-list'); }}>Open list</Button>
              </li>
            ))}
          </ul>
        )}
      </BlockCard>
    </section>
  );
}

const FILTERS: Array<{ id: ActivityFilter; label: string }> = [
  { id: 'moves', label: 'Moves and lending' },
  { id: 'stock', label: 'Stock' },
  { id: 'all', label: 'All' },
];

/** A short sentence for one activity row. */
export function activitySentence(r: ActivityRow): string {
  const who = r.user_name || 'Someone';
  switch (r.action) {
    case 'bin_moved': return `${who} moved it${r.detail ? `: ${r.detail}` : ''}`;
    case 'bin_lent': return `${who} lent it ${r.detail ?? ''}`.trim();
    case 'bin_returned': return `${who} got it back ${r.detail ?? ''}`.trim();
    case 'used': return `${who} used ${Math.abs(r.quantity_delta ?? 1)} ${r.item_name}`;
    case 'restocked': return `${who} added ${Math.abs(r.quantity_delta ?? 1)} ${r.item_name}`;
    case 'used_up': return `${who} used up ${r.item_name}`;
    case 'added': return `${who} added ${r.item_name}`;
    case 'removed': return `${who} removed ${r.item_name}`;
    case 'moved': return `${who} moved ${r.item_name}`;
    case 'edited': return `${who} changed ${r.item_name}`;
    default: return `${who} updated it`;
  }
}

/** Latest changes; moves and lending by default. */
export function DashboardActivityBlock({ rows, filter, onFilter }: { rows: ActivityRow[]; filter: ActivityFilter; onFilter: (f: ActivityFilter) => void }) {
  const navigate = useNavigate();
  return (
    <section aria-labelledby="dash-activity" className="flex flex-col gap-2 min-w-0" data-testid="block-activity">
      <SectionHeader id="dash-activity" icon={Activity} title="Activity" action={{ label: 'View all', onClick: () => navigate('/settings/activity') }} />
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Activity filter">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            onClick={() => onFilter(f.id)}
            className={cn(
              'min-h-[32px] px-3 rounded-full text-[12.5px] font-medium transition-colors',
              filter === f.id ? 'bg-[var(--accent)] text-[var(--text-on-accent,#fff)]' : 'bg-[var(--bg-input)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      <BlockCard>
        {rows.length === 0 ? (
          <EmptyLine>No activity yet</EmptyLine>
        ) : (
          <ul className="flex flex-col">
            {rows.map((r) => (
              <li key={`${r.kind}:${r.id}`} data-testid="activity-row">
                <button
                  type="button"
                  disabled={!r.bin_id}
                  onClick={() => r.bin_id && navigate(`/bin/${r.bin_id}`)}
                  className="w-full text-left flex flex-col gap-1 px-2.5 py-2 min-h-[52px] rounded-[var(--radius-sm)] hover:bg-[var(--bg-hover)] focus-visible:ring-2 focus-visible:ring-[var(--accent)] outline-none"
                >
                  <span className="text-[13px] text-[var(--text-primary)]">
                    {r.bin_code && <span className="font-mono font-bold tracking-[0.06em] mr-1.5" data-testid="bin-code">{r.bin_code}</span>}
                    {activitySentence(r)}
                  </span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    <LocationChip name={r.location_name} />
                    <Chip>{relativeTime(r.created_at)}</Chip>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </BlockCard>
    </section>
  );
}
