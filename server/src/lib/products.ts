import { generateUuid, query } from '../db.js';

type QueryFn = <T = any>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;

/** Key that links items of the same name: trimmed, case-insensitive. */
export function productKey(name: string): string {
  return name.trim().toLowerCase();
}

/** Find or create the product for an item name. */
export async function ensureProduct(
  name: string,
  defaults: { categoryId?: string | null; unitId?: string | null } = {},
  q: QueryFn = query,
): Promise<string> {
  const key = productKey(name);
  const found = await q<{ id: string }>('SELECT id FROM products WHERE name_key = $1', [key]);
  if (found.rows[0]) return found.rows[0].id;
  const id = generateUuid();
  await q(
    'INSERT INTO products (id, name, name_key, category_id, default_unit_id) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (name_key) DO NOTHING',
    [id, name.trim(), key, defaults.categoryId ?? null, defaults.unitId ?? null],
  );
  const again = await q<{ id: string }>('SELECT id FROM products WHERE name_key = $1', [key]);
  return again.rows[0].id;
}

/** Give every item of this location that has no product yet (new or renamed) its product. */
export async function linkUnlinkedItems(locationId: string, q: QueryFn = query): Promise<void> {
  const rows = await q<{ id: string; name: string; category_id: string | null; unit_id: string | null }>(
    `SELECT bi.id, bi.name, bi.category_id, bi.unit_id
     FROM bin_items bi JOIN bins b ON b.id = bi.bin_id
     WHERE b.location_id = $1 AND bi.product_id IS NULL AND bi.deleted_at IS NULL`,
    [locationId],
  );
  for (const r of rows.rows) {
    if (!productKey(r.name)) continue;
    const productId = await ensureProduct(r.name, { categoryId: r.category_id, unitId: r.unit_id }, q);
    await q('UPDATE bin_items SET product_id = $1 WHERE id = $2', [productId, r.id]);
  }
}

const STOCKED_ITEMS = `
  FROM bin_items bi JOIN bins b ON b.id = bi.bin_id
  WHERE bi.product_id = $1 AND b.location_id = $2 AND b.deleted_at IS NULL
    AND COALESCE(b.status, 'active') = 'active' AND bi.deleted_at IS NULL`;

/** Items counted for stock: consumable and perishable ones in active bins of the location. */
export async function productStock(productId: string, locationId: string, q: QueryFn = query): Promise<number> {
  const r = await q<{ total: number | string | null }>(
    `SELECT COALESCE(SUM(bi.quantity), 0) AS total ${STOCKED_ITEMS} AND bi.kind IN ('consumable', 'perishable')`,
    [productId, locationId],
  );
  return Number(r.rows[0]?.total ?? 0);
}

export async function getMinimum(productId: string, locationId: string, q: QueryFn = query): Promise<number | null> {
  const r = await q<{ min_stock: number }>('SELECT min_stock FROM location_minimums WHERE product_id = $1 AND location_id = $2', [productId, locationId]);
  return r.rows[0] ? Number(r.rows[0].min_stock) : null;
}

/** Set (or with null / 0 remove) the minimum of a product at a location. */
export async function setMinimum(productId: string, locationId: string, minStock: number | null, q: QueryFn = query): Promise<void> {
  if (minStock === null || minStock <= 0) {
    await q('DELETE FROM location_minimums WHERE product_id = $1 AND location_id = $2', [productId, locationId]);
    return;
  }
  await q(
    `INSERT INTO location_minimums (product_id, location_id, min_stock) VALUES ($1, $2, $3)
     ON CONFLICT (product_id, location_id) DO UPDATE SET min_stock = excluded.min_stock`,
    [productId, locationId, minStock],
  );
}

/**
 * Bring the automatic shopping list entry of one product in step with its stock:
 * below the minimum there is exactly one entry for the missing amount; otherwise none.
 * Returns the entry id, or null when there is none.
 */
