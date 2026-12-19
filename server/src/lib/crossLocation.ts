import { query } from '../db.js';
import { getMinimum, linkUnlinkedItems, productStock } from './products.js';

export interface SpareElsewhere {
  location_id: string;
  location_name: string;
  spare: number;
  bin_id: string | null;
  bin_name: string | null;
  /** The item to bring (the one with the largest quantity there). */
  item_id: string | null;
}

async function memberLocations(userId: string): Promise<Array<{ id: string; name: string }>> {
  const r = await query<{ id: string; name: string }>(
    'SELECT l.id, l.name FROM locations l JOIN location_members lm ON lm.location_id = l.id WHERE lm.user_id = $1 ORDER BY l.name',
    [userId],
  );
  return r.rows;
}

/** Visible bins holding this product at a location, biggest quantity first. */
async function binsWithProduct(productId: string, locationId: string) {
  const r = await query<{ bin_id: string; bin_name: string; item_id: string; quantity: number | null }>(
    `SELECT b.id AS bin_id, b.name AS bin_name, bi.id AS item_id, bi.quantity
     FROM bin_items bi JOIN bins b ON b.id = bi.bin_id
     WHERE bi.product_id = $1 AND b.location_id = $2 AND b.deleted_at IS NULL AND bi.deleted_at IS NULL
     ORDER BY bi.quantity DESC, b.name`,
    [productId, locationId],
  );
  return r.rows;
}

/** A product everywhere: per location the bins, total stock and minimum. */
export async function productOverview(productId: string, userId: string) {
  const out = [];
  for (const loc of await memberLocations(userId)) {
    await linkUnlinkedItems(loc.id);
    const bins = await binsWithProduct(productId, loc.id);
    const minimum = await getMinimum(productId, loc.id);
    if (bins.length === 0 && minimum === null) continue;
    out.push({
      location_id: loc.id,
      location_name: loc.name,
      total: await productStock(productId, loc.id),
      min_stock: minimum,
      bins: bins.map((b) => ({ bin_id: b.bin_id, bin_name: b.bin_name, item_id: b.item_id, quantity: Number(b.quantity ?? 0) })),
    });
  }
  return out;
}

/** Stock above the minimum at the user's other locations (the whole stock when there is no minimum). */
export async function spareElsewhere(productId: string, locationId: string, userId: string): Promise<SpareElsewhere[]> {
  const spares: SpareElsewhere[] = [];
  for (const loc of await memberLocations(userId)) {
    if (loc.id === locationId) continue;
    await linkUnlinkedItems(loc.id);
    const total = await productStock(productId, loc.id);
    const spare = total - ((await getMinimum(productId, loc.id)) ?? 0);
    if (spare <= 0) continue;
    const top = (await binsWithProduct(productId, loc.id))[0];
    spares.push({ location_id: loc.id, location_name: loc.name, spare, bin_id: top?.bin_id ?? null, bin_name: top?.bin_name ?? null, item_id: top?.item_id ?? null });
  }
  return spares;
}
