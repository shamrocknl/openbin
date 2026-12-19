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

describe('GET /api/search', () => {
  it('finds items and bins at every location with bin, area and home', async () => {
    const { token } = await createTestUser(app);
    const home = await createTestLocation(app, token, 'Home');
    const zeeland = await createTestLocation(app, token, 'Zeeland');
    const garage = await createTestArea(app, token, home.id, 'Garage');
    const living = await createTestArea(app, token, home.id, 'Living room');
    const xmas = await createTestBin(app, token, home.id, { name: 'Christmas bin' });
    await request(app).put(`/api/bins/${xmas.id}`).set(auth(token)).send({ areaId: garage.id });
    await request(app).post(`/api/bins/${xmas.id}/items`).set(auth(token)).send({ items: [{ name: 'Christmas lights' }] });
    const chalet = await createTestBin(app, token, zeeland.id, { name: 'Chalet box' });
    await request(app).post(`/api/bins/${chalet.id}/items`).set(auth(token)).send({ items: [{ name: 'Christmas lights' }] });

    let res = await request(app).get('/api/search?q=Christmas lights').set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: any) => i.location_name).sort()).toEqual(['Home', 'Zeeland']);
    expect(res.body.items.find((i: any) => i.location_name === 'Home').place).toBe('in Garage');

    // Away from home: "in Living room (home: Garage)"
    await request(app).post(`/api/bins/${xmas.id}/move`).set(auth(token)).send({ locationId: home.id, areaId: living.id, mode: 'temporary' });
    res = await request(app).get('/api/search?q=Christmas lights').set(auth(token));
    expect(res.body.items.find((i: any) => i.bin_name === 'Christmas bin').place).toBe('in Living room (home: Garage)');
    const bins = await request(app).get('/api/search?q=Christmas bin').set(auth(token));
    expect(bins.body.bins[0]).toMatchObject({ bin_name: 'Christmas bin', place: 'in Living room (home: Garage)' });
  });

  it('marks an item as in transit when it is planned for another location', async () => {
    const { token } = await createTestUser(app);
    const home = await createTestLocation(app, token, 'Home');
    const zeeland = await createTestLocation(app, token, 'Zeeland');
    const bin = await createTestBin(app, token, home.id, { name: 'Coats' });
    const added = await request(app).post(`/api/bins/${bin.id}/items`).set(auth(token)).send({ items: [{ name: 'Winter coat' }] });
    await request(app).put(`/api/bins/${bin.id}/items/${added.body.items[0].id}/bring`).set(auth(token)).send({ locationId: zeeland.id });
    const res = await request(app).get('/api/search?q=Winter coat').set(auth(token));
    expect(res.body.items[0]).toMatchObject({ in_transit: true, bring_to_location_name: 'Zeeland' });
  });

  it('does not show other people\'s locations and needs a query', async () => {
    const a = await createTestUser(app);
    const b = await createTestUser(app);
    const loc = await createTestLocation(app, a.token, 'Secret');
    const bin = await createTestBin(app, a.token, loc.id, { name: 'Secret box' });
    await request(app).post(`/api/bins/${bin.id}/items`).set(auth(a.token)).send({ items: [{ name: 'Secret thing' }] });
    expect((await request(app).get('/api/search?q=Secret').set(auth(b.token))).body.items).toHaveLength(0);
    expect((await request(app).get('/api/search').set(auth(a.token))).status).toBe(422);
  });
});
