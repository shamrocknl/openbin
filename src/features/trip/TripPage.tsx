import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { useToast } from '@/components/ui/toast';
import { useLocationList } from '@/features/locations/useLocations';
import { fetchTrip, type TripData } from '@/features/stock/crossLocation';
import { moveItem } from '@/features/stock/itemActions';
import { apiFetch } from '@/lib/api';
import { binLabel } from '@/lib/binLabel';
import { Events, notify } from '@/lib/eventBus';
import { getErrorMessage } from '@/lib/utils';
import type { Bin } from '@/types';

/** The bin as "CODE · name" (code first), or just its name for older servers without a code. */
function tripBin(i: { bin_name: string; bin_code?: string }): string {
  return i.bin_code ? binLabel({ short_code: i.bin_code, name: i.bin_name }) : i.bin_name;
}

/** Where the ticked items go: a bin at the destination. */
function DestinationBin({ locationId, value, onChange }: { locationId: string; value: string; onChange: (id: string) => void }) {
  const [bins, setBins] = useState<Bin[]>([]);
  useEffect(() => {
    let cancelled = false;
    apiFetch<{ results: Bin[] }>(`/api/bins?location_id=${encodeURIComponent(locationId)}&sort=name&limit=200`)
      .then((r) => { if (!cancelled) setBins(r.results); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [locationId]);
  return (
    <label className="flex flex-col gap-1 text-[13px] text-[var(--text-secondary)]">
      Put ticked items in
      <select
        aria-label="Destination bin"
        className="h-10 rounded-[var(--radius-sm)] border border-[var(--border-flat)] bg-[var(--bg-input)] px-2 text-[15px] text-[var(--text-primary)]"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Choose a bin…</option>
        {bins.map((b) => <option key={b.id} value={b.id}>{binLabel(b)}</option>)}
      </select>
    </label>
  );
}

export function TripPage() {
  const { locationId = '' } = useParams();
  const { locations } = useLocationList();
  const { showToast } = useToast();
  const [trip, setTrip] = useState<TripData | null>(null);
  const [destBin, setDestBin] = useState('');
  const [done, setDone] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const name = locations.find((l) => l.id === locationId)?.name ?? 'this location';

  useEffect(() => {
    let cancelled = false;
    fetchTrip(locationId).then((t) => { if (!cancelled) setTrip(t); }).catch(() => { if (!cancelled) setTrip({ location_id: locationId, restock: [], bring: [], owned: [] }); });
    return () => { cancelled = true; };
  }, [locationId]);

  const ownedByPerson = useMemo(() => {
    const groups = new Map<string, TripData['owned']>();
    const f = filter.trim().toLowerCase();
    for (const i of (trip?.owned ?? []).filter((o) => !f || [o.name, o.size ?? '', ...o.tags].some((t) => t.toLowerCase().includes(f)))) groups.set(i.owner_name, [...(groups.get(i.owner_name) ?? []), i]);
    return [...groups.entries()];
  }, [trip, filter]);

  async function tick(itemId: string, fromBinId: string, label: string) {
    if (!destBin) {
      showToast({ message: 'Choose a destination bin first', variant: 'error' });
      return;
    }
    try {
      await moveItem(fromBinId, itemId, destBin);
      setDone((d) => new Set(d).add(itemId));
      notify(Events.BINS);
      showToast({ message: `${label} goes to ${name}` });
    } catch (err) {
      showToast({ message: getErrorMessage(err, 'Failed to move'), variant: 'error' });
    }
  }

  if (!trip) return <div className="page-content"><p className="text-[var(--text-tertiary)]">Loading…</p></div>;
  const nothing = trip.restock.length === 0 && trip.bring.length === 0 && trip.owned.length === 0;

  return (
    <div className="page-content max-w-3xl">
      <PageHeader title={`Going to ${name}`} />
      <div className="flex flex-col gap-6">
        <DestinationBin locationId={locationId} value={destBin} onChange={setDestBin} />
        {nothing && <p className="text-[14px] text-[var(--text-tertiary)]">Nothing to take. Plan items with “Bring next trip” in an item menu.</p>}

        {trip.restock.length > 0 && (
          <section aria-label="Running low here" className="flex flex-col gap-2">
            <h2 className="text-[17px] font-semibold">Running low here, spare elsewhere</h2>
            <ul className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
              {trip.restock.map((r) => (
                <li key={r.product_id} className="px-3 py-2.5">
                  <p className="font-medium">{r.name} <span className="font-normal text-[var(--text-secondary)]">needs {r.needed} more ({r.stock} of {r.min_stock})</span></p>
                  <p className="text-[13px] text-[var(--text-tertiary)]">{r.spare.map((s) => `${s.spare} spare at ${s.location_name}${s.bin_name ? ` (${s.bin_name})` : ''}`).join(', ')}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {trip.bring.length > 0 && (
          <section aria-label="Planned" className="flex flex-col gap-2">
            <h2 className="text-[17px] font-semibold">Bring next trip</h2>
            <ul className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
              {trip.bring.map((i) => (
                <li key={i.item_id} className="flex items-center gap-3 px-3 py-2.5">
                  <div className="flex-1 min-w-0">
                    <p className={done.has(i.item_id) ? 'line-through text-[var(--text-tertiary)]' : 'font-medium'}>{i.name}</p>
                    <p className="text-[12px] text-[var(--text-tertiary)]">{done.has(i.item_id) ? `in ${name}` : `in transit to ${name}, from ${tripBin(i)} · ${i.location_name}`}</p>
                  </div>
                  <Button size="sm" disabled={done.has(i.item_id)} onClick={() => void tick(i.item_id, i.bin_id, i.name)}>{done.has(i.item_id) ? 'In bin' : destBin ? 'Put in bin' : 'Packed it'}</Button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {(trip.owned.length > 0) && (
          <input
            aria-label="Filter clothes by season tag or size"
            placeholder="Filter by season tag or size, e.g. winter or 152"
            className="h-10 rounded-[var(--radius-sm)] border border-[var(--border-flat)] bg-[var(--bg-input)] px-3 text-[15px]"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        )}
        {ownedByPerson.map(([person, items]) => (
          <section key={person} aria-label={`Things of ${person}`} className="flex flex-col gap-2">
            <h2 className="text-[17px] font-semibold">{person}</h2>
            <ul className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
              {items.map((i) => (
                <li key={i.item_id} className="flex items-center gap-3 px-3 py-2.5">
                  <div className="flex-1 min-w-0">
                    <p className={done.has(i.item_id) ? 'line-through text-[var(--text-tertiary)]' : 'font-medium'}>
                      {i.name}{i.size ? <span className="ml-1.5 font-normal text-[var(--text-secondary)]">size {i.size}</span> : null}
                    </p>
                    <p className="text-[12px] text-[var(--text-tertiary)]">{tripBin(i)} · {i.location_name}{i.tags.length ? ` · ${i.tags.join(', ')}` : ''}</p>
                  </div>
                  <Button size="sm" variant="outline" disabled={done.has(i.item_id)} onClick={() => void tick(i.item_id, i.bin_id, i.name)}>{done.has(i.item_id) ? 'In bin' : destBin ? 'Put in bin' : 'Take along'}</Button>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <Link to="/shopping-list" className="text-[14px] text-[var(--accent)] underline">Shopping list</Link>
      </div>
    </div>
  );
}
