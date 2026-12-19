import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { query } from '../db.js';
import { createApp } from '../index.js';
import { createTestArea, createTestBin, createTestLocation, createTestUser } from './helpers.js';

let app: Express;
beforeEach(() => {
  app = createApp();
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function twoLocations() {
  const { token } = await createTestUser(app);
  const home = await createTestLocation(app, token, 'Home');
  const zeeland = await createTestLocation(app, token, 'Zeeland');
  const area = await createTestArea(app, token, home.id, 'Pantry');
  const bin = await createTestBin(app, token, home.id, { name: 'Pasta box' });
  await request(app).put(`/api/bins/${bin.id}`).set(auth(token)).send({ areaId: area.id });
  const move = (id: string, body: Record<string, unknown>) => request(app).post(`/api/bins/${id}/move`).set(auth(token)).send(body);
  return { token, home, zeeland, area, bin, move };
}

describe('moving bins between locations', () => {
  it('a temporary move remembers home and a return goes back to the same area', async () => {
    const { home, zeeland, area, bin, move, token } = await twoLocations();
    const out = await move(bin.id, { locationId: zeeland.id, mode: 'temporary', backBy: '2027-01-05' });
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({
      location_id: zeeland.id, home_location_id: home.id, home_location_name: 'Home',
      home_area_id: area.id, home_area_name: 'Pantry', back_by_date: '2027-01-05',
    });

    const back = await move(bin.id, { mode: 'home' });
    expect(back.status).toBe(200);
    expect(back.body).toMatchObject({ location_id: home.id, area_id: area.id, home_location_id: null, back_by_date: null });

    const events = await query<{ detail: string }>("SELECT detail FROM bin_item_events WHERE bin_id = $1 AND action = 'bin_moved' ORDER BY created_at", [bin.id]);
    expect(events.rows).toHaveLength(2);
    expect(events.rows[0].detail).toContain('Home → Zeeland (temporarily, back by 2027-01-05)');
    expect(events.rows[1].detail).toContain('returned home');
    expect(token).toBeTruthy();
  });

  it('a second temporary move keeps the original home', async () => {
    const { home, zeeland, area, bin, move, token } = await twoLocations();
    const third = await createTestLocation(app, token, 'Boat');
    await move(bin.id, { locationId: zeeland.id, mode: 'temporary' });
    const res = await move(bin.id, { locationId: third.id, mode: 'temporary' });
    expect(res.body.home_location_id).toBe(home.id);
    const ret = await move(bin.id, { locationId: home.id, areaId: area.id, mode: 'temporary' });
    expect(ret.body).toMatchObject({ location_id: home.id, home_location_id: null });
  });

  it('a permanent move makes the target the new home', async () => {
    const { zeeland, bin, move } = await twoLocations();
    const res = await move(bin.id, { locationId: zeeland.id, mode: 'permanent' });
    expect(res.body).toMatchObject({ location_id: zeeland.id, home_location_id: null });
    expect((await move(bin.id, { mode: 'home' })).status).toBe(422);
  });

  it('stock counts at the current location while a bin is away', async () => {
    const { token, home, zeeland, bin, move } = await twoLocations();
    await request(app).post(`/api/bins/${bin.id}/items`).set(auth(token)).send({ items: [{ name: 'Pasta', quantity: 5, kind: 'consumable' }] });
    const item = (await request(app).get(`/api/bins/${bin.id}`).set(auth(token))).body.items[0];
    await request(app).put(`/api/bins/${bin.id}/items/${item.id}`).set(auth(token)).send({ name: 'Pasta', minStock: 3 });
    expect((await request(app).get(`/api/locations/${home.id}/shopping-list`).set(auth(token))).body.results).toHaveLength(0);
    await move(bin.id, { locationId: zeeland.id, mode: 'temporary' });
    const list = (await request(app).get(`/api/locations/${home.id}/shopping-list`).set(auth(token))).body.results;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'Pasta' });
  });

  it('lists away and visiting bins', async () => {
    const { home, zeeland, bin, move, token } = await twoLocations();
    await move(bin.id, { locationId: zeeland.id, mode: 'temporary' });
    const away = await request(app).get(`/api/bins/away?location_id=${home.id}`).set(auth(token));
    expect(away.body.results.map((b: any) => b.direction)).toEqual(['away']);
    const visiting = await request(app).get(`/api/bins/away?location_id=${zeeland.id}`).set(auth(token));
    expect(visiting.body.results.map((b: any) => b.direction)).toEqual(['visiting']);
  });

  it('bulk move and bulk return home, capped at 25', async () => {
    const { home, zeeland, bin, token } = await twoLocations();
    const other = await createTestBin(app, token, home.id, { name: 'Soup' });
    const moved = await request(app).post('/api/bins/bulk-move').set(auth(token)).send({ ids: [bin.id, other.id], locationId: zeeland.id, mode: 'temporary' });
    expect(moved.body.count).toBe(2);
    const back = await request(app).post('/api/bins/bulk-move').set(auth(token)).send({ ids: [bin.id, other.id], mode: 'home' });
    expect(back.body.count).toBe(2);
    const many = await request(app).post('/api/bins/bulk-move').set(auth(token)).send({ ids: Array.from({ length: 26 }, (_, i) => `x${i}`), mode: 'home' });
    expect(many.status).toBe(422);
  });

  it('refuses a move into a location the user is not a member of', async () => {
    const { bin, move } = await twoLocations();
    const stranger = await createTestUser(app);
    const theirs = await createTestLocation(app, stranger.token, 'Theirs');
    expect((await move(bin.id, { locationId: theirs.id })).status).toBe(403);
  });
});

