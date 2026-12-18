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

describe.each([
  ['categories', { name: 'Food', color: '#22AA55', icon: 'Apple' }],
  ['units', { name: 'tub', abbreviation: 'tub' }],
  ['bin-types', { name: 'Garage shelf', icon: 'Warehouse', defaultItemKind: 'durable' }],
])('/api/%s', (path, body) => {
  it('creates, lists, renames and deletes a row', async () => {
    const { token } = await createTestUser(app);
    await createTestLocation(app, token);

    const created = await request(app).post(`/api/${path}`).set(auth(token)).send(body);
    expect(created.status).toBe(201);
    expect(created.body.name).toBe(body.name);

    const list = await request(app).get(`/api/${path}`).set(auth(token));
    expect(list.body.results.map((r: { name: string }) => r.name)).toContain(body.name);

    const renamed = await request(app).put(`/api/${path}/${created.body.id}`).set(auth(token)).send({ name: 'Renamed' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.name).toBe('Renamed');

    const del = await request(app).delete(`/api/${path}/${created.body.id}`).set(auth(token));
    expect(del.status).toBe(200);
    const after = await request(app).get(`/api/${path}`).set(auth(token));
    expect(after.body.results.find((r: { id: string }) => r.id === created.body.id)).toBeUndefined();
  });

  it('rejects a duplicate name case-insensitively', async () => {
    const { token } = await createTestUser(app);
    await createTestLocation(app, token);
    await request(app).post(`/api/${path}`).set(auth(token)).send(body);
    const dup = await request(app).post(`/api/${path}`).set(auth(token)).send({ ...body, name: body.name.toUpperCase() });
    expect(dup.status).toBe(409);
  });

  it('requires a name and a login', async () => {
    const { token } = await createTestUser(app);
    await createTestLocation(app, token);
    expect((await request(app).post(`/api/${path}`).set(auth(token)).send({})).status).toBe(422);
    expect((await request(app).get(`/api/${path}`)).status).toBe(401);
  });
});

describe('category merge on delete', () => {
  it('moves items to the target category', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const a = (await request(app).post('/api/categories').set(auth(token)).send({ name: 'Snacks merge' })).body;
    const b = (await request(app).post('/api/categories').set(auth(token)).send({ name: 'Food merge' })).body;
    const bin = await createTestBin(app, token, location.id);
    await request(app).post(`/api/bins/${bin.id}/items`).set(auth(token)).send({ items: [{ name: 'Chips' }] });
    const { query } = await import('../db.js');
    await query('UPDATE bin_items SET category_id = $1', [a.id]);

    const del = await request(app).delete(`/api/categories/${a.id}?mergeInto=${b.id}`).set(auth(token));
    expect(del.body).toEqual({ success: true });
    const rows = await query<{ category_id: string }>('SELECT category_id FROM bin_items');
    expect(rows.rows[0].category_id).toBe(b.id);
  });
});
