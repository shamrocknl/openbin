import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { spareText } from '@/features/shopping-list/shoppingText';
import { ProductEverywhere } from '../ProductEverywhere';

const overview = {
  product_id: 'p1',
  name: 'Rice',
  locations: [
    { location_id: 'home', location_name: 'Home', total: 2, min_stock: 5, bins: [{ bin_id: 'b1', bin_name: 'Pantry', item_id: 'i1', quantity: 2 }] },
    { location_id: 'z', location_name: 'Zeeland', total: 9, min_stock: null, bins: [{ bin_id: 'b2', bin_name: 'Cupboard', item_id: 'i2', quantity: 9 }] },
  ],
};
const setProductMinimum = vi.fn().mockResolvedValue(undefined);
vi.mock('@/features/stock/crossLocation', () => ({
  fetchProductOverview: vi.fn(async () => overview),
  setProductMinimum: (...a: unknown[]) => setProductMinimum(...a),
}));

beforeEach(() => vi.clearAllMocks());

describe('ProductEverywhere', () => {
  it('lists every location with bins and edits the minimum per location', async () => {
    render(<ProductEverywhere productId="p1" />);
    expect(await screen.findByText('Zeeland')).toBeInTheDocument();
    expect(screen.getByText('Cupboard (9)')).toBeInTheDocument();
    fireEvent.change(document.getElementById('min-z') as HTMLInputElement, { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(setProductMinimum).toHaveBeenCalledWith('p1', 'z', 4));
  });
});

describe('spareText', () => {
  it('names the location and bin with spare stock', () => {
    expect(spareText([{ location_name: 'Zeeland', spare: 8, bin_name: 'Cupboard' }])).toBe('Spare: 8 at Zeeland (Cupboard)');
  });
});
