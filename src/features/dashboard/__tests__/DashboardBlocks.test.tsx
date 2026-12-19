import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardAttentionBlock } from '../DashboardAttentionBlock';
import { LocationPills, LocationTiles, OrganizeBanner } from '../DashboardHeaderBlocks';
import { DashboardOnTheMoveBlock, DashboardTripsBlock } from '../DashboardMoveBlocks';
import { activitySentence, DashboardActivityBlock, DashboardShoppingBlock } from '../DashboardShoppingActivity';
import type { ActivityRow, AttentionRow, MoveRow, SummaryTile } from '../useDashboardSummary';

const fns = vi.hoisted(() => ({
  returnBinHome: vi.fn().mockResolvedValue(undefined),
  moveBin: vi.fn().mockResolvedValue(undefined),
  returnLentBin: vi.fn().mockResolvedValue(undefined),
  addToShoppingList: vi.fn().mockResolvedValue({}),
  setBringToLocation: vi.fn().mockResolvedValue(undefined),
  markItemUsedUp: vi.fn().mockResolvedValue({}),
  setActiveLocationId: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/features/bins/useBins', () => ({ returnBinHome: fns.returnBinHome, moveBin: fns.moveBin }));
vi.mock('@/features/bins/lendAndReminder', () => ({ returnLentBin: fns.returnLentBin }));
vi.mock('@/features/shopping-list/useShoppingList', () => ({ addToShoppingList: fns.addToShoppingList }));
vi.mock('@/features/stock/crossLocation', () => ({ setBringToLocation: fns.setBringToLocation }));
vi.mock('@/features/stock/itemActions', () => ({ markItemUsedUp: fns.markItemUsedUp }));
vi.mock('@/features/checkouts/ReturnItemDialog', () => ({ ReturnItemDialog: ({ itemName }: { itemName: string }) => <div>return dialog {itemName}</div> }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ activeLocationId: 'home', setActiveLocationId: fns.setActiveLocationId }) }));
vi.mock('react-router-dom', async (orig) => ({ ...(await orig<typeof import('react-router-dom')>()), useNavigate: () => fns.navigate }));

beforeEach(() => vi.clearAllMocks());

const wrap = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

const base = { bin_id: 'b1', bin_code: 'ABC123', bin_name: 'Tent', location_id: 'zee', location_name: 'Zeeland', area_name: '' };

const rows: Record<string, AttentionRow> = {
  away: { ...base, type: 'overdue_away', key: 'a', home_location_id: 'home', home_location_name: 'Home', back_by: '2026-12-18', days_overdue: 1 },
  lent: { ...base, location_id: 'home', location_name: 'Home', type: 'overdue_lent', key: 'l', back_by: '2026-12-16', days_overdue: 3, checked_out_to: 'Piet', checked_out_at: '2026-12-01 10:00:00' },
  min: {
    type: 'below_minimum', key: 'm', product_id: 'p1', name: 'Pasta', stock: 1, min_stock: 4, location_id: 'home', location_name: 'Home',
    spare: [{ location_id: 'zee', location_name: 'Zeeland', spare: 6, bin_id: 'zb', bin_name: 'Cabin', item_id: 'zi' }],
    on_shopping_list: false, planned: false, bin_id: 'pb', bin_code: 'PAN001', bin_name: 'Pantry',
  },
  exp: { ...base, location_id: 'home', location_name: 'Home', type: 'expiring', key: 'e', item_id: 'i1', item_name: 'Milk', quantity: 1, expiry_date: '2026-12-21', days_left: 2, expired: false },
  rem: { ...base, type: 'reminder', key: 'r', message: 'Skis to the chalet', target_location_id: 'zee', target_area_id: null, target_location_name: 'Zeeland', target_area_name: '' },
};

