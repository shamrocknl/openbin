import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../index.js';
import { createTestBin, createTestLocation, createTestUser, TEST_PNG } from './helpers.js';

vi.mock('../lib/config.js', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../lib/config.js')>();
  return { ...mod, config: { ...mod.config, maxPhotosPerBin: 3 } };
});

let app: Express;

beforeEach(() => {
  app = createApp();
});

const upload = (token: string, binId: string, name = 'p.png') =>
  request(app).post(`/api/bins/${binId}/photos`).set('Authorization', `Bearer ${token}`).attach('photo', TEST_PNG, name);
const list = (token: string, binId: string) =>
  request(app).get('/api/photos').query({ bin_id: binId }).set('Authorization', `Bearer ${token}`);

async function setup() {
  const { token } = await createTestUser(app);
  const location = await createTestLocation(app, token);
  const bin = await createTestBin(app, token, location.id);
  return { token, bin };
}

describe('multiple photos per bin', () => {
  it('keeps photos in upload order, newest last', async () => {
    const { token, bin } = await setup();
    for (const n of ['a.png', 'b.png', 'c.png']) expect((await upload(token, bin.id, n)).status).toBe(201);
    const res = await list(token, bin.id);
    expect(res.body.results.map((p: { filename: string }) => p.filename)).toEqual(['a.png', 'b.png', 'c.png']);
  });

  it('returns 409 BIN_PHOTO_LIMIT over the limit', async () => {
    const { token, bin } = await setup();
    for (let i = 0; i < 3; i++) expect((await upload(token, bin.id)).status).toBe(201);
    const res = await upload(token, bin.id);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('BIN_PHOTO_LIMIT');
    expect(res.body.message).toBe('Maximum 3 photos per bin');
    expect((await list(token, bin.id)).body.count).toBe(3);
  });

  it('reorders photos and the first one becomes the bin thumbnail', async () => {
    const { token, bin } = await setup();
    const ids: string[] = [];
    for (const n of ['a.png', 'b.png', 'c.png']) ids.push((await upload(token, bin.id, n)).body.id);
    const order = [ids[2], ids[0], ids[1]];
    const put = await request(app).put(`/api/bins/${bin.id}/photos/order`).set('Authorization', `Bearer ${token}`).send({ photoIds: order });
    expect(put.status).toBe(200);
    expect((await list(token, bin.id)).body.results.map((p: { id: string }) => p.id)).toEqual(order);
    const got = await request(app).get(`/api/bins/${bin.id}`).set('Authorization', `Bearer ${token}`);
    expect(got.body.first_photo_id).toBe(ids[2]);
  });

  it('rejects an order that misses or repeats photos', async () => {
    const { token, bin } = await setup();
    const a = (await upload(token, bin.id)).body.id;
    await upload(token, bin.id);
    const put = await request(app).put(`/api/bins/${bin.id}/photos/order`).set('Authorization', `Bearer ${token}`).send({ photoIds: [a] });
    expect(put.status).toBe(422);
  });

  it('deleting the first photo promotes the next as thumbnail, and a new upload frees a slot', async () => {
    const { token, bin } = await setup();
    const a = (await upload(token, bin.id)).body.id;
    const b = (await upload(token, bin.id)).body.id;
    await upload(token, bin.id);
    expect((await upload(token, bin.id)).status).toBe(409);
    await request(app).delete(`/api/photos/${a}`).set('Authorization', `Bearer ${token}`);
    const got = await request(app).get(`/api/bins/${bin.id}`).set('Authorization', `Bearer ${token}`);
    expect(got.body.first_photo_id).toBe(b);
    expect((await upload(token, bin.id)).status).toBe(201);
  });
});
