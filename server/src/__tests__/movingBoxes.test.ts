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

describe('bin status (active / inactive)', () => {
  it('defaults to active and can be toggled', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const bin = await createTestBin(app, token, location.id);

    const get = await request(app).get(`/api/bins/${bin.id}`).set('Authorization', `Bearer ${token}`);
    expect(get.body.status).toBe('active');

    const put = await request(app)
      .put(`/api/bins/${bin.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'inactive' });
    expect(put.status).toBe(200);
    expect(put.body.status).toBe('inactive');
  });

  it('rejects an invalid status', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const bin = await createTestBin(app, token, location.id);

    const res = await request(app)
      .put(`/api/bins/${bin.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'folded' });
    expect(res.status).toBe(422);
  });

  it('filters the bin list by status', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const active = await createTestBin(app, token, location.id, { name: 'Active box' });
    const inactive = await createTestBin(app, token, location.id, { name: 'Folded box' });
    await request(app).put(`/api/bins/${inactive.id}`).set('Authorization', `Bearer ${token}`).send({ status: 'inactive' });

    const list = (status?: string) =>
      request(app)
        .get(`/api/bins?location_id=${location.id}${status ? `&status=${status}` : ''}`)
        .set('Authorization', `Bearer ${token}`);

    const all = await list();
    expect(all.body.count).toBe(2);
    const onlyActive = await list('active');
    expect(onlyActive.body.results.map((b: { id: string }) => b.id)).toEqual([active.id]);
    const onlyInactive = await list('inactive');
    expect(onlyInactive.body.results.map((b: { id: string }) => b.id)).toEqual([inactive.id]);
  });

  it('can clear a display name back to blank', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const bin = await createTestBin(app, token, location.id, { name: 'Kitchen pans' });

    const res = await request(app)
      .put(`/api/bins/${bin.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: '' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('');
    expect(res.body.short_code).toBe(bin.short_code);
  });
});

describe('POST /api/bins/bulk-create', () => {
  it('creates N unnamed, inactive bins with unique 6-letter codes', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const area = await createTestArea(app, token, location.id, 'Storage');

    const res = await request(app)
      .post('/api/bins/bulk-create')
      .set('Authorization', `Bearer ${token}`)
      .send({ locationId: location.id, count: 12, areaId: area.id });

    expect(res.status).toBe(201);
    expect(res.body.count).toBe(12);
    const codes = res.body.results.map((b: { short_code: string }) => b.short_code);
    expect(new Set(codes).size).toBe(12);
    for (const b of res.body.results) {
      expect(b.short_code).toMatch(/^[A-Z]{6}$/);
      expect(b.name).toBe('');
      expect(b.status).toBe('inactive');
      expect(b.area_id).toBe(area.id);
    }
  });

  it('honours status: active', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const res = await request(app)
      .post('/api/bins/bulk-create')
      .set('Authorization', `Bearer ${token}`)
      .send({ locationId: location.id, count: 2, status: 'active' });
    expect(res.status).toBe(201);
    expect(res.body.results.every((b: { status: string }) => b.status === 'active')).toBe(true);
  });

  it('validates count', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    for (const count of [0, -1, 201, 1.5, 'abc']) {
      const res = await request(app)
        .post('/api/bins/bulk-create')
        .set('Authorization', `Bearer ${token}`)
        .send({ locationId: location.id, count });
      expect(res.status).toBe(422);
    }
  });

  it('rejects viewers', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const viewer = await createTestUser(app);
    await request(app)
      .post('/api/locations/join')
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ inviteCode: location.invite_code });
    await query(
      "UPDATE location_members SET role = 'viewer' WHERE location_id = $1 AND user_id = $2",
      [location.id, viewer.user.id],
    );

    const res = await request(app)
      .post('/api/bins/bulk-create')
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ locationId: location.id, count: 1 });
    expect(res.status).toBe(403);
  });
});

describe('POST /api/ai/summarize-bin', () => {
  it('returns an empty name for a bin without items', async () => {
    const { token } = await createTestUser(app);
    const res = await request(app)
      .post('/api/ai/summarize-bin')
      .set('Authorization', `Bearer ${token}`)
      .send({ items: [] });
    // Either AI is unconfigured for the test user (4xx) or it answers empty
    if (res.status === 200) {
      expect(res.body.name).toBe('');
    } else {
      expect(res.status).toBeGreaterThanOrEqual(400);
    }
  });

  it('rejects a non-array items field', async () => {
    const { token } = await createTestUser(app);
    const res = await request(app)
      .post('/api/ai/summarize-bin')
      .set('Authorization', `Bearer ${token}`)
      .send({ items: 'pans' });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});

describe('inactive bins must be empty', () => {
  it('rejects marking a bin with items inactive, and adding items to an inactive bin', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const bin = await createTestBin(app, token, location.id, { items: ['hammer'] });
    const auth = { Authorization: `Bearer ${token}` };

    const bad = await request(app).put(`/api/bins/${bin.id}`).set(auth).send({ status: 'inactive' });
    expect(bad.status).toBe(422);

    const ok = await request(app).put(`/api/bins/${bin.id}`).set(auth).send({ items: [], status: 'inactive' });
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('inactive');

    const add = await request(app).post(`/api/bins/${bin.id}/items`).set(auth).send({ items: ['nail'] });
    expect(add.status).toBe(422);
    const put = await request(app).put(`/api/bins/${bin.id}`).set(auth).send({ items: ['nail'] });
    expect(put.status).toBe(422);
  });

  it('caps bulk-create at 25', async () => {
    const { token } = await createTestUser(app);
    const location = await createTestLocation(app, token);
    const res = await request(app).post('/api/bins/bulk-create').set('Authorization', `Bearer ${token}`).send({ locationId: location.id, count: 26 });
    expect(res.status).toBe(422);
  });
});