describe('DashboardAttentionBlock', () => {
  it('shows an empty state', () => {
    wrap(<DashboardAttentionBlock rows={[]} total={0} canWrite />);
    expect(screen.getByText('Nothing needs attention')).toBeInTheDocument();
  });

  it('shows the first five rows and expands and collapses in place', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ ...rows.exp, key: `e${i}`, item_name: `Item ${i}` })) as AttentionRow[];
    wrap(<DashboardAttentionBlock rows={many} total={7} canWrite />);
    expect(screen.getAllByTestId('attention-row')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 7' }));
    expect(screen.getAllByTestId('attention-row')).toHaveLength(7);
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
    expect(screen.getAllByTestId('attention-row')).toHaveLength(5);
    expect(fns.navigate).not.toHaveBeenCalled();
  });

  it('every row shows its location and bins show the code first', () => {
    wrap(<DashboardAttentionBlock rows={[rows.away, rows.lent, rows.min, rows.exp, rows.rem]} total={5} canWrite />);
    const list = screen.getAllByTestId('attention-row');
    expect(list).toHaveLength(5);
    for (const row of list) expect(within(row).getAllByTestId('location-chip').length).toBeGreaterThan(0);
    expect(within(list[0]).getByTestId('bin-code')).toHaveTextContent('ABC123');
    expect(within(list[0]).getByText(/1 day overdue/)).toBeInTheDocument();
    expect(within(list[0]).getByText(/2026-12-18/)).toBeInTheDocument(); // ISO dates
  });

  it('runs Return home and Returned', async () => {
    wrap(<DashboardAttentionBlock rows={[rows.away, rows.lent]} total={2} canWrite />);
    fireEvent.click(screen.getByRole('button', { name: 'Return home' }));
    await waitFor(() => expect(fns.returnBinHome).toHaveBeenCalledWith('b1'));
    fireEvent.click(screen.getByRole('button', { name: 'Returned' }));
    await waitFor(() => expect(fns.returnLentBin).toHaveBeenCalledWith('b1'));
  });

  it('offers Bring next trip and Buy on a below-minimum row', async () => {
    wrap(<DashboardAttentionBlock rows={[rows.min]} total={1} canWrite />);
    expect(screen.getByText(/1 of 4 at Home/)).toBeInTheDocument();
    expect(screen.getByText(/6 spare in Zeeland/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bring next trip' }));
    await waitFor(() => expect(fns.setBringToLocation).toHaveBeenCalledWith('zb', 'zi', 'home'));
    fireEvent.click(screen.getByRole('button', { name: 'Buy' }));
    await waitFor(() => expect(fns.addToShoppingList).toHaveBeenCalledWith('home', 'Pasta', null, 'p1'));
  });

  it('shows On shopping list and Open list instead of Buy, and hides Bring when already planned', () => {
    wrap(<DashboardAttentionBlock rows={[{ ...rows.min, on_shopping_list: true, planned: true } as AttentionRow]} total={1} canWrite />);
    expect(screen.getByText('On shopping list')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Buy' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bring next trip' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open list' }));
    expect(fns.setActiveLocationId).toHaveBeenCalledWith('home');
    expect(fns.navigate).toHaveBeenCalledWith('/shopping-list');
  });

  it('has Used up on an expiring row and Move on a reminder', async () => {
    wrap(<DashboardAttentionBlock rows={[rows.exp, rows.rem]} total={2} canWrite />);
    fireEvent.click(screen.getByRole('button', { name: 'Used up' }));
    await waitFor(() => expect(fns.markItemUsedUp).toHaveBeenCalledWith('b1', 'i1'));
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    await waitFor(() => expect(fns.moveBin).toHaveBeenCalledWith('b1', { mode: 'temporary', locationId: 'zee', areaId: null }));
  });

  it('shows no action buttons to a viewer, and rows open the bin', () => {
    wrap(<DashboardAttentionBlock rows={[rows.away]} total={1} canWrite={false} />);
    expect(screen.queryByRole('button', { name: 'Return home' })).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByTestId('attention-row')).getByText('Tent'));
    expect(fns.navigate).toHaveBeenCalledWith('/bin/b1');
  });
});

const tile = (over: Partial<SummaryTile>): SummaryTile => ({ id: 'home', name: 'Home', bins: 3, areas: 2, items: 10, needs_attention: 0, away: 0, below_minimum: 0, visiting: 0, ...over });

