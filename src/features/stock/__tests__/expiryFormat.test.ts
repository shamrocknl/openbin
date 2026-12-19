import { describe, expect, it } from 'vitest';
import { formatExpiry } from '../expiry';

describe('formatExpiry', () => {
  it('uses the same ISO format as every other stock date', () => {
    expect(formatExpiry('2027-01-12')).toBe('2027-01-12');
  });
});
