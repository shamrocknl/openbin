import fs from 'node:fs';
import net from 'node:net';
import sharp from 'sharp';
import { query } from '../db.js';
import { config } from './config.js';
import { type Bitmap1, cropLeadingBlankRows, DPI, encodeJob, HEAD_DOTS, rotate90 } from './dymoProtocol.js';

export type DymoTarget = { kind: 'device'; path: string } | { kind: 'tcp'; host: string; port: number };

/** Parse `device:/dev/usb/lp0`, a bare `/dev/...` path, or `tcp:host[:port]` (default 9100). */
export function parseDymoTarget(raw: string | null | undefined): DymoTarget | null {
  const v = raw?.trim();
  if (!v) return null;
  if (v.startsWith('/')) return { kind: 'device', path: v };
  if (v.startsWith('device:')) {
    const p = v.slice('device:'.length);
    return p.startsWith('/') ? { kind: 'device', path: p } : null;
  }
  if (v.startsWith('tcp:')) {
    const m = /^tcp:([^:/\s]+)(?::(\d{1,5}))?$/.exec(v);
    if (!m) return null;
    const port = m[2] ? Number(m[2]) : 9100;
    if (port < 1 || port > 65535) return null;
    return { kind: 'tcp', host: m[1], port };
  }
  return null;
}

/** Canonical string form, as stored and shown in the UI. */
export function formatDymoTarget(t: DymoTarget): string {
  return t.kind === 'device' ? `device:${t.path}` : `tcp:${t.host}:${t.port}`;
}

export interface DymoSetting {
  /** Active value; empty when printing is not configured. */
  value: string;
  /** True when DYMO_PRINTER is set, which wins over the saved setting. */
  locked: boolean;
}

/** Active printer setting. The DYMO_PRINTER env var wins over the runtime setting. */
export async function getDymoSetting(): Promise<DymoSetting> {
  if (config.dymoPrinter) return { value: config.dymoPrinter, locked: true };
  const r = await query<{ value: string }>("SELECT value FROM settings WHERE key = 'dymo_printer'");
  return { value: r.rows[0]?.value ?? '', locked: false };
}

export async function saveDymoSetting(value: string): Promise<void> {
  if (!value) {
    await query("DELETE FROM settings WHERE key = 'dymo_printer'");
    return;
  }
  await query(
    "INSERT INTO settings (key, value) VALUES ('dymo_printer', $1) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [value],
  );
}

export async function getDymoTarget(): Promise<DymoTarget | null> {
  return parseDymoTarget((await getDymoSetting()).value);
}

/** Check that the printer can be reached without sending any print data. */
export function testTarget(target: DymoTarget, timeoutMs = 4000): Promise<void> {
  if (target.kind === 'device') {
    return new Promise((resolve, reject) => {
      fs.access(target.path, fs.constants.W_OK, (err) => (err ? reject(err) : resolve()));
    });
  }
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: target.host, port: target.port });
    socket.setTimeout(timeoutMs, () => socket.destroy(new Error('Connection timed out')));
    socket.once('error', reject);
    socket.once('connect', () => socket.end(() => resolve()));
  });
}

/** Decode a PNG into a black/white bitmap (dark pixels become ink; transparency is white). */
export async function pngToBitmap(png: Buffer): Promise<Bitmap1> {
  const { data, info } = await sharp(png)
    .flatten({ background: '#ffffff' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixels = new Uint8Array(info.width * info.height);
  for (let i = 0; i < pixels.length; i++) pixels[i] = data[i * info.channels] < 128 ? 1 : 0;
  return { width: info.width, height: info.height, pixels };
}

/**
 * Build the print job. Images arrive as the label looks on the roll (landscape for
 * most labels); the head prints across the short side, so rotate when needed.
 */
export function buildJob(images: Array<{ bitmap: Bitmap1; copies: number }>): Buffer {
  const labels: Bitmap1[] = [];
  for (const { bitmap, copies } of images) {
    const oriented = bitmap.width > HEAD_DOTS || bitmap.width > bitmap.height ? rotate90(bitmap) : bitmap;
    if (oriented.width > HEAD_DOTS) {
      throw new Error(`Label is too wide for the print head (${HEAD_DOTS} dots at ${DPI} dpi)`);
    }
    const feedOffsetDots = Math.round((config.dymoFeedOffsetMm / 25.4) * DPI);
    const trimmed = cropLeadingBlankRows(oriented, feedOffsetDots);
    for (let i = 0; i < copies; i++) labels.push(trimmed);
  }
  return encodeJob(labels, { dotTabBytes: config.dymoDotTab });
}

export function sendToTarget(target: DymoTarget, data: Buffer, timeoutMs = 15_000): Promise<void> {
  if (target.kind === 'device') {
    return new Promise((resolve, reject) => {
      fs.open(target.path, 'w', (openErr, fd) => {
        if (openErr) return reject(openErr);
        fs.write(fd, data, 0, data.length, null, (writeErr) => {
          fs.close(fd, () => (writeErr ? reject(writeErr) : resolve()));
        });
      });
    });
  }
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: target.host, port: target.port });
    socket.setTimeout(timeoutMs, () => socket.destroy(new Error('Printer connection timed out')));
    socket.once('error', reject);
    socket.once('connect', () => socket.end(data, () => resolve()));
  });
}
