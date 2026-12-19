import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BinTypesSettings } from '../BinTypesSettings';

const updateBinType = vi.fn().mockResolvedValue({});
const deleteBinType = vi.fn().mockResolvedValue(undefined);
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/features/stock/useStockLists', () => ({
  useBinTypes: () => ({
    binTypes: [
      { id: 't1', name: 'Crate', icon: 'Package', color: '', default_item_kind: 'durable', bin_count: 3 },
      { id: 't2', name: 'Box', icon: 'Package', color: '', default_item_kind: 'durable', bin_count: 1 },
    ],
  }),
  updateBinType: (...a: unknown[]) => updateBinType(...a),
  deleteBinType: (...a: unknown[]) => deleteBinType(...a),
}));

beforeEach(() => vi.clearAllMocks());

describe('BinTypesSettings', () => {
  it('renames a type', async () => {
    render(<BinTypesSettings />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Rename' })[0]);
    fireEvent.change(screen.getByLabelText('New name for Crate'), { target: { value: 'Big crate' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(updateBinType).toHaveBeenCalledWith('t1', { name: 'Big crate' }));
  });

  it('merges a type into another one', async () => {
    render(<BinTypesSettings />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Merge into…' })[0]);
    fireEvent.change(screen.getByLabelText('Merge Crate into'), { target: { value: 't2' } });
    fireEvent.click(screen.getByRole('button', { name: /Merge 3 bins/ }));
    await waitFor(() => expect(deleteBinType).toHaveBeenCalledWith('t1', 't2'));
  });
});
