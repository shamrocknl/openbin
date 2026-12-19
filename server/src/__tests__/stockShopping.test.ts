import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { query } from '../db.js';
import { createApp } from '../index.js';
import { createTestBin, createTestLocation, createTestUser } from './helpers.js';

let app: Express;
beforeEach(() => {
  app = createApp();
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function pantry() {
  const { token } = await createTestUser(app);
  const location = await createTestLocation(app, token);
  const shelf1 = await createTestBin(app, token, location.id);
  const shelf3 = await createTestBin(app, token, location.id);
  const add = async (bin: { id: string }, name: string, quantity: number, kind = 'perishable') =>
    (await request(app).post(`/api/bins/${bin.id}/items`).set(auth(token)).send({ items: [{ name, quantity, kind }] })).body.items[0];
  const list = async () => (await request(app).get(`/api/locations/${location.id}/shopping-list`).set(auth(token))).body.results as Array<Record<string, any>>;
  const setMin = (bin: { id: string }, item: { id: string; name: string }, minStock: number | null) =>
    request(app).put(`/api/bins/${bin.id}/items/${item.id}`).set(auth(token)).send({ name: item.name, minStock });
  return { token, location, shelf1, shelf3, add, list, setMin };
}

describe('minimum stock and the automatic shopping list', () => {
  it('adds up the same product over bins and lists the missing amount once', async () => {
    const { shelf1, shelf3, add, list, setMin } = await pantry();
    const a = await add(shelf1, 'Pasta', 2);
    await add(shelf3, ' pasta ', 1);
    expect((await setMin(shelf1, a, 10)).status).toBe(200);
    const entries = await list();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ name: 'Pasta', amount_needed: 7, source: 'automatic' });
    expect(entries[0].target_bin_name).toBeTruthy();
    expect(await list()).toHaveLength(1);
  });

  it('removes the entry when stock reaches the minimum and ignores durable items', async () => {
    const { token, shelf1, add, list, setMin } = await pantry();
    const a = await add(shelf1, 'Rice', 1);
    await setMin(shelf1, a, 3);
    expect((await list())[0].amount_needed).toBe(2);
    await request(app).post(`/api/bins/${shelf1.id}/items/${a.id}/restock`).set(auth(token)).send({ amount: 2 });
    expect(await list()).toHaveLength(0);
    const tool = await add(shelf1, 'Hammer', 1, 'durable');
    expect((await setMin(shelf1, tool, 5)).status).toBe(422);
    expect((await list()).filter((e) => e.name === 'Hammer')).toHaveLength(0);
  });

  it('uses the automatic entry for a used-up product with a minimum, and a used_up entry without', async () => {
    const { token, shelf1, add, list, setMin } = await pantry();
    const milk = await add(shelf1, 'Milk', 2, 'consumable');
    await setMin(shelf1, milk, 2);
    const used = await request(app).post(`/api/bins/${shelf1.id}/items/${milk.id}/used-up`).set(auth(token));
    expect(used.status).toBe(200);
    let entries = await list();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ source: 'automatic', amount_needed: 2 });

    const salt = await add(shelf1, 'Salt', 1, 'consumable');
    await request(app).post(`/api/bins/${shelf1.id}/items/${salt.id}/used-up`).set(auth(token));
    entries = await list();
    expect(entries.find((e) => e.name === 'Salt')).toMatchObject({ source: 'used_up', amount_needed: 1 });
  });

  it('relinks a renamed item to the product of its new name', async () => {
    const { token, shelf1, shelf3, add, list, setMin } = await pantry();
    const a = await add(shelf1, 'Beans', 4);
    const b = await add(shelf3, 'Beans', 3);
    await setMin(shelf1, a, 6);
    expect(await list()).toHaveLength(0);
    await request(app).put(`/api/bins/${shelf3.id}/items/${b.id}`).set(auth(token)).send({ name: 'Peas' });
    const entries = await list();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ name: 'Beans', amount_needed: 2 });
  });

  it('does not count stock in inactive bins', async () => {
    const { shelf1, shelf3, add, list, setMin } = await pantry();
    const a = await add(shelf1, 'Lentils', 4);
    await add(shelf3, 'Lentils', 3);
    await setMin(shelf1, a, 6);
    expect(await list()).toHaveLength(0);
    await query("UPDATE bins SET status = 'inactive' WHERE id = $1", [shelf3.id]);
    const entries = await list();
    expect(entries[0]).toMatchObject({ name: 'Lentils', amount_needed: 2 });
  });
});

