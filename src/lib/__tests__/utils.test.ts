import { afterEach, describe, expect, it, vi } from 'vitest';
import { pluralize } from '@/lib/utils';

describe('pluralize', () => {
  it('returns singular for count 1', () => {
    expect(pluralize(1, 'item')).toBe('1 item');
  });
  it('returns plural for count 0', () => {
    expect(pluralize(0, 'item')).toBe('0 items');
  });
  it('returns plural for count > 1', () => {
    expect(pluralize(5, 'item')).toBe('5 items');
  });
  it('uses explicit plural when provided', () => {
    expect(pluralize(2, 'child', 'children')).toBe('2 children');
  });
});

describe('relativeTime with server timestamps', () => {
  afterEach(() => vi.useRealTimers());

  it('treats SQLite timestamps without a zone as UTC', async () => {
    const { relativeTime, parseServerDate } = await import('../utils');
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-19T08:30:00Z'));
    expect(parseServerDate('2026-12-19 08:10:00').toISOString()).toBe('2026-12-19T08:10:00.000Z');
    expect(relativeTime('2026-12-19 08:10:00')).toBe('20m ago');
    expect(relativeTime('2026-12-19T08:10:00.000Z')).toBe('20m ago');
    expect(relativeTime('2026-12-19T09:10:00+01:00')).toBe('20m ago');
  });
});