describe('moving a bin to another area of the same location', () => {
  it('a temporary move keeps the home area, and going back ends it', async () => {
    const { token, home, area, bin, move } = await twoLocations();
    const living = await createTestArea(app, token, home.id, 'Living room');
    const out = await move(bin.id, { locationId: home.id, areaId: living.id, mode: 'temporary' });
    expect(out.body).toMatchObject({ area_id: living.id, home_location_id: home.id, home_area_id: area.id });
    const back = await move(bin.id, { mode: 'home' });
    expect(back.body).toMatchObject({ area_id: area.id, home_location_id: null });
    const again = await move(bin.id, { locationId: home.id, areaId: living.id, mode: 'temporary' });
    const home2 = await move(bin.id, { locationId: home.id, areaId: area.id, mode: 'temporary' });
    expect(again.status).toBe(200);
    expect(home2.body.home_location_id).toBeNull();
  });
});

describe('returning home to a place without an area', () => {
  it('works within the same location', async () => {
    const { token, home, bin, move } = await twoLocations();
    await request(app).put(`/api/bins/${bin.id}`).set(auth(token)).send({ areaId: null });
    const living = await createTestArea(app, token, home.id, 'Living room');
    await move(bin.id, { locationId: home.id, areaId: living.id, mode: 'temporary' });
    const back = await move(bin.id, { mode: 'home' });
    expect(back.status).toBe(200);
    expect(back.body).toMatchObject({ area_id: null, home_location_id: null });
  });
});

describe('undoing a permanent move to another area of the same location', () => {
  it('goes back to the previous area, also to no area', async () => {
    const { token, home, area, bin, move } = await twoLocations();
    const living = await createTestArea(app, token, home.id, 'Living room');
    const there = await move(bin.id, { locationId: home.id, areaId: living.id, mode: 'permanent' });
    expect(there.body).toMatchObject({ area_id: living.id, home_location_id: null });
    const undo = await move(bin.id, { locationId: home.id, areaId: area.id, mode: 'permanent' });
    expect(undo.status).toBe(200);
    expect(undo.body).toMatchObject({ area_id: area.id });

    await request(app).put(`/api/bins/${bin.id}`).set(auth(token)).send({ areaId: null });
    await move(bin.id, { locationId: home.id, areaId: living.id, mode: 'permanent' });
    const undoNone = await move(bin.id, { locationId: home.id, mode: 'permanent' });
    expect(undoNone.status).toBe(200);
    expect(undoNone.body).toMatchObject({ area_id: null });
  });
});
