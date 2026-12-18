import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../index.js';
import { createTestBin, createTestLocation, createTestUser } from './helpers.js';

let app: Express;
beforeEach(() => {
  app = createApp();
});

describe('GET /api/items stock fields', () => {
  it('returns kind, expiry and minimum so the item panel can open from the list', async () => {
    const { token } = await createTestUser(app);
    const auth = { Authorization: `Bearer ${token}` };
    const location = await createTestLocation(app, token);
    const bin = await createTestBin(app, token, location.id);
    const added = await request(app)
      .post(`/api/bins/${bin.id}/items`)
      .set(auth)
      .send({ items: [{ name: 'Milk', quantity: 2, kind: 'perishable', expiryDate: '2030-01-05' }] });
    const item = added.body.items[0];
    await request(app).put(`/api/bins/${bin.id}/items/${item.id}`).set(auth).send({ name: 'Milk', minStock: 4 });

    const res = await request(app).get(`/api/items?location_id=${location.id}`).set(auth);
    expect(res.status).toBe(200);
    expect(res.body.results[0]).toMatchObject({ name: 'Milk', kind: 'perishable', expiry_date: '2030-01-05', min_stock: 4 });
  });
});
