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
const lookupBinByCodeSafe = vi.fn(async (code: string) =>
  code.toUpperCase() === 'NOPE00' ? { bin: null, status: 'not_found' } : { bin: { id: `bin-${code.toUpperCase()}`, name: `Bin ${code.toUpperCase()}`, short_code: code.toUpperCase() }, status: 'found' });
vi.mock('@/features/bins/useBins', () => ({
  moveBin: (...a: unknown[]) => moveBin(...a),
  lookupBinByCodeSafe: (...a: [string]) => lookupBinByCodeSafe(...a),
}));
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

  it('moves bins typed in as codes, several in a row, and keeps the Done button', async () => {
    render(<ScanMoveDialog open onOpenChange={() => {}} />);
    fireEvent.click(screen.getByText('Zeeland'));
    fireEvent.click(screen.getByRole('button', { name: 'Start scanning' }));
    const field = screen.getByLabelText('Bin code');
    fireEvent.change(field, { target: { value: 'abc123' } });
    fireEvent.submit(field.closest('form') as HTMLFormElement);
    expect(await screen.findByText('Moved Bin ABC123')).toBeInTheDocument();
    expect(field).toHaveValue('');
    fireEvent.change(field, { target: { value: 'def456' } });
    fireEvent.submit(field.closest('form') as HTMLFormElement);
    expect(await screen.findByText('Moved Bin DEF456')).toBeInTheDocument();
    expect(moveBin).toHaveBeenCalledWith('bin-ABC123', expect.objectContaining({ locationId: 'z' }));
    expect(moveBin).toHaveBeenCalledWith('bin-DEF456', expect.objectContaining({ locationId: 'z' }));
    expect(screen.getByRole('button', { name: 'Done (2 moved)' })).toBeInTheDocument();
  });

  it('says so when a typed code is unknown and does not move anything', async () => {
    render(<ScanMoveDialog open onOpenChange={() => {}} />);
    fireEvent.click(screen.getByText('Zeeland'));
    fireEvent.click(screen.getByRole('button', { name: 'Start scanning' }));
    const field = screen.getByLabelText('Bin code');
    fireEvent.change(field, { target: { value: 'nope00' } });
    fireEvent.submit(field.closest('form') as HTMLFormElement);
    expect(await screen.findByRole('alert')).toHaveTextContent('No bin found with that code');
    expect(moveBin).not.toHaveBeenCalled();
  });

  it('offers the current location too, for moving a bin to another area of it', () => {
    render(<ScanMoveDialog open onOpenChange={() => {}} />);
    expect(screen.getByText(/Home \(current, pick another area\)/)).toBeInTheDocument();
  });
});
