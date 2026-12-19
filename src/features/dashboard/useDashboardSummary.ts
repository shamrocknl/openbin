import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { Events, useRefreshOn } from '@/lib/eventBus';
import type { ItemCheckoutWithContext } from '@/types';

export type ActivityFilter = 'moves' | 'stock' | 'all';

export interface SummaryTile {
  id: string;
  name: string;
  bins: number;
  areas: number;
  items: number;
  needs_attention: number;
  away: number;
  below_minimum: number;
  visiting: number;
}

export interface SpareHint {
  location_id: string;
  location_name: string;
  spare: number;
  bin_id: string | null;
  bin_name: string | null;
  item_id: string | null;
}

interface BinFields {
  bin_id: string;
  bin_code: string;
  bin_name: string;
  location_id: string;
  location_name: string;
  area_name?: string;
  home_location_id?: string | null;
  home_location_name?: string | null;
  home_area_name?: string;
}

export type AttentionRow =
  | (BinFields & { type: 'overdue_away'; key: string; back_by: string; days_overdue: number })
  | (BinFields & { type: 'overdue_lent'; key: string; back_by: string; days_overdue: number; checked_out_to: string; checked_out_at: string | null })
  | {
      type: 'below_minimum'; key: string; product_id: string; name: string; stock: number; min_stock: number;
      location_id: string; location_name: string; spare: SpareHint[]; on_shopping_list: boolean; planned: boolean;
      bin_id: string | null; bin_code: string | null; bin_name: string | null;
    }
  | (BinFields & { type: 'expiring'; key: string; item_id: string; item_name: string; quantity: number; expiry_date: string; days_left: number; expired: boolean })
  | (BinFields & {
      type: 'reminder'; key: string; message: string; target_location_id: string; target_area_id: string | null;
      target_location_name: string; target_area_name: string;
    });

export type MoveRow =
  | (BinFields & { type: 'away'; key: string; overdue: boolean; back_by: string | null })
  | (BinFields & { type: 'lent'; key: string; overdue: boolean; back_by: string | null; checked_out_to: string; checked_out_at: string | null })
  | (BinFields & { type: 'transit'; key: string; item_id: string; item_name: string; quantity: number | null; to_location_name: string; bring_to_location_id: string; overdue: false; back_by: null })
  | {
      type: 'checkout'; key: string; item_id: string; item_name: string; location_id: string; location_name: string;
      origin_bin_id: string; origin_bin_code: string; origin_bin_name: string; checked_out_by_name: string;
      checked_out_at: string; overdue: false; back_by: null; checkout: ItemCheckoutWithContext;
    };

export interface TripCard {
  location_id: string;
  location_name: string;
  count: number;
  in_transit: number;
  first_items: string[];
  source_location_ids: string[];
}

export interface ShoppingRow {
  location_id: string;
  location_name: string;
  count: number;
  first_items: string[];
}

export interface ActivityRow {
  id: string;
  kind: 'move' | 'stock' | 'edit';
  action: string;
  item_name: string;
  quantity_delta: number | null;
  detail: string | null;
  user_name: string;
  bin_id: string | null;
  bin_code: string | null;
  bin_name: string | null;
  location_id: string;
  location_name: string;
  created_at: string;
}

export interface DashboardSummary {
  scope: string | null;
  today: string;
  expiry_days: number;
  locations: SummaryTile[];
  organize: { count: number; by_location: { location_id: string; location_name: string; count: number }[] };
  attention: { total: number; rows: AttentionRow[] };
  trips: TripCard[];
  on_the_move: { total: number; rows: MoveRow[] };
  shopping: ShoppingRow[];
  activity: { filter: ActivityFilter; rows: ActivityRow[] };
}

/**
 * One request for every dashboard block. `scope` null = every location of the user.
 * Refreshes after changes, and when the window gets focus again.
 */
export function useDashboardSummary(scope: string | null, expiryDays: number, activity: ActivityFilter) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState(0);
  const eventKey = useRefreshOn(Events.BINS, Events.SHOPPING_LIST, Events.CHECKOUTS, Events.LOCATIONS, Events.AREAS);
  const seq = useRef(0);

  useEffect(() => {
    const bump = () => setFocusKey((k) => k + 1);
    const onVisible = () => { if (document.visibilityState === 'visible') bump(); };
    window.addEventListener('focus', bump);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', bump);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    const mine = ++seq.current;
    const params = new URLSearchParams({ expiry_days: String(expiryDays), activity });
    if (scope) params.set('location_id', scope);
    apiFetch<DashboardSummary>(`/api/dashboard/summary?${params.toString()}`)
      .then((data) => {
        if (mine !== seq.current) return;
        setSummary(data);
        setError(null);
        setIsLoading(false);
      })
      .catch((err) => {
        if (mine !== seq.current) return;
        setError(err instanceof Error ? err.message : 'Failed to load the dashboard');
        setIsLoading(false);
      });
  }, [scope, expiryDays, activity, eventKey, focusKey]);

  const refresh = useCallback(() => setFocusKey((k) => k + 1), []);
  return { summary, isLoading, error, refresh };
}
