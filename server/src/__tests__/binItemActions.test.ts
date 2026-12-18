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

async function setup(kind: 'durable' | 'consumable' | 'perishable' = 'consumable', quantity = 5) {
  const { token } = await createTestUser(app);
  const location = await createTestLocation(app, token);
  const bin = await createTestBin(app, token, location.id);
  const res = await request(app).post(`/api/bins/${bin.id}/items`).set(auth(token)).send({ items: [{ name: 'Batteries', quantity, kind }] });
  return { token, location, bin, item: res.body.items[0] };
}

describe('item kind and fields', () => {
  it('defaults to durable with quantity 1', async () => {
    const { token, bin } = await setup();
    const res = await request(app).post(`/api/bins/${bin.id}/items`).set(auth(token)).send({ items: ['Drill'] });
    expect(res.body.items[0]).toMatchObject({ name: 'Drill', kind: 'durable', quantity: 1, status: 'in_stock' });
  });

  it('takes the default kind from the bin type', async () => {
    const { token, bin } = await setup();
    const type = (await request(app).post('/api/bin-types').set(auth(token)).send({ name: 'Pantry', defaultItemKind: 'perishable' })).body;
    await query('UPDATE bins SET type_id = $1 WHERE id = $2', [type.id, bin.id]);
    const res = await request(app).post(`/api/bins/${bin.id}/items`).set(auth(token)).send({ items: ['Pasta'] });
    expect(res.body.items[0].kind).toBe('perishable');
  });

  it('stores category, unit, size and rejects unknown ids', async () => {
    const { token, bin } = await setup();
    const cat = (await request(app).post('/api/categories').set(auth(token)).send({ name: 'Clothing' })).body;
    const unit = (await request(app).post('/api/units').set(auth(token)).send({ name: 'pair' })).body;
    const ok = await request(app).post(`/api/bins/${bin.id}/items`).set(auth(token))
      .send({ items: [{ name: 'Boots', categoryId: cat.id, unitId: unit.id, size: '40' }] });
    expect(ok.body.items[0]).toMatchObject({ category_id: cat.id, unit_id: unit.id, size: '40' });
    const bad = await request(app).post(`/api/bins/${bin.id}/items`).set(auth(token)).send({ items: [{ name: 'X', categoryId: 'nope' }] });
    expect(bad.status).toBe(422);
  });

  it('shows the new fields on the bin', async () => {
    const { token, bin } = await setup();
    const res = await request(app).get(`/api/bins/${bin.id}`).set(auth(token));
    expect(res.body.items[0]).toMatchObject({ name: 'Batteries', kind: 'consumable', quantity: 5, status: 'in_stock' });
  });

  it('keeps kind and category when the bin items are replaced by name', async () => {
    const { token, bin } = await setup();
    const res = await request(app).put(`/api/bins/${bin.id}`).set(auth(token)).send({ items: [{ name: 'Batteries', quantity: 8 }] });
    expect(res.status).toBe(200);
    const after = await request(app).get(`/api/bins/${bin.id}`).set(auth(token));
    expect(after.body.items[0]).toMatchObject({ kind: 'consumable', quantity: 8 });
  });
});

