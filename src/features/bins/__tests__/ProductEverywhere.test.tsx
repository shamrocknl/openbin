import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { spareText } from '@/features/shopping-list/shoppingText';
import { ProductEverywhere, saveMinimumDrafts } from '../ProductEverywhere';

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
    const onDraftsChange = vi.fn();
    render(<ProductEverywhere productId="p1" onDraftsChange={onDraftsChange} />);
    fireEvent.change(await screen.findByLabelText('Minimum', { selector: '#min-z' }), { target: { value: '4' } });
    // Nothing is stored here: the item panel's Save does that with saveMinimumDrafts
    expect(onDraftsChange).toHaveBeenLastCalledWith({ z: '4' });
    expect(setProductMinimum).not.toHaveBeenCalled();
  });
});

describe('ProductEverywhere, minimum of another location', () => {
  it('keeps the value typed for the other location and saves it, while the current location is only shown', async () => {
    render(<ProductEverywhere productId="p1" currentLocationId="home" currentMinimum="5" />);
    expect(await screen.findByText('Cupboard (9)')).toBeInTheDocument();
    const field = await screen.findByLabelText('Minimum', { selector: '#min-z' });
    fireEvent.change(field, { target: { value: '4' } });
    expect(field).toHaveValue('4');
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    // The current location is edited in the Minimum stock field of the item panel, not here
    expect(document.getElementById('min-home')).toBeNull();
    expect(screen.getByText(/Minimum here: 5/)).toBeInTheDocument();
  });

  it('removes the minimum of the other location when the field is emptied', async () => {
    render(<ProductEverywhere productId="p1" currentLocationId="z" currentMinimum="" />);
    const field = await screen.findByLabelText('Minimum', { selector: '#min-home' });
    fireEvent.change(field, { target: { value: '' } });
    expect(field).toHaveValue('');
  });
});

describe('saveMinimumDrafts', () => {
  it('stores every changed minimum of the other locations in one go, and empty removes one', async () => {
    await saveMinimumDrafts('p1', { z: '3', chalet: '2', home: '' });
    expect(setProductMinimum).toHaveBeenCalledTimes(3);
    expect(setProductMinimum).toHaveBeenCalledWith('p1', 'z', 3);
    expect(setProductMinimum).toHaveBeenCalledWith('p1', 'chalet', 2);
    expect(setProductMinimum).toHaveBeenCalledWith('p1', 'home', null);
  });
});

describe('spareText', () => {
  it('names the location and bin with spare stock', () => {
    expect(spareText([{ location_name: 'Zeeland', spare: 8, bin_name: 'Cupboard' }])).toBe('Spare: 8 at Zeeland (Cupboard)');
  });
});