describe('purchase with amount, bin and expiry', () => {
  it('restocks the chosen bin, sets the expiry and leaves the rest on the list', async () => {
    const { token, shelf1, shelf3, add, list, setMin } = await pantry();
    const a = await add(shelf1, 'Soup', 1);
    await setMin(shelf1, a, 6);
    const [entry] = await list();
    expect(entry.amount_needed).toBe(5);

    const res = await request(app).post(`/api/shopping-list/${entry.id}/purchase`).set(auth(token)).send({ amount: 3, binId: shelf3.id, expiryDate: '2027-05-01' });
    expect(res.status).toBe(200);
    expect(res.body.restored.binId).toBe(shelf3.id);

    const bin = (await request(app).get(`/api/bins/${shelf3.id}`).set(auth(token))).body;
    expect(bin.items[0]).toMatchObject({ name: 'Soup', quantity: 3, kind: 'perishable', expiry_date: '2027-05-01' });
    const rest = await list();
    expect(rest).toHaveLength(1);
    expect(rest[0].amount_needed).toBe(2);

    const events = (await request(app).get(`/api/bins/${shelf3.id}/events`).set(auth(token))).body.results;
    expect(events[0]).toMatchObject({ item_name: 'Soup', detail: 'bought' });
  });

  it('restocks an existing item and rejects an inactive or foreign bin', async () => {
    const { token, shelf1, add, list, setMin } = await pantry();
    const other = await createTestUser(app);
    const otherLocation = await createTestLocation(app, other.token);
    const foreign = await createTestBin(app, other.token, otherLocation.id);
    const a = await add(shelf1, 'Tea', 1);
    await setMin(shelf1, a, 4);
    const [entry] = await list();

    const bad = await request(app).post(`/api/shopping-list/${entry.id}/purchase`).set(auth(token)).send({ binId: foreign.id });
    expect(bad.status).toBe(422);

    await query("UPDATE bins SET status = 'inactive' WHERE id = $1", [shelf1.id]);
    const inactive = await request(app).post(`/api/shopping-list/${entry.id}/purchase`).set(auth(token)).send({ binId: shelf1.id });
    expect(inactive.status).toBe(422);
    await query("UPDATE bins SET status = 'active' WHERE id = $1", [shelf1.id]);

    const ok = await request(app).post(`/api/shopping-list/${entry.id}/purchase`).set(auth(token)).send({});
    expect(ok.status).toBe(200);
    const bin = (await request(app).get(`/api/bins/${shelf1.id}`).set(auth(token))).body;
    expect(bin.items[0].quantity).toBe(4);
    expect(await list()).toHaveLength(0);
  });
});

describe('expiry dates', () => {
  it('stores a valid date on perishables only and rejects bad dates', async () => {
    const { token, shelf1, add } = await pantry();
    const jam = await add(shelf1, 'Jam', 1);
    const put = (body: Record<string, unknown>) => request(app).put(`/api/bins/${shelf1.id}/items/${jam.id}`).set(auth(token)).send({ name: 'Jam', ...body });
    expect((await put({ expiryDate: '2027-01-31' })).body.expiry_date).toBe('2027-01-31');
    expect((await put({ expiryDate: '2027-02-30' })).status).toBe(422);
    expect((await put({ expiryDate: '31-01-2027' })).status).toBe(422);
    expect((await put({ kind: 'durable' })).body.expiry_date).toBeNull();
    expect((await put({ kind: 'perishable', expiryDate: '2027-03-01' })).body.expiry_date).toBe('2027-03-01');
    expect((await put({ expiryDate: null })).body.expiry_date).toBeNull();
  });

  it('shows the minimum and product stock for the panel', async () => {
    const { token, location, shelf1, add, setMin } = await pantry();
    const a = await add(shelf1, 'Oil', 2, 'consumable');
    await setMin(shelf1, a, 5);
    const shown = (await request(app).get(`/api/bins/${shelf1.id}`).set(auth(token))).body.items[0];
    expect(shown.min_stock).toBe(5);
    expect(shown.product_id).toBeTruthy();
    const stock = await request(app).get(`/api/products/${shown.product_id}/stock?location_id=${location.id}`).set(auth(token));
    expect(stock.body).toMatchObject({ total: 2, min_stock: 5 });
  });
});

