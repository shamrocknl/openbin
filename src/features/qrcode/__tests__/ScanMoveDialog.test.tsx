import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ScanMoveDialog } from '../ScanMoveDialog';

let onScan: (text: string) => void = () => {};
vi.mock('../Html5QrcodePlugin', () => ({
  Html5QrcodePlugin: ({ onScanSuccess }: { onScanSuccess: (t: string) => void }) => {
    onScan = onScanSuccess;
    return <div>camera</div>;
  },
}));
vi.mock('@/features/areas/AreaPicker', () => ({ AreaPicker: () => <div>areas</div> }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ activeLocationId: 'home', token: 't' }) }));
vi.mock('@/features/locations/useLocations', () => ({
  useLocationList: () => ({ locations: [{ id: 'home', name: 'Home' }, { id: 'z', name: 'Zeeland' }] }),
}));
vi.mock('@/lib/api', () => ({
  ApiError: class extends Error {},
  apiFetch: vi.fn(async () => ({ id: 'bin1', name: 'Pasta', short_code: 'ABC123' })),
}));
const moveBin = vi.fn().mockResolvedValue(undefined);
vi.mock('@/features/bins/useBins', () => ({ moveBin: (...a: unknown[]) => moveBin(...a) }));
vi.mock('@/lib/terminology', () => ({
  useTerminology: () => ({ bin: 'bin', bins: 'bins', Bin: 'Bin', Bins: 'Bins', area: 'area', areas: 'areas', Area: 'Area', Areas: 'Areas', location: 'location', locations: 'locations', Location: 'Location', Locations: 'Locations' }),
}));

beforeEach(() => vi.clearAllMocks());

describe('ScanMoveDialog', () => {
  it('moves each scanned bin to the chosen location, once', async () => {
    render(<ScanMoveDialog open onOpenChange={() => {}} />);
    fireEvent.click(screen.getByText('Zeeland'));
    fireEvent.click(screen.getByRole('button', { name: 'Start scanning' }));
    await act(async () => { onScan('https://bins.example.com/bin/abc123'); });
    await waitFor(() => expect(moveBin).toHaveBeenCalledWith('bin1', expect.objectContaining({ mode: 'temporary', locationId: 'z' })));
    expect(await screen.findByText('Moved Pasta')).toBeInTheDocument();
    await act(async () => { onScan('https://bins.example.com/bin/abc123'); });
    expect(moveBin).toHaveBeenCalledTimes(1);
  });
});
