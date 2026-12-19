import { describe, expect, it } from 'vitest';
import { buildJob, parseDymoTarget, sendToTarget } from '../dymoPrinter.js';
import { type Bitmap1, CMD, cropLeadingBlankRows, encodeJob, rotate90 } from '../dymoProtocol.js';

function bm(width: number, rows: string[]): Bitmap1 {
  return { width, height: rows.length, pixels: Uint8Array.from(rows.join('').split('').map((c) => (c === '#' ? 1 : 0))) };
}

describe('parseDymoTarget', () => {
  it('parses device, bare path and tcp targets', () => {
    expect(parseDymoTarget('device:/dev/usb/lp0')).toEqual({ kind: 'device', path: '/dev/usb/lp0' });
    expect(parseDymoTarget('/dev/usb/lp1')).toEqual({ kind: 'device', path: '/dev/usb/lp1' });
    expect(parseDymoTarget('tcp:pi.local')).toEqual({ kind: 'tcp', host: 'pi.local', port: 9100 });
    expect(parseDymoTarget('tcp:10.0.0.5:9101')).toEqual({ kind: 'tcp', host: '10.0.0.5', port: 9101 });
  });
  it('rejects junk and empty values', () => {
    for (const v of [undefined, '', 'tcp:', 'tcp:host:99999', 'http://x', 'device:lp0']) {
      expect(parseDymoTarget(v)).toBeNull();
    }
  });
});

describe('rotate90', () => {
  it('rotates clockwise', () => {
    const r = rotate90(bm(3, ['#..', '...']));
    expect(r.width).toBe(2);
    expect(r.height).toBe(3);
    // top-left black pixel ends up top-right after a clockwise turn
    expect(Array.from(r.pixels)).toEqual([0, 1, 0, 0, 0, 0]);
  });
});

describe('encodeJob', () => {
  const SYN = 0x16;
  it('follows the documented job layout, MSB first', () => {
    const out = encodeJob([bm(9, ['#........', '........#'])]);
    expect(Array.from(out)).toEqual([
      ...CMD.reset,
      ...CMD.dotTab, 0, ...CMD.bytesPerLine, 2,
      ...CMD.densityNormal, ...CMD.textMode300,
      ...CMD.labelLength, 0, 2,
      SYN, 0x80, 0x00,
      SYN, 0x00, 0x80,
      ...CMD.formFeed,
    ]);
  });
  it('uses a short form feed between labels and a full one at the end', () => {
    const one = bm(8, ['#']);
    const out = Array.from(encodeJob([one, one]));
    const g = CMD.shortFormFeed;
    expect(out.slice(-2)).toEqual([...CMD.formFeed]);
    expect(out.join(',')).toContain([...g].join(','));
  });
  it('applies the dot tab and rejects labels that overflow the head', () => {
    expect(Array.from(encodeJob([bm(8, ['#'])], { dotTabBytes: 5 })).slice(2, 4)).toEqual([...CMD.dotTab]);
    expect(() => encodeJob([{ width: 700, height: 1, pixels: new Uint8Array(700) }])).toThrow(/print head/);
    expect(() => encodeJob([bm(672, ['#'])], { dotTabBytes: 1 })).toThrow(/print head/);
  });
});

describe('buildJob', () => {
  it('prints portrait labels as they are, without rotating', () => {
    const portrait = bm(2, ['#.', '..', '..', '..']);
    const out = Array.from(buildJob([{ bitmap: portrait, copies: 1 }]));
    // 2 dots across -> 1 byte per line, 4 lines
    expect(out[CMD.reset.length + CMD.dotTab.length + 1 + CMD.bytesPerLine.length]).toBe(1);
    expect(out.filter((b) => b === 0x16).length).toBeGreaterThanOrEqual(4);
  });
  it('rotates landscape labels and repeats copies', () => {
    const landscape = bm(4, ['#...', '....']);
    const once = buildJob([{ bitmap: landscape, copies: 1 }]);
    const three = Array.from(buildJob([{ bitmap: landscape, copies: 3 }]));
    const feeds = three.filter((b, i) => b === 0x1b && three[i + 1] === 0x47).length;
    expect(feeds).toBe(2);
    expect(three.length).toBeGreaterThan(once.length * 2);
    // rotated: 2 dots across -> 1 byte per line, 4 lines
    expect(once[CMD.reset.length + CMD.dotTab.length + 1 + CMD.bytesPerLine.length]).toBe(1);
  });
});

describe('sendToTarget', () => {
  it('writes the job to a device path', async () => {
    const { mkdtempSync, readFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const file = join(mkdtempSync(join(tmpdir(), 'dymo-')), 'lp0');
    await sendToTarget({ kind: 'device', path: file }, Buffer.from([1, 2, 3]));
    expect(Array.from(readFileSync(file) as Buffer)).toEqual([1, 2, 3]);
  });
  it('streams the job to a tcp print server', async () => {
    const net = await import('node:net');
    const got: Buffer[] = [];
    const server = net.createServer((s) => s.on('data', (d: Buffer) => got.push(d)));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address() as import('node:net').AddressInfo;
    await sendToTarget({ kind: 'tcp', host: '127.0.0.1', port }, Buffer.from([9, 8, 7]));
    await new Promise((r) => setTimeout(r, 50));
    server.close();
    expect(Array.from(Buffer.concat(got))).toEqual([9, 8, 7]);
  });
  it('reports an unreachable printer', async () => {
    await expect(sendToTarget({ kind: 'device', path: '/nonexistent/lp0' }, Buffer.from([1]))).rejects.toThrow();
  });
});

describe('cropLeadingBlankRows', () => {
  it('cuts blank rows from the start, up to the requested amount', () => {
    const r = cropLeadingBlankRows(bm(3, ['...', '...', '...', '#..', '...']), 2);
    expect(r.height).toBe(3);
    expect(Array.from(r.pixels)).toEqual([0, 0, 0, 1, 0, 0, 0, 0, 0]);
  });

  it('never cuts into ink', () => {
    const r = cropLeadingBlankRows(bm(3, ['...', '#..', '...']), 5);
    expect(r.height).toBe(2);
    expect(r.pixels[0]).toBe(1);
  });

  it('leaves a bitmap with ink in the first row alone', () => {
    const input = bm(2, ['#.', '..']);
    expect(cropLeadingBlankRows(input, 3)).toBe(input);
  });
});
