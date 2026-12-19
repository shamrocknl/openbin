import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { groupItems, itemWhere, rowsText, SearchAllPage } from '../SearchAllPage';

const navigate = vi.fn();
const setActiveLocationId = vi.fn();
vi.mock('react-router-dom', async (orig) => ({ ...(await orig<typeof import('react-router-dom')>()), useNavigate: () => navigate }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ activeLocationId: 'home', setActiveLocationId }) }));
vi.mock('@/lib/useDebounce', () => ({ useDebounce: <T,>(v: T) => v }));
vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(async () => ({
    bins: [],
    items: [
      { item_id: 'i1', name: 'TEST-Pasta', quantity: 2, expiry_date: null, bin_id: 'b1', bin_name: 'TEST-Pantry-Zeeland', short_code: 'AAAAAA', location_id: 'z', location_name: 'Zeeland', area_name: 'Kitchen', place: 'in Kitchen', checked_out_to: null, in_transit: false, bring_to_location_name: null },
      { item_id: 'i1b', name: 'TEST-Pasta', quantity: 4, expiry_date: '2027-01-05', bin_id: 'b1', bin_name: 'TEST-Pantry-Zeeland', short_code: 'AAAAAA', location_id: 'z', location_name: 'Zeeland', area_name: 'Kitchen', place: 'in Kitchen', checked_out_to: null, in_transit: false, bring_to_location_name: null },
      { item_id: 'i2', name: 'Lights', quantity: 1, bin_id: 'b2', bin_name: 'Xmas', short_code: 'BBBBBB', location_id: 'home', location_name: 'Home', area_name: 'Living room', place: 'in Living room (home: Garage)', checked_out_to: null, in_transit: false, bring_to_location_name: null },
      { item_id: 'i3', name: 'Coat', quantity: 1, bin_id: 'b3', bin_name: 'Coats', short_code: 'CCCCCC', location_id: 'home', location_name: 'Home', area_name: '', place: 'in Home', checked_out_to: null, in_transit: true, bring_to_location_name: 'Zeeland' },
    ],
  })),
}));

beforeEach(() => vi.clearAllMocks());

function renderPage() {
  render(<MemoryRouter initialEntries={['/search?q=a']}><SearchAllPage /></MemoryRouter>);
}

describe('SearchAllPage', () => {
  it('shows location, bin and area, the away form, and in transit', async () => {
    renderPage();
    expect(await screen.findByText(/AAAAAA · TEST-Pantry-Zeeland · in Kitchen at Zeeland/)).toBeInTheDocument();
    expect(screen.getByText(/in Living room \(home: Garage\) at Home/)).toBeInTheDocument();
    // An item marked "bring next trip" is on its way: it names the target and the bin it still sits in
    expect(screen.getByText('in transit to Zeeland')).toBeInTheDocument();
    expect(screen.getByText('in transit to Zeeland (from CCCCCC · Coats, in Home at Home)')).toBeInTheDocument();
  });

  it('shows one row for the same product in the same bin, with the total and each expiry date', async () => {
    renderPage();
    await screen.findByText(/AAAAAA · TEST-Pantry-Zeeland/);
    expect(screen.getAllByText('TEST-Pasta')).toHaveLength(1);
    expect(screen.getByText('×6')).toBeInTheDocument();
    expect(screen.getByText('4 expire 2027-01-05, 2 without expiry date')).toBeInTheDocument();
  });

  it('groups rows per bin and keeps a single plain row without extra text', () => {
    const base = { bin_id: 'b', bin_name: 'B', short_code: 'AAAAAA', location_id: 'l', location_name: 'L', area_name: '', place: 'in L', checked_out_to: null, in_transit: false, bring_to_location_name: null };
    const groups = groupItems([
      { ...base, item_id: '1', name: 'Rice', quantity: 1 },
      { ...base, item_id: '2', name: ' rice ', quantity: 2, expiry_date: '2027-02-01' },
      { ...base, item_id: '3', name: 'Rice', quantity: 5, bin_id: 'other' },
    ]);
    expect(groups.map((g) => g.total)).toEqual([3, 5]);
    expect(rowsText(groups[1])).toBe('');
  });

  it('switches to the result\'s location and opens the bin', async () => {
    renderPage();
    fireEvent.click(await screen.findByText('TEST-Pasta'));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/bin/b1', expect.anything()));
    expect(setActiveLocationId).toHaveBeenCalledWith('z');
  });

  it('describes an item on its way', () => {
    expect(itemWhere({ in_transit: true, bring_to_location_name: 'Zeeland', bin_name: 'Coats', short_code: 'CCCCCC', place: 'in Hallway', location_name: 'Home' })).toBe('in transit to Zeeland (from CCCCCC · Coats, in Hallway at Home)');
    expect(itemWhere({ in_transit: false, bring_to_location_name: null, bin_name: 'Coats', short_code: 'CCCCCC', place: 'in Hallway', location_name: 'Home' })).toBe('CCCCCC · Coats · in Hallway at Home');
  });
});