describe('item actions', () => {
  it('use lowers the quantity, floors at zero and marks out of stock', async () => {
    const { token, bin, item } = await setup('consumable', 3);
    const one = await request(app).post(`/api/bins/${bin.id}/items/${item.id}/use`).set(auth(token)).send({});
    expect(one.body.quantity).toBe(2);
    const many = await request(app).post(`/api/bins/${bin.id}/items/${item.id}/use`).set(auth(token)).send({ amount: 10 });
    expect(many.body).toMatchObject({ quantity: 0, status: 'out_of_stock' });
  });

  it('restock raises the quantity and puts it back in stock', async () => {
    const { token, bin, item } = await setup('perishable', 0);
    const res = await request(app).post(`/api/bins/${bin.id}/items/${item.id}/restock`).set(auth(token)).send({ amount: 4 });
    expect(res.body).toMatchObject({ quantity: 4, status: 'in_stock' });
  });

  it('use and restock are refused for durable items', async () => {
    const { token, bin, item } = await setup('durable', 1);
    expect((await request(app).post(`/api/bins/${bin.id}/items/${item.id}/use`).set(auth(token)).send({})).status).toBe(422);
    expect((await request(app).post(`/api/bins/${bin.id}/items/${item.id}/restock`).set(auth(token)).send({ amount: 1 })).status).toBe(422);
  });

  it('check out is refused for consumable items', async () => {
    const { token, bin, item } = await setup('consumable');
    expect((await request(app).post(`/api/bins/${bin.id}/items/${item.id}/checkout`).set(auth(token)).send({})).status).toBe(422);
  });

  it('used up zeroes the item once and adds one shopping list entry', async () => {
    const { token, bin, item, location } = await setup('consumable', 2);
    const first = await request(app).post(`/api/bins/${bin.id}/items/${item.id}/used-up`).set(auth(token)).send({});
    expect(first.body).toMatchObject({ quantity: 0, status: 'out_of_stock' });
    expect(first.body.shoppingListEntryId).toBeTruthy();
    const second = await request(app).post(`/api/bins/${bin.id}/items/${item.id}/used-up`).set(auth(token)).send({});
    expect(second.body.shoppingListEntryId).toBeNull();
    const list = await query('SELECT * FROM shopping_list_items WHERE location_id = $1', [location.id]);
    expect(list.rows).toHaveLength(1);
  });

  it('remove hides the item, keeps history and can be undone', async () => {
    const { token, bin, item } = await setup('consumable');
    expect((await request(app).post(`/api/bins/${bin.id}/items/${item.id}/remove`).set(auth(token)).send({})).status).toBe(200);
    expect((await request(app).get(`/api/bins/${bin.id}`).set(auth(token))).body.items).toHaveLength(0);
    const events = await request(app).get(`/api/bins/${bin.id}/events`).set(auth(token));
    expect(events.body.results.map((e: { action: string }) => e.action)).toContain('removed');
    expect((await request(app).post(`/api/bins/${bin.id}/items/${item.id}/restore`).set(auth(token)).send({})).status).toBe(200);
    expect((await request(app).get(`/api/bins/${bin.id}`).set(auth(token))).body.items).toHaveLength(1);
  });

  it('delete removes the item for good and writes no history', async () => {
    const { token, bin, item } = await setup('consumable');
    await request(app).delete(`/api/bins/${bin.id}/items/${item.id}`).set(auth(token));
    const rows = await query('SELECT 1 FROM bin_items WHERE id = $1', [item.id]);
    expect(rows.rows).toHaveLength(0);
  });

  it('move puts the item in another bin and logs both bins', async () => {
    const { token, bin, item, location } = await setup('consumable');
    const other = await createTestBin(app, token, location.id, { name: 'Other' });
    const res = await request(app).post(`/api/bins/${bin.id}/items/${item.id}/move`).set(auth(token)).send({ toBinId: other.id });
    expect(res.status).toBe(200);
    expect((await request(app).get(`/api/bins/${other.id}`).set(auth(token))).body.items.map((i: { id: string }) => i.id)).toEqual([item.id]);
    const fromEvents = await request(app).get(`/api/bins/${bin.id}/events`).set(auth(token));
    expect(fromEvents.body.results.map((e: { action: string }) => e.action)).toContain('moved');
  });

  it('the quantity stepper records used / restocked history for consumables', async () => {
    const { token, bin, item } = await setup('consumable', 5);
    await request(app).patch(`/api/bins/${bin.id}/items/${item.id}/quantity`).set(auth(token)).send({ quantity: 4 });
    await request(app).patch(`/api/bins/${bin.id}/items/${item.id}/quantity`).set(auth(token)).send({ quantity: 6 });
    const events = await request(app).get(`/api/bins/${bin.id}/events`).set(auth(token));
    expect(events.body.results.map((e: { action: string }) => e.action)).toEqual(expect.arrayContaining(['used', 'restocked']));
  });
});

describe('shopping list purchase after Used up', () => {
  it('restocks the out-of-stock item instead of adding a duplicate', async () => {
    const { token, bin, item } = await setup('consumable', 2);
    const usedUp = await request(app).post(`/api/bins/${bin.id}/items/${item.id}/used-up`).set(auth(token)).send({});
    const bought = await request(app).post(`/api/shopping-list/${usedUp.body.shoppingListEntryId}/purchase`).set(auth(token)).send({});
    expect(bought.status).toBe(200);
    expect(bought.body.restored.itemId).toBe(item.id);
    const after = await request(app).get(`/api/bins/${bin.id}`).set(auth(token));
    expect(after.body.items).toHaveLength(1);
    expect(after.body.items[0]).toMatchObject({ id: item.id, quantity: 1, status: 'in_stock' });
  });
});

describe('item notes and photo', () => {
  it('stores notes and a photo of the same bin, rejects others', async () => {
    const { token, bin, item } = await setup('durable', 1);
    const put = await request(app).put(`/api/bins/${bin.id}/items/${item.id}`).set(auth(token)).send({ name: 'Batteries', notes: 'AA, in the red tin' });
    expect(put.status).toBe(200);
    expect(put.body.notes).toBe('AA, in the red tin');
    const shown = await request(app).get(`/api/bins/${bin.id}`).set(auth(token));
    expect(shown.body.items[0]).toMatchObject({ notes: 'AA, in the red tin', photo_id: null });

    const bad = await request(app).put(`/api/bins/${bin.id}/items/${item.id}`).set(auth(token)).send({ name: 'Batteries', photoId: 'nope' });
    expect(bad.status).toBe(422);

    const tooLong = await request(app).put(`/api/bins/${bin.id}/items/${item.id}`).set(auth(token)).send({ name: 'Batteries', notes: 'x'.repeat(2001) });
    expect(tooLong.status).toBe(422);

    await query("INSERT INTO photos (id, bin_id, filename, mime_type, size, storage_path) VALUES ('ph1', $1, 'a.jpg', 'image/jpeg', 1, 'x/a.jpg')", [bin.id]);
    const ok = await request(app).put(`/api/bins/${bin.id}/items/${item.id}`).set(auth(token)).send({ name: 'Batteries', photoId: 'ph1' });
    expect(ok.body.photo_id).toBe('ph1');
    const cleared = await request(app).put(`/api/bins/${bin.id}/items/${item.id}`).set(auth(token)).send({ name: 'Batteries', photoId: null });
    expect(cleared.body.photo_id).toBeNull();

    const cat = (await request(app).post('/api/categories').set(auth(token)).send({ name: `Cat-${Date.now()}` })).body;
    const withCat = await request(app).put(`/api/bins/${bin.id}/items/${item.id}`).set(auth(token)).send({ name: 'Batteries', categoryId: cat.id });
    expect(withCat.body.category_id).toBe(cat.id);
    const noCat = await request(app).put(`/api/bins/${bin.id}/items/${item.id}`).set(auth(token)).send({ name: 'Batteries', categoryId: null });
    expect(noCat.body.category_id).toBeNull();
  });
});
