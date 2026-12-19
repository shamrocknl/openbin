import { Plane } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { AwayPill, awayLabel } from '@/features/bins/AwayPill';
import { Events } from '@/lib/eventBus';
import { useListData } from '@/lib/useListQuery';
import { cn, flatCard } from '@/lib/utils';
import type { Bin } from '@/types';
import { SectionHeader } from './DashboardWidgets';

type AwayBin = Bin & { direction: 'away' | 'visiting'; location_name?: string };

/** Bins that belong here but are elsewhere, and bins visiting from another location. */
export function DashboardAwayBins({ locationId }: { locationId: string }) {
  const navigate = useNavigate();
  const { data } = useListData<AwayBin>(`/api/bins/away?location_id=${encodeURIComponent(locationId)}`, [Events.BINS]);
  if (data.length === 0) return null;

  return (
    <section aria-labelledby="dash-away" className="flex flex-col gap-2">
      <SectionHeader id="dash-away" icon={Plane} title={`Away from home (${data.length})`} action={{ label: 'Trip list', onClick: () => navigate(`/trip/${locationId}`) }} />
      <div className={cn(flatCard, 'p-2')}>
        <ul className="flex flex-col">
          {data.slice(0, 5).map((bin) => (
            <li key={bin.id}>
              <button
                type="button"
                onClick={() => navigate(`/bin/${bin.id}`)}
                className="w-full text-left flex items-center gap-3 px-2.5 py-2 min-h-[52px] rounded-[var(--radius-sm)] hover:bg-[var(--bg-hover)] focus-visible:ring-2 focus-visible:ring-[var(--accent)] outline-none"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">{bin.name}</p>
                  <p className="text-[11.5px] text-[var(--text-tertiary)] truncate">
                    {bin.direction === 'away'
                      ? `Now in ${bin.location_name ?? 'another location'}${bin.area_name ? `, ${bin.area_name}` : ''}`
                      : `Visiting from ${bin.home_location_name}`}
                  </p>
                </div>
                <AwayPill bin={bin} />
                <span className="sr-only">{awayLabel(bin)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
