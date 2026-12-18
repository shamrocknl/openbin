import { describe, expect, it } from 'vitest';
import { extractItemsWithQuantity } from '../lib/exportHelpers.js';

describe('export expiry date', () => {
  it('exports the expiry date of perishable items only', () => {
    const out = extractItemsWithQuantity([
      { name: 'Milk', quantity: 2, kind: 'perishable', expiry_date: '2027-01-05' },
      { name: 'Rope', quantity: 1, kind: 'durable', expiry_date: '2027-01-05' },
    ]);
    expect(out[0]).toMatchObject({ name: 'Milk', expiryDate: '2027-01-05' });
    expect(out[1]).toBe('Rope');
  });
});
