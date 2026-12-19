import { Package, Search, Truck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/ui/page-header';
import { SearchInput } from '@/components/ui/search-input';
import { BinTitle } from '@/features/bins/BinTitle';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { binLabel } from '@/lib/binLabel';
import { useDebounce } from '@/lib/useDebounce';

interface Place {
  bin_id: string;
  bin_name: string;
  short_code: string;
  location_id: string;
  location_name: string;
  area_name: string;
  place: string;
  checked_out_to: string | null;
}
export interface SearchItem extends Place {
  item_id: string;
  name: string;
  quantity: number | null;
  expiry_date?: string | null;
  in_transit: boolean;
  bring_to_location_name: string | null;
}
interface SearchResult {
  bins: Place[];
  items: SearchItem[];
}

/** "ABC123 · Coats · in Living room at Rouwhorst", or "in transit to Zeeland (from ABC123 · Coats, in Garage at Rouwhorst)". */
export function itemWhere(i: Pick<SearchItem, 'in_transit' | 'bring_to_location_name' | 'place' | 'location_name' | 'bin_name' | 'short_code'>): string {
  const bin = binLabel({ short_code: i.short_code, name: i.bin_name });
  return i.in_transit
    ? `in transit to ${i.bring_to_location_name} (from ${bin}, ${i.place} at ${i.location_name})`
    : `${bin} · ${i.place} at ${i.location_name}`;
}

export interface ItemGroup extends SearchItem {
  /** Total over all rows of the same product in the same bin. */
  total: number;
  /** One entry per row, so quantities and expiry dates stay visible. */
  rows: { quantity: number; expiry_date: string | null }[];
}

/** Rows of the same product (same name) in the same bin become one result with the total. */
export function groupItems(items: SearchItem[]): ItemGroup[] {
  const groups = new Map<string, ItemGroup>();
  for (const i of items) {
    const key = [i.bin_id, i.name.trim().toLowerCase(), i.in_transit ? i.bring_to_location_name : ''].join('|');
    const row = { quantity: i.quantity ?? 1, expiry_date: i.expiry_date ?? null };
    const g = groups.get(key);
    if (g) {
      g.total += row.quantity;
      g.rows.push(row);
    } else {
      groups.set(key, { ...i, total: row.quantity, rows: [row] });
    }
  }
  return [...groups.values()];
}

/** "6 expire 2027-01-05, 1 without expiry date" when the rows differ; empty for a single plain row. */
export function rowsText(g: Pick<ItemGroup, 'rows'>): string {
  if (g.rows.length === 1 && !g.rows[0].expiry_date) return '';
  return [...g.rows]
    .sort((a, b) => (a.expiry_date ?? '9999').localeCompare(b.expiry_date ?? '9999'))
    .map((r) => (r.expiry_date ? `${r.quantity} expire ${r.expiry_date}` : `${r.quantity} without expiry date`))
    .join(', ');
}

export function SearchAllPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { activeLocationId, setActiveLocationId } = useAuth();
  const [text, setText] = useState(params.get('q') ?? '');
  const q = useDebounce(text, 300).trim();
  const [result, setResult] = useState<SearchResult | null>(null);

  useEffect(() => {
    if (!q) {
      setResult(null);
      return;
    }
    setParams({ q }, { replace: true });
    let cancelled = false;
    apiFetch<SearchResult>(`/api/search?q=${encodeURIComponent(q)}`)
      .then((r) => { if (!cancelled) setResult(r); })
      .catch(() => { if (!cancelled) setResult({ bins: [], items: [] }); });
    return () => { cancelled = true; };
  }, [q, setParams]);

  function open(binId: string, locationId: string) {
    // Switch to the bin's location so lists and permissions match what is on screen.
    if (locationId !== activeLocationId) setActiveLocationId(locationId);
    navigate(`/bin/${binId}`, { state: { backLabel: 'Search', backPath: `/search?q=${encodeURIComponent(q)}` } });
  }

  const groups = result ? groupItems(result.items) : [];
  const empty = result && result.bins.length === 0 && result.items.length === 0;

  return (
    <div className="page-content max-w-3xl">
      <PageHeader title="Search all locations" />
      <SearchInput value={text} onChange={(e) => setText(e.target.value)} placeholder="Item or bin name" aria-label="Search all locations" />
      <div className="mt-4 flex flex-col gap-6">
        {empty && <p className="text-[14px] text-[var(--text-tertiary)]">Nothing found.</p>}
        {groups.length > 0 && (
          <section aria-label="Items" className="flex flex-col gap-1">
            <h2 className="text-[15px] font-semibold flex items-center gap-2"><Search className="h-4 w-4" /> Items</h2>
            <ul className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
              {groups.map((i) => (
                <li key={`${i.bin_id}|${i.name}|${i.item_id}`}>
                  <button type="button" onClick={() => open(i.bin_id, i.location_id)} className="w-full text-left px-3 py-2.5 hover:bg-[var(--bg-hover)]">
                    <p className="font-medium">
                      {i.name}{i.total > 1 ? <span className="ml-1.5 font-normal text-[var(--text-secondary)]">×{i.total}</span> : null}
                      {i.in_transit && <span className="ml-2 inline-flex items-center gap-1 text-[12px] text-[var(--accent)]"><Truck className="h-3 w-3" />in transit to {i.bring_to_location_name}</span>}
                    </p>
                    <p className="text-[13px] text-[var(--text-tertiary)]">{itemWhere(i)}</p>
                    {rowsText(i) && <p className="text-[12px] text-[var(--text-tertiary)]">{rowsText(i)}</p>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {result && result.bins.length > 0 && (
          <section aria-label="Bins" className="flex flex-col gap-1">
            <h2 className="text-[15px] font-semibold flex items-center gap-2"><Package className="h-4 w-4" /> Bins</h2>
            <ul className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
              {result.bins.map((b) => (
                <li key={b.bin_id}>
                  <button type="button" onClick={() => open(b.bin_id, b.location_id)} className="w-full text-left px-3 py-2.5 hover:bg-[var(--bg-hover)]">
                    <p className="font-medium"><BinTitle bin={{ short_code: b.short_code, name: b.bin_name }} />{b.checked_out_to ? <span className="ml-2 text-[12px] text-amber-600">out with {b.checked_out_to}</span> : null}</p>
                    <p className="text-[13px] text-[var(--text-tertiary)]">{b.place} at {b.location_name}</p>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
