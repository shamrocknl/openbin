import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../index.js';
import { createTestArea, createTestLocation, createTestUser } from './helpers.js';

let app: Express;

beforeEach(() => {
  app = createApp();
});

async function createChild(token: string, locationId: string, name: string, parentId: string) {
  const res = await request(app)
    .post(`/api/locations/${locationId}/areas`)
    .set('Authorization', `Bearer ${token}`)
    .send({ name, parent_id: parentId });
  expect(res.status).toBe(201);
  return res.body as { id: string; parent_id: string | null };
}

function put(token: string, locationId: string, areaId: string, body: Record<string, unknown>) {
  return request(app)
    .put(`/api/locations/${locationId}/areas/${areaId}`)
    .set('Authorization', `Bearer ${token}`)
    .send(body);
}

describe('move area (PUT parent_id)', () => {
  it('moves an area under a new parent', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const home = await createTestArea(app, token, location.id, 'Oosterhout');
    const attic = await createTestArea(app, token, location.id, 'Attic');

    const res = await put(token, location.id, attic.id, { parent_id: home.id });
    expect(res.status).toBe(200);
    expect(res.body.parent_id).toBe(home.id);
    expect(res.body.name).toBe('Attic');
  });

  it('moves an area to the root with parent_id null', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const home = await createTestArea(app, token, location.id, 'Home');
    const shed = await createChild(token, location.id, 'Shed', home.id);

    const res = await put(token, location.id, shed.id, { parent_id: null });
    expect(res.status).toBe(200);
    expect(res.body.parent_id).toBeNull();
  });

  it('keeps the parent when only renaming', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const home = await createTestArea(app, token, location.id, 'Home');
    const shed = await createChild(token, location.id, 'Shed', home.id);

    const res = await put(token, location.id, shed.id, { name: 'Garden shed' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Garden shed');
    expect(res.body.parent_id).toBe(home.id);
  });

  it('rejects moving an area into itself', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const home = await createTestArea(app, token, location.id, 'Home');

    const res = await put(token, location.id, home.id, { parent_id: home.id });
    expect(res.status).toBe(422);
  });

  it('rejects moving an area into its own descendant', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const home = await createTestArea(app, token, location.id, 'Home');
    const attic = await createChild(token, location.id, 'Attic', home.id);
    const corner = await createChild(token, location.id, 'Corner', attic.id);

    const res = await put(token, location.id, home.id, { parent_id: corner.id });
    expect(res.status).toBe(422);
  });

  it('rejects a duplicate name at the destination', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const home = await createTestArea(app, token, location.id, 'Home');
    await createChild(token, location.id, 'Shed', home.id);
    const otherShed = await createTestArea(app, token, location.id, 'Shed');

    const res = await put(token, location.id, otherShed.id, { parent_id: home.id });
    expect(res.status).toBe(409);
  });

  it('rejects moves that exceed the max depth', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    // Chain of 8 levels
    let parent: { id: string } = await createTestArea(app, token, location.id, 'L1');
    for (let i = 2; i <= 8; i++) {
      parent = await createChild(token, location.id, `L${i}`, parent.id);
    }
    // Separate subtree of height 3
    const top = await createTestArea(app, token, location.id, 'T1');
    const mid = await createChild(token, location.id, 'T2', top.id);
    await createChild(token, location.id, 'T3', mid.id);

    const res = await put(token, location.id, top.id, { parent_id: parent.id });
    expect(res.status).toBe(422);
  });

  it('rejects a parent from another location', async () => {
    const { token } = await createTestUser(app);
    const loc1 = await createTestLocation(app, token);
    const loc2 = await createTestLocation(app, token);
    const foreign = await createTestArea(app, token, loc1.id, 'Foreign');
    const local = await createTestArea(app, token, loc2.id, 'Local');

    const res = await put(token, loc2.id, local.id, { parent_id: foreign.id });
    expect(res.status).toBe(422);
  });

  it('requires name or parent_id', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const home = await createTestArea(app, token, location.id, 'Home');

    const res = await put(token, location.id, home.id, {});
    expect(res.status).toBe(422);
  });
});
