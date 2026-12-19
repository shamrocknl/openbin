import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BringTripHost } from '../ItemActionDialogs';


vi.mock('@/lib/api', () => ({ apiFetch: vi.fn() }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ activeLocationId: 'chalet' }) }));
vi.mock('@/features/locations/useLocations', () => ({
  useLocationList: () => ({ locations: [{ id: 'home', name: 'Home' }, { id: 'chalet', name: 'Chalet' }, { id: 'ext', name: 'External storage' }] }),
}));

const { apiFetch } = await import('@/lib/api');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('BringTripHost', () => {
  it('offers every location except the one the bin is in, even when another one is active', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ location_id: 'home' });
    render(<BringTripHost binId="b1" itemName="Pasta" current={null} onConfirm={vi.fn()} onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Chalet')).toBeInTheDocument());
    expect(screen.getByText('External storage')).toBeInTheDocument();
    expect(screen.queryByText('Home')).not.toBeInTheDocument();
  });
});
