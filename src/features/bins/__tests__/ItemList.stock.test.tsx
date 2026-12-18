import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BinItem } from '@/types';
import { ItemList } from '../ItemList';

const showToast = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: vi.fn() }));
vi.mock('@/lib/auth', () => ({ useAuth: vi.fn(() => ({ activeLocationId: 'loc-1', token: 'test' })) }));
vi.mock('@/components/ui/toast', () => ({
  useToast: () => ({ showToast, updateToast: vi.fn() }),
}));
vi.mock('@/features/checkouts/useCheckouts', () => ({
  checkoutItem: vi.fn().mockResolvedValue(undefined),
  returnItem: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/features/stock/useStockLists', () => ({
  useCategories: () => ({ categories: [{ id: 'c1', name: 'Food', color: '', icon: '', item_count: 1 }], isLoading: false }),
  useUnits: () => ({ units: [{ id: 'u1', name: 'can', abbreviation: 'can', item_count: 1 }], isLoading: false }),
  createCategory: vi.fn(),
  unitLabel: (u?: { abbreviation: string }) => u?.abbreviation ?? null,
}));
vi.mock('@/features/stock/itemActions', () => ({
  consumeItem: vi.fn().mockResolvedValue({ id: 'p', quantity: 2, status: 'in_stock' }),
  restockItem: vi.fn().mockResolvedValue({ id: 'p', quantity: 6, status: 'in_stock' }),
  markItemUsedUp: vi.fn().mockResolvedValue({ id: 'p', quantity: 0, status: 'out_of_stock', shoppingListEntryId: 's1' }),
  removeItem: vi.fn().mockResolvedValue(undefined),
  restoreItem: vi.fn().mockResolvedValue(undefined),
  moveItem: vi.fn().mockResolvedValue(undefined),
  updateItemDetails: vi.fn().mockResolvedValue(undefined),
  updateItemsKindCategory: vi.fn().mockResolvedValue({ updated: 2, failed: [] }),
}));
vi.mock('@/features/locations/useLocations', () => ({ useLocationMembers: () => ({ members: [{ id: 'm1', user_id: 'u1', display_name: 'Mark', role: 'admin' }], isLoading: false }) }));
vi.mock('@/features/photos/usePhotos', () => ({ usePhotos: () => ({ photos: [] }), addPhoto: vi.fn(), getPhotoThumbUrl: (id: string) => `/t/${id}` }));
vi.mock('@/features/shopping-list/useShoppingList', () => ({
  addItemsToShoppingList: vi.fn().mockResolvedValue([{ id: 'e1' }]),
  removeFromShoppingList: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../useBins', () => ({
  removeItemFromBin: vi.fn().mockResolvedValue(undefined),
  renameItem: vi.fn().mockResolvedValue(undefined),
  reorderItems: vi.fn().mockResolvedValue(undefined),
  updateItemQuantity: vi.fn().mockResolvedValue({ id: 'p', quantity: 3 }),
}));

const { consumeItem, markItemUsedUp, removeItem } = await import('@/features/stock/itemActions');
const { updateItemQuantity } = await import('../useBins');

const pasta: BinItem = { id: 'p', name: 'Pasta', quantity: 3, kind: 'perishable', category_id: 'c1', unit_id: 'u1', status: 'in_stock' };
const drill: BinItem = { id: 'd', name: 'Drill', quantity: 1, kind: 'durable', status: 'in_stock' };
const rice: BinItem = { id: 'r', name: 'Rice', quantity: 0, kind: 'consumable', status: 'out_of_stock' };