describe('manual shopping entry linked to an item', () => {
  it('keeps the product and the bin of the chosen item', async () => {
    const { token, location, shelf1, add, list } = await pantry();
    const jam = await add(shelf1, 'Jam', 1);
    const res = await request(app)
      .post(`/api/locations/${location.id}/shopping-list`)
      .set(auth(token))
      .send({ name: jam.name, originBinId: shelf1.id });
    expect(res.status).toBe(201);
    const entries = await list();
    expect(entries[0].product_id).toBeTruthy();
    expect(entries[0]).toMatchObject({ name: 'Jam', target_bin_id: shelf1.id, origin_bin_id: shelf1.id });
    // The item in the bin is linked to the same product.
    const items = (await request(app).get(`/api/items?location_id=${location.id}&q=Jam`).set(auth(token))).body.results;
    expect(items[0].product_id).toBe(entries[0].product_id);
  });
});

describe('minimums at two locations', () => {
  it('stores the minimum of the item\'s own location and of another location independently', async () => {
    const { token, location, shelf1, add } = await pantry();
    const second = await createTestLocation(app, token, 'Chalet');
    const cabin = await createTestBin(app, token, second.id);
    const home = await add(shelf1, 'Pasta', 2);
    await request(app).post(`/api/bins/${cabin.id}/items`).set(auth(token)).send({ items: [{ name: 'Pasta', quantity: 1, kind: 'perishable' }] });
    await request(app).get(`/api/locations/${location.id}/shopping-list`).set(auth(token)); // links items to their product
    const productId = (await request(app).get(`/api/bins/${shelf1.id}`).set(auth(token))).body.items[0].product_id as string;
    expect(productId).toBeTruthy();
    // The panel's one Save: the other location first, then the item (own location)
    expect((await request(app).put(`/api/products/${productId}/minimum`).set(auth(token)).send({ locationId: second.id, minStock: 3 })).status).toBe(200);
    expect((await request(app).put(`/api/bins/${shelf1.id}/items/${home.id}`).set(auth(token)).send({ name: 'Pasta', minStock: 5 })).status).toBe(200);
    const overview = (await request(app).get(`/api/products/${productId}/overview`).set(auth(token))).body;
    const min = (id: string) => overview.locations.find((l: any) => l.location_id === id).min_stock;
    expect(min(location.id)).toBe(5);
    expect(min(second.id)).toBe(3);
  });
});

describe('deleting the last bin of a product', () => {
  async function minimumRows(token: string) {
    return (await request(app).get('/api/dashboard/summary').set(auth(token))).body.attention.rows.filter((r: any) => r.type === 'below_minimum');
  }

  it('leaves no below-minimum ghost once the bin is deleted permanently, and keeps the product while the bin is in the trash', async () => {
    const { token, shelf1, add, setMin } = await pantry();
    const rice = await add(shelf1, 'Rice', 1);
    await setMin(shelf1, rice, 4);
    expect(await minimumRows(token)).toHaveLength(1);

    // In the trash the bin can come back: product and minimum stay
    expect((await request(app).delete(`/api/bins/${shelf1.id}`).set(auth(token))).status).toBe(200);
    expect((await query("SELECT id FROM products WHERE name_key = 'rice'")).rows).toHaveLength(1);

    expect((await request(app).delete(`/api/bins/${shelf1.id}/permanent`).set(auth(token))).status).toBe(200);
    expect((await query("SELECT id FROM products WHERE name_key = 'rice'")).rows).toHaveLength(0);
    expect((await query("SELECT lm.product_id FROM location_minimums lm JOIN products p ON p.id = lm.product_id WHERE p.name_key = 'rice'")).rows).toHaveLength(0);
    expect((await query("SELECT id FROM shopping_list_items WHERE source = 'automatic'")).rows).toHaveLength(0);
    expect(await minimumRows(token)).toHaveLength(0);
  });

  it('keeps the product when another bin still holds it', async () => {
    const { token, shelf1, shelf3, add, setMin } = await pantry();
    const a = await add(shelf1, 'Rice', 1);
    await add(shelf3, 'rice', 2);
    await setMin(shelf1, a, 6);
    await request(app).delete(`/api/bins/${shelf1.id}`).set(auth(token));
    await request(app).delete(`/api/bins/${shelf1.id}/permanent`).set(auth(token));
    expect((await query("SELECT id FROM products WHERE name_key = 'rice'")).rows).toHaveLength(1);
    expect((await query("SELECT lm.min_stock FROM location_minimums lm JOIN products p ON p.id = lm.product_id WHERE p.name_key = 'rice'")).rows).toHaveLength(1);
  });

  it('ignores a ghost minimum on the dashboard even before any cleanup ran', async () => {
    const { token, shelf1, add, setMin } = await pantry();
    const rice = await add(shelf1, 'Rice', 1);
    await setMin(shelf1, rice, 4);
    await query("UPDATE bin_items SET deleted_at = '2026-12-01 10:00:00'");
    expect(await minimumRows(token)).toHaveLength(0);
  });
});