describe('location pills and tiles', () => {
  it('shows All locations plus one pill per location, and none for a one-location user', () => {
    const onChange = vi.fn();
    const { rerender } = render(<LocationPills tiles={[tile({}), tile({ id: 'zee', name: 'Zeeland' })]} scope={null} onChange={onChange} />);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['All locations', 'Home', 'Zeeland']);
    expect(screen.getByRole('tab', { name: 'All locations' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'Zeeland' }));
    expect(onChange).toHaveBeenCalledWith('zee');
    rerender(<LocationPills tiles={[tile({})]} scope={null} onChange={onChange} />);
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
  });

  it('shows All clear, highlights the viewed location and switches on click', () => {
    const onChange = vi.fn();
    render(<LocationTiles tiles={[tile({}), tile({ id: 'zee', name: 'Zeeland', needs_attention: 2, away: 1, below_minimum: 1, visiting: 1 })]} scope="zee" onChange={onChange} />);
    const tiles = screen.getAllByTestId('location-tile');
    expect(within(tiles[0]).getByText('All clear')).toBeInTheDocument();
    expect(tiles[0]).toHaveAttribute('aria-pressed', 'false');
    expect(tiles[1]).toHaveAttribute('aria-pressed', 'true');
    for (const text of ['2 needs attention', '1 away', '1 below minimum', '1 visiting']) expect(within(tiles[1]).getByText(text)).toBeInTheDocument();
    expect(within(tiles[0]).getByText(/3 bins · 2 areas · 10 items/)).toBeInTheDocument();
    fireEvent.click(tiles[0]);
    expect(onChange).toHaveBeenCalledWith('home');
    fireEvent.click(tiles[1]);
    expect(onChange).toHaveBeenCalledWith(null);
  });
});

describe('OrganizeBanner', () => {
  it('is hidden at zero and shows the count with an Organize button', () => {
    const { rerender } = wrap(<OrganizeBanner organize={{ count: 0, by_location: [] }} />);
    expect(screen.queryByTestId('organize-banner')).not.toBeInTheDocument();
    rerender(<MemoryRouter><OrganizeBanner organize={{ count: 3, by_location: [{ location_id: 'home', location_name: 'Home', count: 3 }] }} /></MemoryRouter>);
    expect(screen.getByTestId('organize-count')).toHaveTextContent('3');
    fireEvent.click(screen.getByRole('button', { name: 'Organize' }));
    expect(fns.navigate).toHaveBeenCalledWith('/bins?needs_organizing=true');
  });
});