function openMenu(rowName: string) {
  const row = screen.getByRole('button', { name: `Open details for ${rowName}` }).closest('div.group') as HTMLElement;
  fireEvent.click(row.querySelector('[aria-label="Item actions"]') as HTMLElement);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ItemList stock behaviour', () => {
  it('shows category, unit and an out-of-stock summary, with out-of-stock items last', () => {
    render(<ItemList items={[rice, pasta, drill]} binId="bin1" />);
    expect(screen.getByText('Food')).toBeInTheDocument();
    expect(screen.getByText('can')).toBeInTheDocument();
    expect(screen.getByText(/3 Items · 1 out of stock/)).toBeInTheDocument();
    const names = screen.getAllByRole('button', { name: /^Open details for/ }).map((el) => el.textContent);
    expect(names).toEqual(['Pasta', 'Drill', 'Rice']);
  });

  it('offers use and restock for perishables but check out only for durables', () => {
    render(<ItemList items={[pasta, drill]} binId="bin1" />);
    openMenu('Pasta');
    expect(screen.getByRole('menuitem', { name: 'Use one' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Restock…' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Check out' })).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
  });

  it('offers check out but not use for durables', () => {
    render(<ItemList items={[drill]} binId="bin1" />);
    openMenu('Drill');
    expect(screen.getByRole('menuitem', { name: 'Check out' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Use one' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument();
  });

  it('the − and + buttons change the quantity with one tap', async () => {
    render(<ItemList items={[pasta]} binId="bin1" />);
    fireEvent.click(screen.getByLabelText('Increase quantity'));
    await waitFor(() => expect(updateItemQuantity).toHaveBeenCalledWith('bin1', 'p', 4, { quiet: true }));
    fireEvent.click(screen.getByLabelText('Decrease quantity'));
    await waitFor(() => expect(updateItemQuantity).toHaveBeenCalledWith('bin1', 'p', 3, { quiet: true }));
  });

  it('does not let a durable item step down to 0', () => {
    render(<ItemList items={[drill]} binId="bin1" />);
    expect(screen.getByLabelText('Decrease quantity')).toBeDisabled();
  });

  it('Use one calls the use endpoint', async () => {
    render(<ItemList items={[pasta]} binId="bin1" />);
    openMenu('Pasta');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Use one' }));
    await waitFor(() => expect(consumeItem).toHaveBeenCalledWith('bin1', 'p', 1));
  });

  it('Used up and Remove show an Undo toast that lasts 8 seconds', async () => {
    render(<ItemList items={[pasta]} binId="bin1" />);
    openMenu('Pasta');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Used up' }));
    await waitFor(() => expect(markItemUsedUp).toHaveBeenCalledWith('bin1', 'p'));
    await waitFor(() => expect(showToast).toHaveBeenCalled());
    expect(showToast.mock.calls[0][0]).toMatchObject({ duration: 8000, action: { label: 'Undo' } });

    showToast.mockClear();
    openMenu('Pasta');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    await waitFor(() => expect(removeItem).toHaveBeenCalledWith('bin1', 'p'));
    await waitFor(() => expect(showToast).toHaveBeenCalled());
    expect(showToast.mock.calls[0][0]).toMatchObject({ duration: 8000, action: { label: 'Undo' } });
  });

  it('form mode (no bin yet) has no stepper and no stock actions', () => {
    render(<ItemList items={[pasta]} onItemsChange={vi.fn()} />);
    expect(screen.queryByLabelText('Increase quantity')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Item name')).toHaveValue('Pasta');
    fireEvent.click(screen.getByLabelText('Item actions'));
    expect(screen.queryByRole('menuitem', { name: 'Used up' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument();
  });

  it('has Edit details as the first menu entry and opens the panel from it and from the name', async () => {
    render(<ItemList items={[pasta]} binId="bin1" />);
    openMenu('Pasta');
    const entries = screen.getAllByRole('menuitem');
    expect(entries[0]).toHaveTextContent('Edit details');
    fireEvent.click(entries[0]);
    expect(await screen.findByText('Item details')).toBeInTheDocument();
  });

  it('opens the detail panel when the name is tapped', async () => {
    render(<ItemList items={[drill]} binId="bin1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Open details for Drill' }));
    expect(await screen.findByText('Item details')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Drill');
  });

  it('sets kind for all selected items', async () => {
    const { updateItemsKindCategory } = await import('@/features/stock/itemActions');
    render(<ItemList items={[pasta, drill]} binId="bin1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByLabelText('Select Pasta'));
    fireEvent.click(screen.getByLabelText('Select Drill'));
    fireEvent.click(screen.getByRole('button', { name: 'Set kind' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Consumable' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(updateItemsKindCategory).toHaveBeenCalledWith(
      'bin1',
      [{ id: 'p', name: 'Pasta' }, { id: 'd', name: 'Drill' }],
      { kind: 'consumable' },
    ));
  });

  it('shows expiry dates, colours them and counts them in the summary', () => {
    const soon: BinItem = { id: 'a', name: 'Milk', quantity: 1, kind: 'perishable', expiry_date: '2026-12-20' };
    const gone: BinItem = { id: 'b', name: 'Yoghurt', quantity: 1, kind: 'perishable', expiry_date: '2026-12-01' };
    const fine: BinItem = { id: 'c', name: 'Tin', quantity: 1, kind: 'perishable', expiry_date: '2028-01-01' };
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 18, 12));
    try {
      render(<ItemList items={[soon, gone, fine]} binId="bin1" />);
      expect(screen.getByText(/1 expires this week/)).toBeInTheDocument();
      expect(screen.getByText(/1 expired/)).toBeInTheDocument();
      const cells = screen.getAllByTestId('expiry-cell');
      expect(cells).toHaveLength(3);
      expect(cells[0].className).toContain('amber');
      expect(cells[1].className).toContain('destructive');
      expect(cells[2].className).not.toContain('amber');
      expect(screen.getAllByText('Expiry').length).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
