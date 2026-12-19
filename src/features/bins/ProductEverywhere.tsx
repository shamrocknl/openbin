import { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import { fetchProductOverview, type ProductLocationRow, setProductMinimum } from '@/features/stock/crossLocation';

/** Store every pending minimum typed in the Everywhere list (location id -> text; empty removes it). */
export async function saveMinimumDrafts(productId: string, drafts: Record<string, string>): Promise<void> {
  for (const [locationId, raw] of Object.entries(drafts)) {
    const text = raw.trim();
    await setProductMinimum(productId, locationId, text === '' ? null : Number.parseInt(text, 10));
  }
}

/**
 * The product at every location: bins, quantity, and the minimum per location (editable).
 * Edits are only collected here and reported through onDraftsChange: the item panel's one Save stores
 * them together with the item (see saveMinimumDrafts).
 */
export function ProductEverywhere({ productId, currentLocationId, currentMinimum, onDraftsChange }: { productId: string; currentLocationId?: string | null; /** The value of the "Minimum stock" field above; it is the only place to edit this location's minimum. */ currentMinimum?: string; onDraftsChange?: (drafts: Record<string, string>) => void }) {
  const [rows, setRows] = useState<ProductLocationRow[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    fetchProductOverview(productId)
      .then((r) => { if (!cancelled) setRows(r.locations); })
      .catch(() => { if (!cancelled) setRows([]); });
    return () => { cancelled = true; };
  }, [productId]);

  if (!rows || rows.length < 2) return null;

  function edit(locationId: string, value: string) {
    const next = { ...drafts, [locationId]: value };
    setDrafts(next);
    onDraftsChange?.(next);
  }

  return (
    <section aria-label="Everywhere" className="flex flex-col gap-2">
      <h3 className="text-[13px] font-semibold text-[var(--text-secondary)]">Everywhere</h3>
      <ul className="flex flex-col divide-y divide-[var(--border-subtle)] rounded-[var(--radius-sm)] border border-[var(--border-flat)]">
        {rows.map((row) => {
          const draft = drafts[row.location_id];
          const shown = draft ?? (row.min_stock != null ? String(row.min_stock) : '');
          return (
            <li key={row.location_id} className="flex flex-col gap-1.5 px-3 py-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{row.location_name}</span>
                <span className="text-[13px] text-[var(--text-secondary)]">{row.total} in stock</span>
              </div>
              {row.bins.length > 0 && (
                <p className="text-[12px] text-[var(--text-tertiary)]">{row.bins.map((b) => `${b.bin_name} (${b.quantity})`).join(', ')}</p>
              )}
              {row.location_id === currentLocationId ? (
                <p className="text-[12px] text-[var(--text-tertiary)]">
                  Minimum here: {currentMinimum?.trim() ? currentMinimum : 'none'} (change it in the Minimum stock field above)
                </p>
              ) : (
              <div className="flex items-center gap-2">
                <label className="text-[12px] text-[var(--text-tertiary)]" htmlFor={`min-${row.location_id}`}>Minimum</label>
                <Input
                  id={`min-${row.location_id}`}
                  inputMode="numeric"
                  className="w-20 h-8"
                  value={shown}
                  onChange={(e) => edit(row.location_id, e.target.value.replace(/[^0-9]/g, ''))}
                />
              </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