describe('trips, on the move, shopping and activity', () => {
  it('has empty states', () => {
    wrap(<><DashboardTripsBlock trips={[]} /><DashboardOnTheMoveBlock rows={[]} total={0} canWrite /><DashboardShoppingBlock rows={[]} /></>);
    expect(screen.getByText('No trips planned')).toBeInTheDocument();
    expect(screen.getByText('Nothing on the move')).toBeInTheDocument();
    expect(screen.getByText('Nothing to buy')).toBeInTheDocument();
    wrap(<DashboardActivityBlock rows={[]} filter="moves" onFilter={vi.fn()} />);
    expect(screen.getByText('No activity yet')).toBeInTheDocument();
  });

  it('shows a trip card with counts and opens the trip list', () => {
    wrap(<DashboardTripsBlock trips={[{ location_id: 'zee', location_name: 'Zeeland', count: 3, in_transit: 1, first_items: ['Pasta', 'Rice'], source_location_ids: ['home'] }]} />);
    expect(screen.getByText('Going to Zeeland')).toBeInTheDocument();
    expect(screen.getByText('3 to bring, 1 already in transit')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open trip list' }));
    expect(fns.navigate).toHaveBeenCalledWith('/trip/zee');
  });

  it('lists moves with type and Overdue chips and a Return button for checked-out items', () => {
    const move: MoveRow[] = [
      { ...base, type: 'away', key: 'a', overdue: true, back_by: '2026-12-18', home_location_id: 'home', home_location_name: 'Home' },
      { ...base, bin_id: 'b2', bin_code: 'LNT001', bin_name: '', type: 'lent', key: 'l', overdue: false, back_by: null, checked_out_to: 'Piet', checked_out_at: null },
      { ...base, type: 'transit', key: 't', item_id: 'i', item_name: 'Coat', quantity: 1, to_location_name: 'Home', bring_to_location_id: 'home', overdue: false, back_by: null },
      {
        type: 'checkout', key: 'c', item_id: 'i2', item_name: 'Ladder', location_id: 'home', location_name: 'Home', origin_bin_id: 'ob', origin_bin_code: 'ORG001', origin_bin_name: 'Garage',
        checked_out_by_name: 'Mark', checked_out_at: '2026-12-10 09:00:00', overdue: false, back_by: null,
        checkout: { id: 'c', item_id: 'i2', origin_bin_id: 'ob', location_id: 'home', checked_out_by: 'u', checked_out_by_name: 'Mark', checked_out_at: '2026-12-10', returned_at: null, returned_by: null, return_bin_id: null, item_name: 'Ladder', origin_bin_name: 'Garage', origin_bin_icon: 'Package', origin_bin_color: '' },
      },
    ];
    wrap(<DashboardOnTheMoveBlock rows={move} total={4} canWrite />);
    const list = screen.getAllByTestId('move-row');
    expect(list.map((r) => r.getAttribute('data-type'))).toEqual(['away', 'lent', 'transit', 'checkout']);
    expect(within(list[0]).getByText('Overdue')).toBeInTheDocument();
    expect(within(list[0]).getByText(/From Home, now in Zeeland, back by 2026-12-18/)).toBeInTheDocument();
    expect(within(list[1]).getByText('Lent')).toBeInTheDocument();
    expect(within(list[2]).getByText('In transit')).toBeInTheDocument();
    expect(within(list[2]).queryByText('Overdue')).not.toBeInTheDocument();
    expect(within(list[3]).getByText(/2026-12-10/)).toBeInTheDocument();
    fireEvent.click(within(list[3]).getByRole('button', { name: 'Return' }));
    expect(screen.getByText('return dialog Ladder')).toBeInTheDocument();
  });

  it('shows shopping lists per location and opens the list of that location', () => {
    wrap(<DashboardShoppingBlock rows={[{ location_id: 'zee', location_name: 'Zeeland', count: 4, first_items: ['Soap', 'Tape', 'Glue'] }]} />);
    expect(screen.getByText(/Zeeland/)).toBeInTheDocument();
    expect(screen.getByText('Soap, Tape, Glue, …')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open list' }));
    expect(fns.setActiveLocationId).toHaveBeenCalledWith('zee');
    expect(fns.navigate).toHaveBeenCalledWith('/shopping-list');
  });

  it('has the activity filter chips and a sentence per row with the bin code in bold', () => {
    const onFilter = vi.fn();
    const row: ActivityRow = { id: '1', kind: 'move', action: 'bin_moved', item_name: 'Tent', quantity_delta: null, detail: 'Home → Zeeland', user_name: 'Mark', bin_id: 'b1', bin_code: 'ABC123', bin_name: 'Tent', location_id: 'zee', location_name: 'Zeeland', created_at: '2026-12-19T08:00:00Z' };
    wrap(<DashboardActivityBlock rows={[row]} filter="moves" onFilter={onFilter} />);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Moves and lending', 'Stock', 'All']);
    expect(screen.getByRole('tab', { name: 'Moves and lending' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'All' }));
    expect(onFilter).toHaveBeenCalledWith('all');
    expect(screen.getByTestId('bin-code')).toHaveTextContent('ABC123');
    expect(screen.getByText(/Mark moved it: Home → Zeeland/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /ABC123/ }));
    expect(fns.navigate).toHaveBeenCalledWith('/bin/b1');
    expect(activitySentence({ ...row, action: 'used', quantity_delta: -2, item_name: 'Milk' })).toBe('Mark used 2 Milk');
  });
});
