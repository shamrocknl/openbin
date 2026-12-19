import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetRawData = vi.fn();
const ctorSpy = vi.fn();

vi.mock('qr-code-styling', () => {
  return {
    default: class MockQRCodeStyling {
      constructor(opts: unknown) { ctorSpy(opts); }
      getRawData = mockGetRawData;
    },
  };
});

const qrConfig = vi.hoisted(() => ({ value: { qrPayloadMode: 'app' } as { qrPayloadMode: string; publicBaseUrl?: string } }));

vi.mock('@/lib/qrConfig', () => ({
  getQrConfig: () => qrConfig.value,
  initQrConfig: vi.fn(),
}));

import { buildBinQrPayload } from '@/lib/constants';
import { BIN_URL_REGEX, batchGenerateQRDataURLs, generateQRDataURL, parseBinLink } from '@/lib/qr';

const ref = (id: string, short_code = 'ABCDEF') => ({ id, short_code });

describe('generateQRDataURL', () => {
  beforeEach(() => {
    ctorSpy.mockClear();
    mockGetRawData.mockClear();
    mockGetRawData.mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
  });

  it('returns a data URL string', async () => {
    const result = await generateQRDataURL(ref('unique-bin-1'));
    expect(result).toMatch(/^data:/);
  });

  it('encodes the page origin link when PUBLIC_BASE_URL is unset', async () => {
    qrConfig.value = { qrPayloadMode: 'app' };
    ctorSpy.mockClear();
    await generateQRDataURL(ref('x1', 'ABCDEF'), 128);
    expect(ctorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ data: `${window.location.origin}/b/ABCDEF` }),
    );
  });

  it('encodes PUBLIC_BASE_URL when the server provides it', async () => {
    qrConfig.value = { qrPayloadMode: 'app', publicBaseUrl: 'https://bins.example.com' };
    ctorSpy.mockClear();
    await generateQRDataURL(ref('x2', 'QWERTY'), 128);
    expect(ctorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ data: 'https://bins.example.com/b/QWERTY' }),
    );
    qrConfig.value = { qrPayloadMode: 'app' };
  });

  it('caches results and avoids redundant generation calls', async () => {
    const binId = ref('cache-test-bin', 'CACHE1');
    ctorSpy.mockClear();

    const first = await generateQRDataURL(binId, 128);
    const second = await generateQRDataURL(binId, 128);

    expect(first).toBe(second);
    expect(ctorSpy).toHaveBeenCalledTimes(1);
  });
});

describe('batchGenerateQRDataURLs', () => {
  beforeEach(() => {
    ctorSpy.mockClear();
    mockGetRawData.mockClear();
    mockGetRawData.mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
  });

  it('returns a Map with all binIds', async () => {
    const ids = ['batch-a', 'batch-b', 'batch-c'];
    const results = await batchGenerateQRDataURLs(ids.map((id) => ref(id)), 128);

    expect(results).toBeInstanceOf(Map);
    expect(results.size).toBe(3);
    for (const id of ids) {
      expect(results.has(id)).toBe(true);
      expect(results.get(id)).toMatch(/^data:/);
    }
  });

  it('handles more binIds than concurrency limit', async () => {
    const ids = Array.from({ length: 10 }, (_, i) => `concurrent-${i}`);
    const results = await batchGenerateQRDataURLs(ids.map((id) => ref(id)), 128, 3);

    expect(results.size).toBe(10);
    for (const id of ids) {
      expect(results.has(id)).toBe(true);
    }
  });
});

describe('BIN_URL_REGEX', () => {
  // openbin:// format
  it('matches openbin:// URI', () => {
    const match = 'openbin://bin/ABCDEF'.match(BIN_URL_REGEX);
    expect(match).not.toBeNull();
    expect(match?.[1]).toBe('ABCDEF');
  });

  it('is case-insensitive for openbin://', () => {
    const match = 'OPENBIN://BIN/abcdef'.match(BIN_URL_REGEX);
    expect(match).not.toBeNull();
    expect(match?.[1]).toBe('abcdef');
  });

  // URL format (accepted for backwards compat after mode switch)
  it('matches https URL format', () => {
    const match = 'https://example.com/bin/ABCDEF'.match(BIN_URL_REGEX);
    expect(match).not.toBeNull();
    expect(match?.[1]).toBe('ABCDEF');
  });

  it('matches http URL format', () => {
    const match = 'http://localhost:1453/bin/ABCDEF'.match(BIN_URL_REGEX);
    expect(match).not.toBeNull();
    expect(match?.[1]).toBe('ABCDEF');
  });

  it('matches URL with path prefix', () => {
    const match = 'https://example.com/openbin/bin/ABCDEF'.match(BIN_URL_REGEX);
    expect(match).not.toBeNull();
    expect(match?.[1]).toBe('ABCDEF');
  });

  // Boundary checks
  it('rejects codes shorter than 4 characters', () => {
    expect('openbin://bin/AB'.match(BIN_URL_REGEX)).toBeNull();
  });

  it('rejects non-matching schemes', () => {
    expect('otherapp://bin/ABCDEF'.match(BIN_URL_REGEX)).toBeNull();
  });

  it('rejects /bin/ embedded in longer words', () => {
    expect('https://example.com/cabin/ABCDEF'.match(BIN_URL_REGEX)).toBeNull();
  });

  it('still extracts ID when trailing path segments follow', () => {
    const match = 'https://example.com/bin/ABCDEF/edit'.match(BIN_URL_REGEX);
    expect(match).not.toBeNull();
    expect(match?.[1]).toBe('ABCDEF');
  });

  it('accepts ID followed by query string', () => {
    const match = 'https://example.com/bin/ABCDEF?ref=qr'.match(BIN_URL_REGEX);
    expect(match).not.toBeNull();
    expect(match?.[1]).toBe('ABCDEF');
  });
});

describe('buildBinQrPayload', () => {
  it('uses PUBLIC_BASE_URL and trims trailing slashes', () => {
    expect(buildBinQrPayload('ABC123', 'https://bins.example.com/', 'http://localhost')).toBe('https://bins.example.com/b/ABC123');
  });

  it('falls back to the app origin when PUBLIC_BASE_URL is unset', () => {
    expect(buildBinQrPayload('ABC123', undefined, 'https://app.local')).toBe('https://app.local/b/ABC123');
    expect(buildBinQrPayload('ABC123', null, 'https://app.local')).toBe('https://app.local/b/ABC123');
  });
});

describe('parseBinLink', () => {
  it('reads the HTTPS label format', () => {
    expect(parseBinLink('https://bins.example.com/b/abc123')).toEqual({ type: 'code', value: 'ABC123' });
    expect(parseBinLink('https://example.com/sub/path/b/ABC123?x=1')).toEqual({ type: 'code', value: 'ABC123' });
  });

  it('still reads labels already printed with openbin://', () => {
    expect(parseBinLink('openbin://bin/3f2a9c1e-1111-2222-3333-444455556666')).toEqual({ type: 'id', value: '3f2a9c1e-1111-2222-3333-444455556666' });
  });

  it('reads a <base>/bin/<id> link', () => {
    expect(parseBinLink('https://example.com/bin/ABCDEF')).toEqual({ type: 'id', value: 'ABCDEF' });
  });

  it('rejects anything else', () => {
    expect(parseBinLink('hello')).toBeNull();
    expect(parseBinLink('https://example.com/other/ABC123')).toBeNull();
  });
});
