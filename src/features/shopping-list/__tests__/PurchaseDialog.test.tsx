import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ShoppingListEntry } from '@/types';
import { PurchaseDialog } from '../PurchaseDialog';

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn().mockResolvedValue({ results: [{ id: 'b1', short_code: 'AAA111', name: 'Shelf 1', status: 'active' }, { id: 'b2', short_code: 'BBB222', name: 'Shelf 3', status: 'active' }], count: 2 }),
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ token: 't', activeLocationId: 'l1' }) }));

const entry = { id: 'e1', location_id: 'l1', name: 'Soup', amount_needed: 5, target_bin_id: 'b1', target_bin_name: 'Shelf 1', origin_bin_id: 'b1', unit_abbreviation: 'can', unit_name: 'can' } as ShoppingListEntry;

describe('PurchaseDialog', () => {
  it('prefills the amount and the bin and sends the confirmed values', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<PurchaseDialog entry={entry} onOpenChange={vi.fn()} onConfirm={onConfirm} />);
    expect(screen.getByLabelText('Amount bought')).toHaveValue('5');
    fireEvent.change(screen.getByLabelText('Amount bought'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('New expiry date (optional)'), { target: { value: '2027-05-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add to bin' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(entry, { amount: 3, binId: 'b1', expiryDate: '2027-05-01' }));
  });

  it('does not submit an amount below 1', () => {
    const onConfirm = vi.fn();
    render(<PurchaseDialog entry={entry} onOpenChange={vi.fn()} onConfirm={onConfirm} />);
    fireEvent.change(screen.getByLabelText('Amount bought'), { target: { value: '0' } });
    expect(screen.getByRole('button', { name: 'Add to bin' })).toBeDisabled();
  });
});
