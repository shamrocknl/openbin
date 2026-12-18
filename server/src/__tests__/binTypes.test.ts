import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../index.js';
import { createTestLocation, createTestUser } from './helpers.js';

let app: Express;

beforeEach(() => {
  app = createApp();
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function makeType(token: string, name: string, kind = 'perishable') {
  return (await request(app).post('/api/bin-types').set(auth(token)).send({ name, icon: 'Library', defaultItemKind: kind })).body;
}

describe('bin type on bins', () => {
  it('creates a bin with a type and no name, and returns the type fields', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const type = await makeType(token, 'Pantry shelf A');
    const res = await request(app).post('/api/bins').set(auth(token)).send({ locationId: location.id, name: '', typeId: type.id, items: ['Pasta'] });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: '', type_id: type.id, type_name: 'Pantry shelf A', type_icon: 'Library' });
    expect(res.body.items[0].kind).toBe('perishable');
  });

  it('sets, changes and clears the type; rejects unknown types', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const type = await makeType(token, 'Drawer A', 'durable');
    const bin = (await request(app).post('/api/bins').set(auth(token)).send({ locationId: location.id, name: 'Box' })).body;
    expect(bin.type_id).toBeNull();

    const set = await request(app).put(`/api/bins/${bin.id}`).set(auth(token)).send({ typeId: type.id });
    expect(set.body.type_name).toBe('Drawer A');
    expect((await request(app).put(`/api/bins/${bin.id}`).set(auth(token)).send({ typeId: 'nope' })).status).toBe(422);
    const cleared = await request(app).put(`/api/bins/${bin.id}`).set(auth(token)).send({ typeId: null });
    expect(cleared.body.type_id).toBeNull();
  });

  it('filters the list by type and by "no type"', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const type = await makeType(token, 'Samla A', 'durable');
    await request(app).post('/api/bins').set(auth(token)).send({ locationId: location.id, name: 'Typed', typeId: type.id });
    await request(app).post('/api/bins').set(auth(token)).send({ locationId: location.id, name: 'Plain' });

    const typed = await request(app).get(`/api/bins?location_id=${location.id}&types=${type.id}`).set(auth(token));
    expect(typed.body.results.map((b: { name: string }) => b.name)).toEqual(['Typed']);
    const none = await request(app).get(`/api/bins?location_id=${location.id}&types=__none__`).set(auth(token));
    expect(none.body.results.map((b: { name: string }) => b.name)).toEqual(['Plain']);
  });

  it('keeps the bin untyped when its type is deleted, and a bin with items cannot become inactive', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const type = await makeType(token, 'Gone type');
    const bin = (await request(app).post('/api/bins').set(auth(token)).send({ locationId: location.id, name: 'B', typeId: type.id, items: ['x'] })).body;
    await request(app).delete(`/api/bin-types/${type.id}`).set(auth(token));
    const after = await request(app).get(`/api/bins/${bin.id}`).set(auth(token));
    expect(after.body.type_id).toBeNull();
    const inactive = await request(app).put(`/api/bins/${bin.id}`).set(auth(token)).send({ status: 'inactive' });
    expect(inactive.status).toBe(422);
  });
});
