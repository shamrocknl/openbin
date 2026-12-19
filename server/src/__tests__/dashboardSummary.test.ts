import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../index.js';
import { createTestArea, createTestBin, createTestLocation, createTestUser } from './helpers.js';

let app: Express;
beforeEach(() => {
  app = createApp();
});
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const iso = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

async function setup() {
  const { token } = await createTestUser(app);
  const home = await createTestLocation(app, token, 'Home');
  const zeeland = await createTestLocation(app, token, 'Zeeland');
  const add = async (bin: { id: string }, item: Record<string, unknown>) =>
    (await request(app).post(`/api/bins/${bin.id}/items`).set(auth(token)).send({ items: [item] })).body.items[0];
  const summary = async (qs = '') => (await request(app).get(`/api/dashboard/summary${qs}`).set(auth(token))).body;
  return { token, home, zeeland, add, summary };
}

describe('GET /api/dashboard/summary', () => {
  it('has one tile per location and every block, All locations by default', async () => {
    const { home, zeeland, summary } = await setup();
    const s = await summary();
    expect(s.scope).toBeNull();
    expect(s.locations.map((l: any) => l.name)).toEqual(['Home', 'Zeeland']);
    expect(s.locations.map((l: any) => l.id).sort()).toEqual([home.id, zeeland.id].sort());
    expect(s.attention).toEqual({ total: 0, rows: [] });
    expect(s.on_the_move.total).toBe(0);
    expect(s.trips).toEqual([]);
    expect(s.shopping).toHaveLength(2);
    expect(s.activity.rows).toEqual([]);
    expect(s.organize.count).toBe(0);
  });

  it('lists every attention row type: overdue first, then below minimum, expiring (soonest first), reminders', async () => {
    const { token, home, zeeland, add, summary } = await setup();
    // below minimum at Home with spare at Zeeland
    const pantry = await createTestBin(app, token, home.id, { name: 'Pantry' });
    const pasta = await add(pantry, { name: 'Pasta', quantity: 1, kind: 'consumable' });
    await request(app).put(`/api/bins/${pantry.id}/items/${pasta.id}`).set(auth(token)).send({ name: 'Pasta', minStock: 4 });
    const cabin = await createTestBin(app, token, zeeland.id, { name: 'Cabin shelf' });
    await add(cabin, { name: 'Pasta', quantity: 6, kind: 'consumable' });
    // expiring: later one added first
    await add(pantry, { name: 'Yoghurt', quantity: 1, kind: 'perishable', expiryDate: iso(9) });
    await add(pantry, { name: 'Milk', quantity: 1, kind: 'perishable', expiryDate: iso(2) });
    await add(pantry, { name: 'Jam', quantity: 1, kind: 'perishable', expiryDate: iso(40) }); // outside the window
    // overdue away
    const tent = await createTestBin(app, token, home.id, { name: 'Tent' });
    const move = await request(app).post(`/api/bins/${tent.id}/move`).set(auth(token)).send({ locationId: zeeland.id, mode: 'temporary', backBy: iso(-1) });
    expect(move.status).toBe(200);
    // overdue lent
    const drill = await createTestBin(app, token, home.id, { name: 'Drill box' });
    await request(app).post(`/api/bins/${drill.id}/lend`).set(auth(token)).send({ to: 'Piet', backBy: iso(-3) });
    // reminder due now (month of today, day 1), target Zeeland
    const month = new Date().getUTCMonth() + 1;
    const skis = await createTestBin(app, token, home.id, { name: 'Skis' });
    await request(app).put(`/api/bins/${skis.id}/season-reminder`).set(auth(token)).send({ message: 'Take to the chalet', month, day: 1, targetLocationId: zeeland.id });

    const s = await summary();
    expect(s.attention.rows.map((r: any) => r.type)).toEqual(['overdue_lent', 'overdue_away', 'below_minimum', 'expiring', 'expiring', 'reminder']);
    const rows = s.attention.rows;
    expect(rows[0]).toMatchObject({ bin_name: 'Drill box', overdue: true, days_overdue: 3, location_name: 'Home' });
    expect(rows[1]).toMatchObject({ bin_name: 'Tent', home_location_name: 'Home', location_name: 'Zeeland', days_overdue: 1 });
    expect(rows[2]).toMatchObject({ name: 'Pasta', stock: 1, min_stock: 4, location_name: 'Home', planned: false });
    expect(rows[2].spare).toHaveLength(1);
    expect(rows[2].spare[0]).toMatchObject({ location_name: 'Zeeland', spare: 6 });
    expect(rows[2].spare[0].item_id).toBeTruthy();
    expect(rows.slice(3, 5).map((r: any) => r.item_name)).toEqual(['Milk', 'Yoghurt']);
    expect(rows[5]).toMatchObject({ bin_name: 'Skis', message: 'Take to the chalet', target_location_name: 'Zeeland' });
    expect(s.attention.total).toBe(6);
    // every row carries a bin code and a location
    for (const r of rows.filter((x: any) => x.type !== 'below_minimum')) {
      expect(r.bin_code).toBeTruthy();
      expect(r.location_name).toBeTruthy();
    }
    // tiles
    const tile = (name: string) => s.locations.find((l: any) => l.name === name);
    expect(tile('Home')).toMatchObject({ needs_attention: 6, away: 1, below_minimum: 1, visiting: 0 });
    expect(tile('Zeeland')).toMatchObject({ visiting: 1, needs_attention: 3 }); // tent, pasta spare, reminder target
    expect(tile('Home').items).toBeGreaterThan(0);
  });

  it('honours the expiry window setting and reports expired items', async () => {
    const { token, home, add, summary } = await setup();
    const bin = await createTestBin(app, token, home.id);
    await add(bin, { name: 'Old', quantity: 1, kind: 'perishable', expiryDate: iso(-2) });
    await add(bin, { name: 'Soon', quantity: 1, kind: 'perishable', expiryDate: iso(20) });
    expect((await summary()).attention.rows.map((r: any) => r.item_name)).toEqual(['Old']);
    const wide = await summary('?expiry_days=30');
    expect(wide.attention.rows.map((r: any) => r.item_name)).toEqual(['Old', 'Soon']);
    expect(wide.attention.rows[0]).toMatchObject({ expired: true, days_left: -2 });
    expect(wide.expiry_days).toBe(30);
  });

  it('returns the total of all rows so the client can show the first five and Show all', async () => {
    const { token, home, add, summary } = await setup();
    const bin = await createTestBin(app, token, home.id);
    for (let i = 0; i < 7; i++) await add(bin, { name: `Item ${i}`, quantity: 1, kind: 'perishable', expiryDate: iso(i) });
    const s = await summary();
    expect(s.attention.total).toBe(7);
    expect(s.attention.rows).toHaveLength(7);
    expect(s.attention.rows.map((r: any) => r.item_name)).toEqual([0, 1, 2, 3, 4, 5, 6].map((i) => `Item ${i}`));
  });

  it('filters every block by the selected location (source, destination or home) and keeps the tiles', async () => {
    const { token, home, zeeland, add, summary } = await setup();
    const a = await createTestBin(app, token, home.id, { name: 'Home bin' });
    const b = await createTestBin(app, token, zeeland.id, { name: 'Chalet bin' });
    await add(a, { name: 'Home milk', quantity: 1, kind: 'perishable', expiryDate: iso(1) });
    await add(b, { name: 'Chalet milk', quantity: 1, kind: 'perishable', expiryDate: iso(1) });
    const tent = await createTestBin(app, token, home.id, { name: 'Tent' });
    await request(app).post(`/api/bins/${tent.id}/move`).set(auth(token)).send({ locationId: zeeland.id, mode: 'temporary', backBy: iso(5) });

    const z = await summary(`?location_id=${zeeland.id}`);
    expect(z.scope).toBe(zeeland.id);
    expect(z.locations).toHaveLength(2);
    expect(z.attention.rows.map((r: any) => r.item_name)).toEqual(['Chalet milk']);
    expect(z.on_the_move.rows.map((r: any) => r.bin_name)).toEqual(['Tent']); // there now
    expect(z.shopping.map((r: any) => r.location_name)).toEqual(['Zeeland']);
    const h = await summary(`?location_id=${home.id}`);
    expect(h.attention.rows.map((r: any) => r.item_name)).toEqual(['Home milk']);
    expect(h.on_the_move.rows.map((r: any) => r.bin_name)).toEqual(['Tent']); // home of the tent
  });

  it('lists what is on the move, overdue first, with transit and checked-out items', async () => {
    const { token, home, zeeland, add, summary } = await setup();
    const tent = await createTestBin(app, token, home.id, { name: 'Tent' });
    const camp = await createTestBin(app, token, home.id, { name: 'Camping' });
    const drill = await createTestBin(app, token, home.id, { name: 'Drill box' });
    const coat = await createTestBin(app, token, home.id, { name: 'Coats' });
    await request(app).post(`/api/bins/${tent.id}/move`).set(auth(token)).send({ locationId: zeeland.id, mode: 'temporary', backBy: iso(7) });
    await request(app).post(`/api/bins/${camp.id}/move`).set(auth(token)).send({ locationId: zeeland.id, mode: 'temporary', backBy: iso(-2) });
    await request(app).post(`/api/bins/${drill.id}/lend`).set(auth(token)).send({ to: 'Piet', backBy: iso(4) });
    const jacket = await add(coat, { name: 'Winter coat' });
    await request(app).put(`/api/bins/${coat.id}/items/${jacket.id}/bring`).set(auth(token)).send({ locationId: zeeland.id });
    const ladder = await add(coat, { name: 'Ladder' });
    await request(app).post(`/api/bins/${coat.id}/items/${ladder.id}/checkout`).set(auth(token));

    const s = await summary();
    expect(s.on_the_move.rows.map((r: any) => r.type)).toEqual(['away', 'lent', 'away', 'transit', 'checkout']);
    expect(s.on_the_move.rows[0]).toMatchObject({ bin_name: 'Camping', overdue: true, home_location_name: 'Home', location_name: 'Zeeland' });
    expect(s.on_the_move.rows[1]).toMatchObject({ bin_name: 'Drill box', checked_out_to: 'Piet', back_by: iso(4) });
    expect(s.on_the_move.rows[3]).toMatchObject({ item_name: 'Winter coat', location_name: 'Home', to_location_name: 'Zeeland' });
    expect(s.on_the_move.rows[4]).toMatchObject({ item_name: 'Ladder', checkout: { item_name: 'Ladder', origin_bin_id: coat.id } });
    // a trip to Zeeland shows the one that is already on its way
    expect(s.trips).toEqual([expect.objectContaining({ location_name: 'Zeeland', in_transit: 1 })]);
  });

  it('plans trips from restock shortages and counts items already on their way', async () => {
    const { token, home, zeeland, add, summary } = await setup();
    const pantry = await createTestBin(app, token, home.id, { name: 'Pantry' });
    const rice = await add(pantry, { name: 'Rice', quantity: 1, kind: 'consumable' });
    await request(app).put(`/api/bins/${pantry.id}/items/${rice.id}`).set(auth(token)).send({ name: 'Rice', minStock: 3 });
    const cabin = await createTestBin(app, token, zeeland.id, { name: 'Cabin' });
    const spare = await add(cabin, { name: 'Rice', quantity: 5, kind: 'consumable' });

    let s = await summary();
    expect(s.trips).toEqual([expect.objectContaining({ location_name: 'Home', count: 1, in_transit: 0, first_items: ['Rice'] })]);
    // Zeeland's point of view: the trip leaves from there too
    expect((await summary(`?location_id=${zeeland.id}`)).trips).toHaveLength(1);

    await request(app).put(`/api/bins/${cabin.id}/items/${spare.id}/bring`).set(auth(token)).send({ locationId: home.id });
    s = await summary();
    // the row stays until the item is in a bin, and is no longer a shortage to bring
    expect(s.attention.rows.find((r: any) => r.type === 'below_minimum')).toMatchObject({ planned: true });
    expect(s.trips).toEqual([expect.objectContaining({ location_name: 'Home', count: 0, in_transit: 1 })]);
    expect(s.on_the_move.rows.map((r: any) => r.type)).toEqual(['transit']);
  });

  it('counts only bins that hold items and have no area for the Organize banner', async () => {
    const { token, home, add, summary } = await setup();
    for (let i = 0; i < 12; i++) await createTestBin(app, token, home.id, { name: `Empty ${i}` });
    const area = await createTestArea(app, token, home.id, 'Garage');
    for (let i = 0; i < 3; i++) await add(await createTestBin(app, token, home.id, { name: `Full ${i}` }), { name: 'Thing' });
    const placed = await createTestBin(app, token, home.id, { name: 'Placed' });
    await add(placed, { name: 'Thing' });
    await request(app).put(`/api/bins/${placed.id}`).set(auth(token)).send({ areaId: area.id });
    const s = await summary();
    expect(s.organize.count).toBe(3);
    expect(s.organize.by_location).toEqual([{ location_id: home.id, location_name: 'Home', count: 3 }]);
  });

  it('hides plain bin edits from the default and Stock activity, and shows them under All', async () => {
    const { token, home, zeeland, add, summary } = await setup();
    const bin = await createTestBin(app, token, home.id, { name: 'Pantry' });
    const milk = await add(bin, { name: 'Milk', quantity: 3, kind: 'consumable' });
    await request(app).put(`/api/bins/${bin.id}`).set(auth(token)).send({ notes: 'changed' });
    await request(app).post(`/api/bins/${bin.id}/items/${milk.id}/use`).set(auth(token)).send({ amount: 1 });
    await request(app).post(`/api/bins/${bin.id}/move`).set(auth(token)).send({ locationId: zeeland.id, mode: 'temporary' });

    const moves = (await summary()).activity;
    expect(moves.filter).toBe('moves');
    expect(moves.rows.map((r: any) => r.action)).toEqual(['bin_moved']);
    expect(moves.rows[0]).toMatchObject({ bin_code: expect.any(String), location_name: 'Zeeland', kind: 'move' });
    const stock = (await summary('?activity=stock')).activity.rows.map((r: any) => r.action);
    expect(stock).toContain('used');
    expect(stock).not.toContain('bin_moved');
    expect(stock).not.toContain('bin_updated');
    const all = (await summary('?activity=all')).activity.rows.map((r: any) => r.action);
    expect(all).toContain('bin_updated');
    expect(all).toContain('bin_moved');
    expect((await request(app).get('/api/dashboard/summary?activity=nope').set(auth(token))).status).toBe(422);
  });

  it('shows one tile for a one-location user and never other people\'s locations', async () => {
    const mine = await setup();
    const other = await createTestUser(app);
    const secret = await createTestLocation(app, other.token, 'Secret');
    await createTestBin(app, other.token, secret.id, { name: 'Secret bin' });
    const s = await (async () => (await request(app).get('/api/dashboard/summary').set(auth(other.token))).body)();
    expect(s.locations.map((l: any) => l.name)).toEqual(['Secret']);
    const m = await mine.summary();
    expect(m.locations.map((l: any) => l.name)).toEqual(['Home', 'Zeeland']);
    expect((await request(app).get(`/api/dashboard/summary?location_id=${secret.id}`).set(auth(mine.token))).status).toBe(403);
    expect((await request(app).get('/api/dashboard/summary')).status).toBe(401);
  });

  it('lists shopping lists per location with the first item names', async () => {
    const { token, home, summary } = await setup();
    for (const name of ['Soap', 'Tape', 'Glue', 'Nails']) {
      await request(app).post(`/api/locations/${home.id}/shopping-list`).set(auth(token)).send({ name });
    }
    const s = await summary();
    const row = s.shopping.find((r: any) => r.location_name === 'Home');
    expect(row.count).toBe(4);
    expect(row.first_items).toHaveLength(3);
    expect(s.shopping.find((r: any) => r.location_name === 'Zeeland')).toMatchObject({ count: 0, first_items: [] });
  });
});

