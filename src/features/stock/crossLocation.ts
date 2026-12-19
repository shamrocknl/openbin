import { apiFetch } from '@/lib/api';
import { Events, notify } from '@/lib/eventBus';

export interface ProductLocationRow {
  location_id: string;
  location_name: string;
  total: number;
  min_stock: number | null;
  bins: { bin_id: string; bin_name: string; item_id: string; quantity: number }[];
}

export interface SpareElsewhere {
  location_id: string;
  location_name: string;
  spare: number;
  bin_id: string | null;
  bin_name: string | null;
}

export interface TripData {
  location_id: string;
  restock: { product_id: string; name: string; needed: number; stock: number; min_stock: number; spare: SpareElsewhere[] }[];
  bring: { item_id: string; name: string; quantity: number | null; bin_id: string; bin_name: string; bin_code?: string; location_id: string; location_name: string }[];
  owned: { item_id: string; name: string; quantity: number | null; size: string | null; owner_user_id: string; owner_name: string; bin_id: string; bin_name: string; bin_code?: string; tags: string[]; location_id: string; location_name: string }[];
}

export function fetchProductOverview(productId: string): Promise<{ product_id: string; name: string; locations: ProductLocationRow[] }> {
  return apiFetch(`/api/products/${productId}/overview`);
}

export async function setProductMinimum(productId: string, locationId: string, minStock: number | null): Promise<void> {
  await apiFetch(`/api/products/${productId}/minimum`, { method: 'PUT', body: { locationId, minStock } });
  notify(Events.BINS);
}

/** Plan to bring an item to a location on the next trip (null clears the plan). */
export async function setBringToLocation(binId: string, itemId: string, locationId: string | null): Promise<void> {
  await apiFetch(`/api/bins/${binId}/items/${itemId}/bring`, { method: 'PUT', body: { locationId } });
  notify(Events.BINS);
}

export function fetchTrip(locationId: string): Promise<TripData> {
  return apiFetch(`/api/locations/${locationId}/trip`);
}
