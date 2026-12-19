import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TripPage } from '../TripPage';

const showToast = vi.fn();
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ showToast }) }));
vi.mock('@/features/locations/useLocations', () => ({ useLocationList: () => ({ locations: [{ id: 'home', name: 'Home' }] }) }));
vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(async (url: string) => (url.startsWith('/api/bins') ? { results: [{ id: 'dest', name: 'Pantry', short_code: 'AAAAAA' }] } : {})),
}));
vi.mock('@/features/stock/crossLocation', () => ({
  fetchTrip: vi.fn(async () => ({
    location_id: 'home',
    restock: [{ product_id: 'p1', name: 'Rice', needed: 3, stock: 1, min_stock: 4, spare: [{ location_id: 'z', location_name: 'Zeeland', spare: 8, bin_id: 'b', bin_name: 'Cupboard' }] }],
    bring: [{ item_id: 'i1', name: 'Pan', quantity: 1, bin_id: 'zb', bin_name: 'Kitchen', bin_code: 'KKKKKK', location_id: 'z', location_name: 'Zeeland' }],
    owned: [{ item_id: 'i2', name: 'Jacket', quantity: 1, size: '152', owner_user_id: 'u', owner_name: 'Sam', bin_id: 'zb2', bin_name: 'Coats', tags: ['winter'], location_id: 'z', location_name: 'Zeeland' }],
  })),
}));
const moveItem = vi.fn().mockResolvedValue(undefined);
vi.mock('@/features/stock/itemActions', () => ({ moveItem: (...a: unknown[]) => moveItem(...a) }));

beforeEach(() => vi.clearAllMocks());

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/trip/home']}>
      <Routes><Route path="/trip/:locationId" element={<TripPage />} /></Routes>
    </MemoryRouter>,
  );
}

describe('TripPage', () => {
  it('shows the three groups', async () => {
    renderPage();
    expect(await screen.findByText(/Rice/)).toBeInTheDocument();
    expect(screen.getByText(/8 spare at Zeeland \(Cupboard\)/)).toBeInTheDocument();
    expect(screen.getByText('Pan')).toBeInTheDocument();
    expect(screen.getByText('Sam')).toBeInTheDocument();
    expect(screen.getByText(/size 152/)).toBeInTheDocument();
  });

  it('filters the clothes by season tag or size', async () => {
    renderPage();
    await screen.findByText('Sam');
    fireEvent.change(screen.getByLabelText('Filter clothes by season tag or size'), { target: { value: 'summer' } });
    expect(screen.queryByText('Sam')).toBeNull();
    fireEvent.change(screen.getByLabelText('Filter clothes by season tag or size'), { target: { value: '152' } });
    expect(screen.getByText('Sam')).toBeInTheDocument();
  });

  it('needs a destination bin before ticking, then moves the item there', async () => {
    renderPage();
    const packed = await screen.findByRole('button', { name: 'Packed it' });
    fireEvent.click(packed);
    expect(moveItem).not.toHaveBeenCalled();
    fireEvent.change(await screen.findByLabelText('Destination bin'), { target: { value: 'dest' } });
    await waitFor(() => expect(screen.getByRole('option', { name: 'AAAAAA · Pantry' })).toBeInTheDocument());
    // With a destination bin the button says what happens: the item is put in that bin
    expect(screen.getByText(/in transit to Home, from KKKKKK · Kitchen · Zeeland/)).toBeInTheDocument();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Put in bin' }))[0]);
    await waitFor(() => expect(moveItem).toHaveBeenCalledWith('zb', 'i1', 'dest'));
    expect(await screen.findByRole('button', { name: 'In bin' })).toBeDisabled();
  });
});
