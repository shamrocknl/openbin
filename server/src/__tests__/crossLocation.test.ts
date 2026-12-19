import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../index.js';
import { createTestBin, createTestLocation, createTestUser } from './helpers.js';

let app: Express;
beforeEach(() => {
  app = createApp();
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function setup() {
  const { token } = await createTestUser(app);
  const home = await createTestLocation(app, token, 'Home');
  const zeeland = await createTestLocation(app, token, 'Zeeland');
  const homeBin = await createTestBin(app, token, home.id, { name: 'Pantry' });
  const zBin = await createTestBin(app, token, zeeland.id, { name: 'Cupboard' });
  const add = async (bin: { id: string }, name: string, quantity: number, extra: Record<string, unknown> = {}) =>
    (await request(app).post(`/api/bins/${bin.id}/items`).set(auth(token)).send({ items: [{ name, quantity, kind: 'consumable', ...extra }] })).body.items[0];
  const setMin = (bin: { id: string }, item: { id: string; name: string }, minStock: number) =>
    request(app).put(`/api/bins/${bin.id}/items/${item.id}`).set(auth(token)).send({ name: item.name, minStock });
  const get = (url: string) => request(app).get(url).set(auth(token));
  return { token, home, zeeland, homeBin, zBin, add, setMin, get };
}

describe('products across locations', () => {
  it('shows a product per location with bins, total and minimum, and edits the minimum per location', async () => {
    const { token, home, zeeland, homeBin, zBin, add, setMin, get } = await setup();
    const rice = await add(homeBin, 'Rice', 2);
    await add(zBin, 'rice', 9);
    await setMin(homeBin, rice, 5);
    const overview = (await get(`/api/products/${(await get(`/api/bins/${homeBin.id}`)).body.items[0].product_id}/overview`)).body;
    const byLoc = Object.fromEntries(overview.locations.map((l: any) => [l.location_name, l]));
    expect(byLoc.Home).toMatchObject({ total: 2, min_stock: 5 });
    expect(byLoc.Zeeland).toMatchObject({ total: 9, min_stock: null });
    expect(byLoc.Zeeland.bins[0]).toMatchObject({ bin_name: 'Cupboard', quantity: 9 });

    const productId = overview.product_id;
    const put = await request(app).put(`/api/products/${productId}/minimum`).set(auth(token)).send({ locationId: zeeland.id, minStock: 4 });
    expect(put.status).toBe(200);
    const again = (await get(`/api/products/${productId}/overview`)).body;
    expect(again.locations.find((l: any) => l.location_id === zeeland.id).min_stock).toBe(4);
    expect(home.id).toBeTruthy();
  });

  it('hints at spare stock elsewhere on a shopping list entry', async () => {
    const { home, homeBin, zBin, add, setMin, get } = await setup();
    const rice = await add(homeBin, 'Rice', 1);
    await add(zBin, 'Rice', 8);
    await setMin(homeBin, rice, 4);
    const list = (await get(`/api/locations/${home.id}/shopping-list`)).body.results;
    expect(list[0].spare_elsewhere).toEqual([expect.objectContaining({ location_name: 'Zeeland', spare: 8, bin_name: 'Cupboard' })]);
  });
});

describe('bring next trip and the trip page', () => {
  it('lists restock candidates, planned items and owned items, and ticking moves the item', async () => {
    const { token, home, zeeland, homeBin, zBin, add, setMin, get } = await setup();
    const rice = await add(homeBin, 'Rice', 1);
    await add(zBin, 'Rice', 8);
    await setMin(homeBin, rice, 4);
    const jacket = await add(zBin, 'Jacket', 1, { kind: 'durable', ownerUserId: (await get('/api/auth/me')).body.id, size: '152' });

    const bring = await request(app).put(`/api/bins/${zBin.id}/items/${jacket.id}/bring`).set(auth(token)).send({ locationId: home.id });
    expect(bring.status).toBe(200);

    const trip = (await get(`/api/locations/${home.id}/trip`)).body;
    expect(trip.restock).toEqual([expect.objectContaining({ name: 'Rice', needed: 3 })]);
    expect(trip.bring).toEqual([expect.objectContaining({ name: 'Jacket', bin_name: 'Cupboard', bin_code: zBin.short_code })]);
    expect(trip.owned.map((i: any) => i.name)).toContain('Jacket');

    // Ticking = moving the item into a bin at the destination; the plan clears itself
    const moved = await request(app).post(`/api/bins/${zBin.id}/items/${jacket.id}/move`).set(auth(token)).send({ toBinId: homeBin.id });
    expect(moved.status).toBe(200);
    expect((await get(`/api/locations/${home.id}/trip`)).body.bring).toHaveLength(0);
    expect((await get(`/api/bins/${homeBin.id}`)).body.items.find((i: any) => i.name === 'Jacket').bring_to_location_id).toBeNull();
    expect(zeeland.id).toBeTruthy();
  });

  it('refuses a plan for the location the item is already at', async () => {
    const { token, zeeland, zBin, add } = await setup();
    const item = await add(zBin, 'Towel', 1, { kind: 'durable' });
    const res = await request(app).put(`/api/bins/${zBin.id}/items/${item.id}/bring`).set(auth(token)).send({ locationId: zeeland.id });
    expect(res.status).toBe(422);
  });
});

describe('in transit and owners without an account', () => {
  it('shows an item marked "bring next trip" as in transit, with the bin it still sits in, until it is put in a bin', async () => {
    const { token, home, zeeland, homeBin, zBin, add, get } = await setup();
    const jacket = await add(zBin, 'Jacket', 1, { kind: 'durable' });
    expect((await get('/api/search?q=Jacket')).body.items[0]).toMatchObject({ in_transit: false, short_code: zBin.short_code, expiry_date: null });

    await request(app).put(`/api/bins/${zBin.id}/items/${jacket.id}/bring`).set(auth(token)).send({ locationId: home.id });
    const hit = (await get('/api/search?q=Jacket')).body.items[0];
    expect(hit).toMatchObject({ in_transit: true, bring_to_location_name: 'Home', bin_name: 'Cupboard', location_name: 'Zeeland' });

    await request(app).post(`/api/bins/${zBin.id}/items/${jacket.id}/move`).set(auth(token)).send({ toBinId: homeBin.id });
    expect((await get('/api/search?q=Jacket')).body.items[0]).toMatchObject({ in_transit: false, bin_name: 'Pantry', location_name: 'Home' });
    expect(zeeland.id).toBeTruthy();
  });

  it('keeps an owner that has no account, groups the trip list by that name, and one owner at a time', async () => {
    const { token, home, zBin, add, get } = await setup();
    const coat = await add(zBin, 'Coat', 1, { kind: 'durable', size: '128' });
    const put = (body: Record<string, unknown>) =>
      request(app).put(`/api/bins/${zBin.id}/items/${coat.id}`).set(auth(token)).send({ name: 'Coat', ...body });

    const named = await put({ ownerName: '  Emma ' });
    expect(named.status).toBe(200);
    expect(named.body).toMatchObject({ owner_name: 'Emma', owner_user_id: null });
    expect((await get(`/api/bins/${zBin.id}`)).body.items[0]).toMatchObject({ owner_name: 'Emma' });
    expect((await get(`/api/locations/${home.id}/trip`)).body.owned).toEqual([expect.objectContaining({ name: 'Coat', owner_name: 'Emma', owner_user_id: null })]);

    // Picking an account owner replaces the name
    const me = (await get('/api/auth/me')).body.id;
    const account = await put({ ownerUserId: me });
    expect(account.body).toMatchObject({ owner_user_id: me, owner_name: null });

    // Editing other fields keeps the name
    await put({ ownerName: 'Emma' });
    const renamed = await put({ size: '134' });
    expect(renamed.body).toMatchObject({ owner_name: 'Emma', size: '134' });

    // Saving the whole item list of the bin (as the bin form does) does not lose the name
    const rewritten = await request(app).put(`/api/bins/${zBin.id}`).set(auth(token)).send({ items: [{ id: coat.id, name: 'Coat' }] });
    expect(rewritten.status).toBe(200);
    expect((await get(`/api/bins/${zBin.id}`)).body.items[0]).toMatchObject({ owner_name: 'Emma' });

    expect((await put({ ownerName: 'x'.repeat(61) })).status).toBe(422);
    const cleared = await put({ ownerName: null });
    expect(cleared.body.owner_name).toBeNull();
  });
});
