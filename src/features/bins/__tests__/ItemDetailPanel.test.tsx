import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fieldsForKind } from '@/features/stock/itemKindFields';
import type { BinItem } from '@/types';
import { ItemDetailPanel } from '../ItemDetailPanel';

vi.mock('@/lib/api', () => ({ apiFetch: vi.fn() }));
vi.mock('@/lib/auth', () => ({ useAuth: vi.fn(() => ({ activeLocationId: 'loc-1', token: 't' })) }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ showToast: vi.fn(), updateToast: vi.fn() }) }));
vi.mock('@/features/locations/useLocations', () => ({ useLocationMembers: () => ({ members: [{ id: 'm', user_id: 'u1', display_name: 'Mark', role: 'admin' }] }) }));
vi.mock('@/features/photos/usePhotos', () => ({
  usePhotos: () => ({ photos: [{ id: 'ph1' }] }),
  addPhoto: vi.fn().mockResolvedValue('ph2'),
  getPhotoThumbUrl: (id: string) => `/t/${id}`,
}));
vi.mock('@/features/stock/useStockLists', () => ({
  useCategories: () => ({ categories: [{ id: 'c1', name: 'Food', color: '', icon: '', item_count: 1 }] }),
  useUnits: () => ({ units: [{ id: 'u1', name: 'can', abbreviation: 'can', item_count: 1 }] }),
  createCategory: vi.fn().mockResolvedValue({ id: 'c2', name: 'Tools' }),
}));
vi.mock('@/features/stock/crossLocation', () => ({
  fetchProductOverview: vi.fn().mockResolvedValue({ product_id: 'p', name: 'x', locations: [] }),
  setProductMinimum: vi.fn(),
}));
vi.mock('@/features/stock/itemActions', () => ({
  updateItemDetails: vi.fn().mockResolvedValue(undefined),
  fetchProductStock: vi.fn().mockResolvedValue({ total: 4, min_stock: 6 }),
}));

const { updateItemDetails } = await import('@/features/stock/itemActions');
const { createCategory } = await import('@/features/stock/useStockLists');
const { apiFetch } = await import('@/lib/api');
const { fetchProductStock } = await import('@/features/stock/itemActions');
const { fetchProductOverview, setProductMinimum } = await import('@/features/stock/crossLocation');

const drill: BinItem = { id: 'd', name: 'Drill', quantity: 1, kind: 'durable', notes: 'Cordless' };

beforeEach(() => vi.clearAllMocks());

function renderPanel(item = drill) {
  const onOpenChange = vi.fn();
  render(<ItemDetailPanel open onOpenChange={onOpenChange} binId="bin1" item={item} />);
  return onOpenChange;
}

describe('ItemDetailPanel', () => {
  it('shows the item fields', () => {
    renderPanel();
    expect(screen.getByLabelText('Name')).toHaveValue('Drill');
    expect(screen.getByLabelText('Notes')).toHaveValue('Cordless');
    expect(screen.getByRole('radio', { name: 'Durable' })).toBeChecked();
  });

  it('keeps a durable item at 1 or more, but lets a consumable reach 0', () => {
    renderPanel();
    expect(screen.getByLabelText('Decrease quantity')).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'Consumable' }));
    expect(screen.getByLabelText('Decrease quantity')).not.toBeDisabled();
    expect(screen.getByText('Gets used up. 0 means out of stock.')).toBeInTheDocument();
  });

  it('saves all fields', async () => {
    const onOpenChange = renderPanel();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Big drill' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Perishable' }));
    fireEvent.click(screen.getByLabelText('Increase quantity'));
    fireEvent.change(screen.getByLabelText('Size'), { target: { value: 'XL' } });
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Red' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(updateItemDetails).toHaveBeenCalledWith('bin1', 'd', expect.objectContaining({
      name: 'Big drill', kind: 'perishable', quantity: 2, size: 'XL', notes: 'Red', categoryId: null, photoId: null,
    })));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it('creates a new category from the dropdown', async () => {
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Category' }));
    fireEvent.click(await screen.findByText('+ New category'));
    fireEvent.change(screen.getByLabelText('New category name'), { target: { value: 'Tools' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(createCategory).toHaveBeenCalledWith('Tools'));
  });

  it('picks a photo from the bin', async () => {
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'From this bin' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use this photo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(updateItemDetails).toHaveBeenCalledWith('bin1', 'd', expect.objectContaining({ photoId: 'ph1' })));
  });
});

