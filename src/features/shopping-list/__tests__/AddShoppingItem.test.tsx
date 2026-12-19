import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AddShoppingItem } from '../AddShoppingItem';

const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

const jam = { id: 'i1', name: 'TEST-Jam', quantity: 2, bin_id: 'b1', bin_name: 'Pantry-Home', product_id: 'p1', bin_icon: '', bin_color: '' };

beforeEach(() => {
  apiFetch.mockReset();
  apiFetch.mockImplementation((path: string) =>
    path.startsWith('/api/items') ? Promise.resolve({ results: [jam], count: 1 }) : Promise.resolve({ entry: { id: 'e1' } }),
  );
});

describe('AddShoppingItem', () => {
  it('suggests matching items and links the entry to the chosen item and bin', async () => {
    render(<AddShoppingItem locationId="l1" />);
    fireEvent.change(screen.getByPlaceholderText('Add an item…'), { target: { value: 'TEST-J' } });
    const option = await screen.findByRole('option', { name: /TEST-Jam/ });
    expect(option.textContent).toContain('Pantry-Home');
    // Picking a suggestion adds the linked entry at once (no second click on Add)
    fireEvent.click(option);
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/locations/l1/shopping-list', {
        method: 'POST',
        body: { name: 'TEST-Jam', originBinId: 'b1', productId: 'p1' },
      }),
    );
    // The field is empty again, so text typed next does not get appended to the old name
    expect(screen.getByPlaceholderText('Add an item…')).toHaveValue('');
  });

  it('still adds free text when nothing is chosen', async () => {
    render(<AddShoppingItem locationId="l1" />);
    fireEvent.change(screen.getByPlaceholderText('Add an item…'), { target: { value: 'Birthday candles' } });
    await screen.findByRole('option', { name: /TEST-Jam/ });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/locations/l1/shopping-list', { method: 'POST', body: { name: 'Birthday candles' } }),
    );
  });
});
