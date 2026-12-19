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

async function setup() {
  const { token } = await createTestUser(app);
  const location = await createTestLocation(app, token);
  const bin = await createTestBin(app, token, location.id);
  const added = await request(app).post(`/api/bins/${bin.id}/items`).set(auth(token)).send({ items: [{ name: 'Rice', quantity: 2, kind: 'consumable' }] });
  return { token, bin, item: added.body.items[0] };
}

const events = async (binId: string) =>
  (await query<{ id: string }>('SELECT id FROM bin_item_events WHERE bin_id = $1', [binId])).rows;

describe('Delete vs Remove', () => {
  it('Remove keeps the history, Delete removes the item and its history', async () => {
    const { token, bin, item } = await setup();
    await request(app).post(`/api/bins/${bin.id}/items/${item.id}/use`).set(auth(token)).send({ amount: 1 });
    expect((await events(bin.id)).length).toBeGreaterThan(0);

    const removed = await request(app).post(`/api/bins/${bin.id}/items/${item.id}/remove`).set(auth(token));
    expect(removed.status).toBe(200);
    const kept = (await events(bin.id)).length;
    expect(kept).toBeGreaterThan(0);

    const other = await setup();
    await request(app).post(`/api/bins/${other.bin.id}/items/${other.item.id}/use`).set(auth(other.token)).send({ amount: 1 });
    const del = await request(app).delete(`/api/bins/${other.bin.id}/items/${other.item.id}`).set(auth(other.token));
    expect(del.status).toBe(200);
    expect(await events(other.bin.id)).toHaveLength(0);
    const rows = await query('SELECT id FROM bin_items WHERE id = $1', [other.item.id]);
    expect(rows.rows).toHaveLength(0);
  });
});
