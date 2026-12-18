import { describe, expect, it } from 'vitest';
import { daysUntil, expiryState, expirySummary, todayString } from '../expiry';

const today = '2026-12-18';

describe('expiryState', () => {
  it('is red the day after the date and amber from today to day 14', () => {
    expect(expiryState('2026-12-17', today)).toBe('expired');
    expect(expiryState('2026-12-18', today)).toBe('soon');
    expect(expiryState('2027-01-01', today)).toBe('soon'); // day 14
    expect(expiryState('2027-01-02', today)).toBe('ok'); // day 15
  });
  it('has no state without a date', () => {
    expect(expiryState(null, today)).toBeNull();
    expect(expiryState('', today)).toBeNull();
  });
});

describe('daysUntil', () => {
  it('counts calendar days across months and years', () => {
    expect(daysUntil('2027-01-01', today)).toBe(14);
    expect(daysUntil('2026-12-01', today)).toBe(-17);
  });
});

describe('todayString', () => {
  it('formats the local date', () => {
    expect(todayString(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('expirySummary', () => {
  it('counts expired and this-week items, ignoring out of stock items', () => {
    const items = [
      { expiry_date: '2026-12-10', quantity: 1 },
      { expiry_date: '2026-12-10', quantity: 0 },
      { expiry_date: '2026-12-25', quantity: 2 },
      { expiry_date: '2026-12-26', quantity: 2 },
      { expiry_date: null, quantity: 1 },
    ];
    expect(expirySummary(items, today)).toEqual({ expired: 1, thisWeek: 1 });
  });
});
