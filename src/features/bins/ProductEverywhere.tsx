import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { fetchProductOverview, type ProductLocationRow, setProductMinimum } from '@/features/stock/crossLocation';

/** The product at every location: bins, quantity, and the minimum per location (editable). */
export function ProductEverywhere({ productId, currentLocationId, currentMinimum }: { productId: string; currentLocationId?: string | null; /** The value of the "Minimum stock" field above; it is the only place to edit this location's minimum. */ currentMinimum?: string }) {
  const [rows, setRows] = useState<ProductLocationRow[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchProductOverview(productId)
      .then((r) => { if (!cancelled) setRows(r.locations); })
      .catch(() => { if (!cancelled) setRows([]); });
    return () => { cancelled = true; };
  }, [productId]);

  if (!rows || rows.length < 2) return null;

  async function save(row: ProductLocationRow) {
    const raw = (drafts[row.location_id] ?? '').trim();
    setSaving(row.location_id);
    try {
      await setProductMinimum(productId, row.location_id, raw === '' ? null : Number.parseInt(raw, 10));
      const fresh = await fetchProductOverview(productId);
      setRows(fresh.locations);
      setDrafts((d) => { const { [row.location_id]: _gone, ...rest } = d; return rest; });
    } finally {
      setSaving(null);
    }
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
                  onChange={(e) => setDrafts((d) => ({ ...d, [row.location_id]: e.target.value.replace(/[^0-9]/g, '') }))}
                />
                {draft !== undefined && (
                  <Button size="sm" disabled={saving === row.location_id} onClick={() => void save(row)}>Save</Button>
                )}
              </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