describe('needs_organizing bin filter (dashboard banner)', () => {
  it('lists the same bins the banner counts: with items and no area', async () => {
    const { token, home, add } = await setup();
    await createTestBin(app, token, home.id, { name: 'Empty' });
    const full = await createTestBin(app, token, home.id, { name: 'Full' });
    await add(full, { name: 'Thing' });
    const res = await request(app).get(`/api/bins?location_id=${home.id}&needs_organizing=true`).set(auth(token));
    expect(res.body.results.map((b: any) => b.name)).toEqual(['Full']);
  });
});

describe('tile count and filtered list use one rule', () => {
  it('the needs-attention count of a tile equals the rows shown when that location is selected', async () => {
    const { token, home, zeeland, add, summary } = await setup();
    const pantry = await createTestBin(app, token, zeeland.id, { name: 'Chalet pantry' });
    const pasta = await add(pantry, { name: 'Pasta', quantity: 1, kind: 'consumable' });
    await request(app).put(`/api/bins/${pantry.id}/items/${pasta.id}`).set(auth(token)).send({ name: 'Pasta', minStock: 4 });
    const shelf = await createTestBin(app, token, home.id, { name: 'Home shelf' });
    await add(shelf, { name: 'Pasta', quantity: 6, kind: 'consumable' });
    for (const loc of [home, zeeland]) {
      const all = await summary();
      const scoped = await summary(`?location_id=${loc.id}`);
      expect(all.locations.find((l: any) => l.id === loc.id).needs_attention).toBe(scoped.attention.total);
    }
    expect((await summary(`?location_id=${home.id}`)).attention.total).toBe(1);
  });
});
