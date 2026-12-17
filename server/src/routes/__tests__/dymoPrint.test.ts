import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/config.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../lib/config.js')>();
  return { ...original, config: { ...original.config } };
});

import { createTestLocation, createTestUser, makeAdmin, TEST_PNG } from '../../__tests__/helpers.js';
import { createApp } from '../../index.js';
import { config } from '../../lib/config.js';

let app: Express;
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

beforeEach(() => {
  app = createApp();
  (config as { dymoPrinter: string | null }).dymoPrinter = null;
});

describe('Dymo printer setting', () => {
  it('lets an admin save, read back and clear the printer', async () => {
    const { token, user } = await createTestUser(app);
    makeAdmin(user.id);

    let res = await request(app).get('/api/print/dymo/status').set(auth(token));
    expect(res.body).toMatchObject({ enabled: false, printer: '', locked: false });

    res = await request(app).put('/api/print/dymo/config').set(auth(token)).send({ printer: ' tcp:pi.local:9100 ' });
    expect(res.status).toBe(200);
    expect(res.body.printer).toBe('tcp:pi.local:9100');

    res = await request(app).get('/api/print/dymo/status').set(auth(token));
    expect(res.body).toMatchObject({ enabled: true, kind: 'tcp', printer: 'tcp:pi.local:9100' });

    res = await request(app).put('/api/print/dymo/config').set(auth(token)).send({ printer: '' });
    expect(res.body.printer).toBe('');
    res = await request(app).get('/api/print/dymo/status').set(auth(token));
    expect(res.body.enabled).toBe(false);
  });

  it('rejects invalid printers', async () => {
    const { token, user } = await createTestUser(app);
    makeAdmin(user.id);
    const res = await request(app).put('/api/print/dymo/config').set(auth(token)).send({ printer: 'http://x' });
    expect(res.status).toBe(422);
  });

  it('does not let non-admins change it', async () => {
    const { token } = await createTestUser(app);
    const res = await request(app).put('/api/print/dymo/config').set(auth(token)).send({ printer: 'tcp:pi.local' });
    expect(res.status).toBe(403);
  });

  it('DYMO_PRINTER wins and locks the setting', async () => {
    const { token, user } = await createTestUser(app);
    makeAdmin(user.id);
    (config as { dymoPrinter: string | null }).dymoPrinter = 'device:/dev/usb/lp0';
    let res = await request(app).get('/api/print/dymo/status').set(auth(token));
    expect(res.body).toMatchObject({ enabled: true, locked: true, printer: 'device:/dev/usb/lp0' });
    res = await request(app).put('/api/print/dymo/config').set(auth(token)).send({ printer: 'tcp:pi.local' });
    expect(res.status).toBe(403);
  });

  it('tests an unreachable printer without printing', async () => {
    const { token, user } = await createTestUser(app);
    makeAdmin(user.id);
    const res = await request(app).post('/api/print/dymo/test').set(auth(token)).send({ printer: 'device:/nonexistent/lp0' });
    expect(res.status).toBe(502);
  });

  it('refuses to print when no printer is set', async () => {
    const { token } = await createTestUser(app);
    const loc = await createTestLocation(app, token);
    const res = await request(app)
      .post('/api/print/dymo')
      .set(auth(token))
      .send({ locationId: loc.id, labels: [{ png: 'AAAA' }] });
    expect(res.status).toBe(404);
  });

  it('sends a print job to the configured print server', async () => {
    const net = await import('node:net');
    const got: Buffer[] = [];
    const server = net.createServer((sock) => sock.on('data', (d: Buffer) => got.push(d)));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address() as import('node:net').AddressInfo;

    const { token, user } = await createTestUser(app);
    makeAdmin(user.id);
    const loc = await createTestLocation(app, token);
    await request(app).put('/api/print/dymo/config').set(auth(token)).send({ printer: `tcp:127.0.0.1:${port}` });

    const res = await request(app)
      .post('/api/print/dymo')
      .set(auth(token))
      .send({ locationId: loc.id, labels: [{ png: TEST_PNG.toString('base64'), copies: 2 }] });
    await new Promise((r) => setTimeout(r, 50));
    server.close();

    expect(res.status).toBe(200);
    expect(res.body.printed).toBe(2);
    const bytes = Buffer.concat(got);
    expect(Array.from(bytes.subarray(0, 2))).toEqual([0x1b, 0x40]); // ESC @
    expect(bytes.at(-2)).toBe(0x1b);
    expect(bytes.at(-1)).toBe(0x45); // ESC E
  });
});
