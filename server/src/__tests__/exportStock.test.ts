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

describe('export and import of stock fields', () => {
  it('round-trips kind, quantity (including 0), category, unit, size and bin type', async () => {
    const { token } = await createTestUser(app);
    const source = await createTestLocation(app, token);
    const target = await createTestLocation(app, token);

    const type = (await request(app).post('/api/bin-types').set(auth(token)).send({ name: 'Export pantry', icon: 'Library', defaultItemKind: 'perishable' })).body;
    const cat = (await request(app).post('/api/categories').set(auth(token)).send({ name: 'Export food', color: '#112233' })).body;
    const unit = (await request(app).post('/api/units').set(auth(token)).send({ name: 'export-can', abbreviation: 'can' })).body;

    await request(app).post('/api/bins').set(auth(token)).send({
      locationId: source.id, name: 'Pantry', typeId: type.id,
      items: [
        { name: 'Tomatoes', quantity: 4, kind: 'perishable', categoryId: cat.id, unitId: unit.id },
        { name: 'Out of rice', quantity: 0, kind: 'consumable' },
        { name: 'Plain drill', kind: 'durable' },
      ],
    });

    const exported = await request(app).get(`/api/locations/${source.id}/export`).set(auth(token));
    expect(exported.status).toBe(200);
    const items = exported.body.bins[0].items;
    expect(items[0]).toEqual({ name: 'Tomatoes', quantity: 4, kind: 'perishable', category: 'Export food', unit: 'export-can' });
    expect(items[1]).toEqual({ name: 'Out of rice', quantity: 0, kind: 'consumable' });
    expect(items[2]).toBe('Plain drill');
    expect(exported.body.bins[0].type).toBe('Export pantry');
    expect(exported.body.lists.binTypes.find((t: { name: string }) => t.name === 'Export pantry').defaultItemKind).toBe('perishable');

    const imported = await request(app).post(`/api/locations/${target.id}/import`).set(auth(token)).send({ ...exported.body, mode: 'merge' });
    expect(imported.status).toBe(200);

    const list = await request(app).get(`/api/bins?location_id=${target.id}`).set(auth(token));
    const bin = list.body.results[0];
    expect(bin).toMatchObject({ name: 'Pantry', type_id: type.id, type_name: 'Export pantry' });
    expect(bin.items.map((i: { name: string; quantity: number; kind: string }) => [i.name, i.quantity, i.kind])).toEqual([
      ['Tomatoes', 4, 'perishable'],
      ['Out of rice', 0, 'consumable'],
      ['Plain drill', 1, 'durable'],
    ]);
    expect(bin.items[0]).toMatchObject({ category_id: cat.id, unit_id: unit.id });
    expect(bin.items[1].status).toBe('out_of_stock');
  });
});