export async function syncProductShopping(locationId: string, productId: string, userId: string | null = null, q: QueryFn = query): Promise<string | null> {
  const min = await getMinimum(productId, locationId, q);
  const existing = await q<{ id: string }>(
    "SELECT id FROM shopping_list_items WHERE location_id = $1 AND product_id = $2 AND source = 'automatic'",
    [locationId, productId],
  );
  const entryId = existing.rows[0]?.id ?? null;
  const drop = async () => {
    if (entryId) await q('DELETE FROM shopping_list_items WHERE id = $1', [entryId]);
    return null;
  };
  if (min === null) return drop();

  const stock = await productStock(productId, locationId, q);
  if (stock >= min) return drop();

  // The bin it goes back to: where the product was last touched.
  const target = await q<{ bin_id: string }>(
    `SELECT bi.bin_id ${STOCKED_ITEMS} ORDER BY bi.updated_at DESC LIMIT 1`,
    [productId, locationId],
  );
  // No stock here at all (e.g. the bin that held it is away): the entry has no target bin and
  // the buyer picks one when purchasing. Only products with a home bin here still count.
  const targetBinId = target.rows[0]?.bin_id ?? null;
  if (!targetBinId) {
    const known = await q('SELECT 1 FROM bin_items bi JOIN bins b ON b.id = bi.bin_id WHERE bi.product_id = $1 AND b.home_location_id = $2 AND b.deleted_at IS NULL AND bi.deleted_at IS NULL', [productId, locationId]);
    if (known.rows.length === 0) return drop();
  }

  const product = await q<{ name: string }>('SELECT name FROM products WHERE id = $1', [productId]);
  const needed = min - stock;
  if (entryId) {
    await q('UPDATE shopping_list_items SET amount_needed = $1, target_bin_id = $2, name = $3 WHERE id = $4', [needed, targetBinId, product.rows[0].name, entryId]);
    return entryId;
  }
  const id = generateUuid();
  await q(
    `INSERT INTO shopping_list_items (id, location_id, name, origin_bin_id, product_id, amount_needed, target_bin_id, source, created_by, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'automatic', $8, $9)`,
    [id, locationId, product.rows[0].name, targetBinId, productId, needed, targetBinId, userId, new Date().toISOString()],
  );
  return id;
}

/** Re-sync every product that has a minimum at this location (and drop stale automatic entries). */
export async function syncLocationShopping(locationId: string, userId: string | null = null, q: QueryFn = query): Promise<void> {
  await linkUnlinkedItems(locationId, q);
  const ids = await q<{ product_id: string }>(
    `SELECT product_id FROM location_minimums WHERE location_id = $1
     UNION SELECT product_id FROM shopping_list_items WHERE location_id = $1 AND source = 'automatic' AND product_id IS NOT NULL`,
    [locationId],
  );
  for (const r of ids.rows) await syncProductShopping(locationId, r.product_id, userId, q);
}


/**
 * Products that no live item points to any more and that no manual shopping entry needs.
 * Items in the trash still count (the bin can come back); removed items and permanently deleted bins do not.
 */
export const ORPHAN_PRODUCTS_SQL = `
  SELECT p.id FROM products p
  WHERE NOT EXISTS (SELECT 1 FROM bin_items bi WHERE bi.product_id = p.id AND bi.deleted_at IS NULL)
    AND NOT EXISTS (SELECT 1 FROM shopping_list_items s WHERE s.product_id = p.id AND s.source <> 'automatic')`;

/**
 * Remove the products that have no items left, with their minimums and automatic shopping entries,
 * so a deleted last bin leaves no "below minimum" ghost behind. Returns how many products went.
 */
export async function pruneOrphanProducts(q: QueryFn = query): Promise<number> {
  const orphans = await q<{ id: string }>(ORPHAN_PRODUCTS_SQL);
  if (orphans.rows.length === 0) return 0;
  for (const { id } of orphans.rows) {
    await q("DELETE FROM shopping_list_items WHERE product_id = $1 AND source = 'automatic'", [id]);
    await q('DELETE FROM location_minimums WHERE product_id = $1', [id]);
    // Removed (not deleted) items may still carry the id; they are relinked by name if restored
    await q('UPDATE bin_items SET product_id = NULL WHERE product_id = $1', [id]);
    await q('DELETE FROM products WHERE id = $1', [id]);
  }
  return orphans.rows.length;
}

/** True when at least one live item (any location) is linked to the product. */
export async function productHasItems(productId: string, q: QueryFn = query): Promise<boolean> {
  const r = await q('SELECT 1 FROM bin_items WHERE product_id = $1 AND deleted_at IS NULL LIMIT 1', [productId]);
  return r.rows.length > 0;
}
