import fs from 'node:fs';
import path from 'node:path';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../index.js';

const PUBLIC_DIR = path.join(import.meta.dirname, '..', '..', 'public');
let createdDir = false;
let app: Express;

beforeAll(() => {
  createdDir = !fs.existsSync(PUBLIC_DIR);
  fs.mkdirSync(path.join(PUBLIC_DIR, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(PUBLIC_DIR, 'index.html'), '<html></html>');
  fs.writeFileSync(path.join(PUBLIC_DIR, 'sw.js'), '// sw');
  fs.writeFileSync(path.join(PUBLIC_DIR, 'registerSW.js'), '// reg');
  fs.writeFileSync(path.join(PUBLIC_DIR, 'manifest.webmanifest'), '{}');
  fs.writeFileSync(path.join(PUBLIC_DIR, 'assets', 'index-abc123.js'), 'console.log(1)');
  app = createApp();
});

afterAll(() => {
  if (createdDir) fs.rmSync(PUBLIC_DIR, { recursive: true, force: true });
  else {
    for (const f of ['index.html', 'sw.js', 'registerSW.js', 'manifest.webmanifest']) fs.rmSync(path.join(PUBLIC_DIR, f), { force: true });
    fs.rmSync(path.join(PUBLIC_DIR, 'assets', 'index-abc123.js'), { force: true });
  }
});

describe('static caching headers', () => {
  it.each(['/sw.js', '/registerSW.js', '/manifest.webmanifest', '/index.html'])('%s is revalidated', async (url) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('the SPA fallback is revalidated', async () => {
    const res = await request(app).get('/some/client/route');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('hashed assets are immutable', async () => {
    const res = await request(app).get('/assets/index-abc123.js');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('immutable');
  });

  it('a missing hashed asset is a real 404, not the app shell', async () => {
    const res = await request(app).get('/assets/index-gone999.js');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).not.toContain('text/html');
  });
});
