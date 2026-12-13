import { describe, expect, it } from 'vitest';
import { binLabel, isBinInactive } from '../binLabel';

describe('binLabel', () => {
  it('shows code and display name', () => {
    expect(binLabel({ short_code: 'KTPXYW', name: 'Kitchen pans' })).toBe('KTPXYW · Kitchen pans');
  });

  it('shows only the code when the display name is blank', () => {
    expect(binLabel({ short_code: 'KTPXYW', name: '' })).toBe('KTPXYW');
    expect(binLabel({ short_code: 'KTPXYW', name: '   ' })).toBe('KTPXYW');
  });
});

describe('isBinInactive', () => {
  it('treats missing status as active', () => {
    expect(isBinInactive({})).toBe(false);
    expect(isBinInactive({ status: 'active' })).toBe(false);
    expect(isBinInactive({ status: 'inactive' })).toBe(true);
  });
});
