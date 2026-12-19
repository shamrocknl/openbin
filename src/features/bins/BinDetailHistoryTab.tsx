import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { fetchItemEvents } from '@/features/stock/itemActions';
import { Events, useRefreshOn } from '@/lib/eventBus';
import { relativeTime } from '@/lib/utils';
import type { ItemEvent } from '@/types';

const PAGE = 30;

/** One line per event, e.g. "Pasta: used 2 (3 left)". */
export function describeItemEvent(e: Pick<ItemEvent, 'action' | 'item_name' | 'quantity_delta' | 'quantity_after' | 'detail'>): string {
  const n = e.quantity_delta != null ? Math.abs(e.quantity_delta) : null;
  const left = e.quantity_after != null ? ` (${e.quantity_after} left)` : '';
  switch (e.action) {
    case 'added':
      return `${e.item_name}: ${e.detail === 'restored' ? 'put back' : 'added'}${n != null && n > 1 ? ` ×${n}` : ''}`;
    case 'used':
      return `${e.item_name}: used ${n ?? ''}${left}`.replace('used  ', 'used ');
    case 'restocked':
      return `${e.item_name}: restocked ${n ?? ''}${left}`.replace('restocked  ', 'restocked ');
    case 'used_up':
      return `${e.item_name}: used up`;
    case 'removed':
      return `${e.item_name}: removed`;
    case 'bin_lent':
      return `Lent out ${e.detail ?? ''}`.trim();
    case 'bin_returned':
      return `Returned ${e.detail ?? ''}`.trim();
    case 'bin_moved':
      return `Bin moved: ${e.detail ?? ''}`.trim();
    case 'moved':
      return `${e.item_name}: moved ${e.detail ?? ''}`.trim();
    default:
      return `${e.item_name}: edited${e.quantity_delta ? ` (${e.quantity_delta > 0 ? '+' : ''}${e.quantity_delta})` : ''}`;
  }
}

export function BinDetailHistoryTab({ binId }: { binId: string }) {
  const [events, setEvents] = useState<ItemEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const refresh = useRefreshOn(Events.BINS);

  useEffect(() => {
    let cancelled = false;
    // refresh only matters as a re-run trigger
    void refresh;
    fetchItemEvents(binId, PAGE, 0)
      .then((r) => {
        if (cancelled) return;
        setEvents(r.results);
        setTotal(r.count);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [binId, refresh]);

  const loadMore = useCallback(async () => {
    const r = await fetchItemEvents(binId, PAGE, events.length);
    setEvents((prev) => [...prev, ...r.results]);
    setTotal(r.count);
  }, [binId, events.length]);

  if (loading) return <p className="text-[14px] text-[var(--text-tertiary)]">Loading…</p>;
  if (events.length === 0) {
    return <p className="text-[14px] text-[var(--text-tertiary)]">Nothing has happened in this bin yet.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="rounded-[var(--radius-sm)] bg-[var(--bg-input)] border border-[var(--border-flat)] divide-y divide-[var(--border-subtle)]">
        {events.map((e) => (
          <li key={e.id} className="px-3.5 py-2.5">
            <p className="text-[15px] text-[var(--text-primary)]">{describeItemEvent(e)}</p>
            <p className="text-[12px] text-[var(--text-tertiary)]">
              {e.user_name ? `${e.user_name} · ` : ''}
              {relativeTime(e.created_at)}
            </p>
          </li>
        ))}
      </ul>
      {events.length < total && (
        <Button variant="ghost" onClick={() => void loadMore()}>Show more</Button>
      )}
    </div>
  );
}
