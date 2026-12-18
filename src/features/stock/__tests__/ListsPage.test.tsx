import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ListsPage } from '../ListsPage';

vi.mock('@/lib/api', () => ({ apiFetch: vi.fn() }));
vi.mock('@/lib/usePermissions', () => ({ usePermissions: () => ({ canCreateBin: true }) }));
vi.mock('../useStockLists', () => ({
  useCategories: () => ({ categories: [{ id: 'c1', name: 'Tools', color: '', icon: '', item_count: 2 }] }),
  useUnits: () => ({ units: [{ id: 'u1', name: 'kilogram', abbreviation: 'kg', item_count: 0 }] }),
  useBinTypes: () => ({ binTypes: [{ id: 't1', name: 'Cupboard', icon: 'DoorClosed', color: '', default_item_kind: 'durable', bin_count: 3 }] }),
  createBinType: vi.fn(), createCategory: vi.fn(), createUnit: vi.fn(),
  updateBinType: vi.fn(), updateCategory: vi.fn(), updateUnit: vi.fn(),
  deleteBinType: vi.fn(), deleteCategory: vi.fn(), deleteUnit: vi.fn(),
}));

describe('ListsPage', () => {
  it('shows the shared lists with usage counts', () => {
    render(<MemoryRouter><ListsPage /></MemoryRouter>);
    expect(screen.getByText('Cupboard')).toBeInTheDocument();
    expect(screen.getByText('Tools')).toBeInTheDocument();
    expect(screen.getByText('kilogram (kg)')).toBeInTheDocument();
    expect(screen.getByText('3 in use')).toBeInTheDocument();
  });
});
