import { Inbox, Plane } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { Chip } from './DashboardWidgets';
import type { DashboardSummary, SummaryTile } from './useDashboardSummary';

/** All locations, then one pill per location. A one-location user gets no pills. */
export function LocationPills({ tiles, scope, onChange }: { tiles: SummaryTile[]; scope: string | null; onChange: (id: string | null) => void }) {
  if (tiles.length < 2) return null;
  const items: Array<{ id: string | null; name: string }> = [{ id: null, name: 'All locations' }, ...tiles.map((t) => ({ id: t.id, name: t.name }))];
  return (
    <div role="tablist" aria-label="Location" className="flex flex-wrap gap-1.5">
      {items.map((it) => {
        const active = it.id === scope;
        return (
          <button
            key={it.id ?? 'all'}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(it.id)}
            className={cn(
              'min-h-[36px] px-3.5 rounded-full text-[13px] font-medium transition-colors',
              active
                ? 'bg-[var(--accent)] text-[var(--text-on-accent,#fff)]'
                : 'bg-[var(--bg-input)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]',
            )}
          >
            {it.name}
          </button>
        );
      })}
    </div>
  );
}

function Tile({ tile, active, onSelect }: { tile: SummaryTile; active: boolean; onSelect: () => void }) {
  const clear = tile.needs_attention === 0 && tile.away === 0 && tile.below_minimum === 0 && tile.visiting === 0;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      data-testid="location-tile"
      className={cn(
        'text-left rounded-[var(--radius-md)] px-4 py-3 flex flex-col gap-2 min-w-0 transition-colors',
        active ? 'bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] ring-2 ring-[var(--accent)]' : 'bg-[var(--bg-input)] hover:bg-[var(--bg-active)]',
      )}
    >
      <p className="text-[15px] font-semibold text-[var(--text-primary)] truncate">{tile.name}</p>
      <p className="text-[12.5px] text-[var(--text-tertiary)]">
        {tile.bins} {tile.bins === 1 ? 'bin' : 'bins'} · {tile.areas} {tile.areas === 1 ? 'area' : 'areas'} · {tile.items} {tile.items === 1 ? 'item' : 'items'}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {clear && <Chip tone="neutral">All clear</Chip>}
        {tile.needs_attention > 0 && <Chip tone="danger">{tile.needs_attention} needs attention</Chip>}
        {tile.away > 0 && <Chip tone="warning"><Plane className="h-3 w-3" aria-hidden="true" />{tile.away} away</Chip>}
        {tile.below_minimum > 0 && <Chip tone="warning">{tile.below_minimum} below minimum</Chip>}
        {tile.visiting > 0 && <Chip tone="info">{tile.visiting} visiting</Chip>}
      </div>
    </button>
  );
}

/** One tile per location. The viewed location is highlighted; a click switches to it (again: back to All). */
export function LocationTiles({ tiles, scope, onChange }: { tiles: SummaryTile[]; scope: string | null; onChange: (id: string | null) => void }) {
  if (tiles.length === 0) return null;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="location-tiles" data-tour="dashboard-overview">
      {tiles.map((tile) => (
        <Tile key={tile.id} tile={tile} active={tile.id === scope} onSelect={() => onChange(tile.id === scope ? null : tile.id)} />
      ))}
    </div>
  );
}

/** Bins that hold items but have no area yet. Hidden when there are none. */
export function OrganizeBanner({ organize }: { organize: DashboardSummary['organize'] }) {
  const navigate = useNavigate();
  const { setActiveLocationId, activeLocationId } = useAuth();
  if (organize.count === 0) return null;
  const biggest = [...organize.by_location].sort((a, b) => b.count - a.count)[0];
  const target = organize.by_location.find((l) => l.location_id === activeLocationId) ?? biggest;

  function open() {
    if (target && target.location_id !== activeLocationId) setActiveLocationId(target.location_id);
    navigate('/bins?needs_organizing=true');
  }

  const where = organize.by_location.length > 1 ? ` (${organize.by_location.map((l) => `${l.location_name}: ${l.count}`).join(', ')})` : '';
  return (
    <div className="rounded-[var(--radius-md)] bg-[var(--color-warning-soft)] px-4 py-3 row-spread gap-3" data-testid="organize-banner">
      <div className="flex items-center gap-3 min-w-0">
        <div className="h-9 w-9 shrink-0 rounded-[var(--radius-xl)] bg-[var(--color-warning)]/15 flex items-center justify-center">
          <Inbox className="h-[18px] w-[18px] text-[var(--color-warning)]" />
        </div>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-[var(--text-primary)]">
            <span data-testid="organize-count">{organize.count}</span> {organize.count === 1 ? 'bin has' : 'bins have'} items but no area
          </p>
          <p className="text-[12px] text-[var(--text-tertiary)] truncate">Give them an area so they are easy to find{where}</p>
        </div>
      </div>
      <Button size="sm" onClick={open}>Organize</Button>
    </div>
  );
}