describe('ItemDetailPanel minimum stock and expiry', () => {
  const pasta: BinItem = { id: 'p', name: 'Pasta', quantity: 2, kind: 'perishable', product_id: 'prod1', min_stock: 6, expiry_date: '2027-02-01' };

  it('shows minimum stock for consumable and perishable, expiry for perishable only', () => {
    renderPanel(pasta);
    expect(screen.getByLabelText('Minimum stock')).toHaveValue('6');
    expect(screen.getByLabelText('Expiry date')).toHaveValue('2027-02-01');
    fireEvent.click(screen.getByRole('radio', { name: 'Consumable' }));
    expect(screen.getByLabelText('Minimum stock')).toBeInTheDocument();
    expect(screen.queryByLabelText('Expiry date')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Durable' }));
    expect(screen.queryByLabelText('Minimum stock')).not.toBeInTheDocument();
  });

  it('shows the total stock at the location next to the minimum', async () => {
    renderPanel(pasta);
    expect(await screen.findByText(/Now 4 in total/)).toBeInTheDocument();
  });

  it('counts the stock at the location of the bin, not the active location', async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ location_id: 'zeeland', items: [] });
    renderPanel(pasta);
    await waitFor(() => expect(fetchProductStock).toHaveBeenCalledWith(expect.any(String), 'zeeland'));
    expect(await screen.findByText(/Now 4 in total/)).toBeInTheDocument();
  });

  it('has one field for the minimum of the bin location; the Everywhere list only shows it', async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ location_id: 'zeeland', items: [] });
    vi.mocked(fetchProductOverview).mockResolvedValueOnce({
      product_id: 'p',
      name: 'Pasta',
      locations: [
        { location_id: 'zeeland', location_name: 'Zeeland', total: 2, min_stock: 3, bins: [] },
        { location_id: 'home', location_name: 'Home', total: 5, min_stock: 1, bins: [] },
      ],
    });
    renderPanel({ ...pasta, product_id: 'prod1', min_stock: 3 });
    // Only the other location can be edited in the list; the bin location is edited in the field above
    expect(await screen.findByLabelText('Minimum', { selector: '#min-home' })).toBeInTheDocument();
    expect(document.querySelector('#min-zeeland')).toBeNull();
    fireEvent.change(screen.getByLabelText('Minimum stock'), { target: { value: '2' } });
    expect(screen.getByText(/Minimum here: 2/)).toBeInTheDocument();
  });

  it('one Save stores the minimum of this location and of the other location', async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ location_id: 'zeeland', items: [] });
    vi.mocked(fetchProductOverview).mockResolvedValueOnce({
      product_id: 'p',
      name: 'Pasta',
      locations: [
        { location_id: 'zeeland', location_name: 'Zeeland', total: 2, min_stock: 1, bins: [] },
        { location_id: 'home', location_name: 'Home', total: 5, min_stock: 1, bins: [] },
      ],
    });
    renderPanel({ ...pasta, product_id: 'prod1', min_stock: 1 });
    fireEvent.change(await screen.findByLabelText('Minimum', { selector: '#min-home' }), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Minimum stock'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(updateItemDetails).toHaveBeenCalledWith('bin1', 'p', expect.objectContaining({ minStock: 5 })));
    expect(setProductMinimum).toHaveBeenCalledWith('prod1', 'home', 3);
  });

  it('lets an owner without an account be typed in', async () => {
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Owner' }));
    fireEvent.click(await screen.findByText('Someone without an account…'));
    fireEvent.change(screen.getByLabelText('Owner name'), { target: { value: ' Emma ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(updateItemDetails).toHaveBeenCalledWith('bin1', 'd', expect.objectContaining({ ownerUserId: null, ownerName: 'Emma' })));
  });

  it('saves minimum stock and expiry, and clears them when emptied', async () => {
    renderPanel(pasta);
    fireEvent.change(screen.getByLabelText('Minimum stock'), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('Expiry date'), { target: { value: '2027-03-15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(updateItemDetails).toHaveBeenCalledWith('bin1', 'p', expect.objectContaining({ minStock: 8, expiryDate: '2027-03-15' })));
    vi.clearAllMocks();
    fireEvent.change(screen.getByLabelText('Minimum stock'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Expiry date'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(updateItemDetails).toHaveBeenCalledWith('bin1', 'p', expect.objectContaining({ minStock: null, expiryDate: null })));
  });
});

describe('fieldsForKind', () => {
  it('flags the Phase 2 fields per kind', () => {
    expect(fieldsForKind('durable')).toMatchObject({ minQuantity: 1, tracksStock: false, minimumStock: false, expiry: false });
    expect(fieldsForKind('consumable')).toMatchObject({ minQuantity: 0, minimumStock: true, expiry: false });
    expect(fieldsForKind('perishable')).toMatchObject({ minimumStock: true, expiry: true });
  });
});

describe('ItemDetailPanel expiry warning', () => {
  it('warns instead of silently dropping the expiry date, and restores it on switching back', () => {
    renderPanel({ id: 'm', name: 'Milk', quantity: 1, kind: 'perishable', expiry_date: '2027-01-10' });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Durable' }));
    expect(screen.getByRole('alert')).toHaveTextContent('removes the expiry date (2027-01-10)');
    fireEvent.click(screen.getByRole('radio', { name: 'Perishable' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByLabelText('Expiry date')).toHaveValue('2027-01-10');
  });
});
