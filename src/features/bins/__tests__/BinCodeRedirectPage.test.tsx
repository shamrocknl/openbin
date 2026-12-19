import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../useBins', () => ({ lookupBinByCodeSafe: vi.fn() }));
vi.mock('@/lib/terminology', () => ({
  useTerminology: () => ({ bin: 'bin', Bin: 'Bin', bins: 'bins', Bins: 'Bins' }),
}));

import { BinCodeRedirectPage } from '../BinCodeRedirectPage';
import { lookupBinByCodeSafe } from '../useBins';

const mockLookup = vi.mocked(lookupBinByCodeSafe);

function BinPage() {
  return <div data-testid="bin-page">{useLocation().pathname}</div>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/b/:code" element={<BinCodeRedirectPage />} />
        <Route path="/bin/:id" element={<BinPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('BinCodeRedirectPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('redirects a known short code to the bin page', async () => {
    mockLookup.mockResolvedValue({ bin: { id: 'bin-1' } as never, status: 'found' });
    renderAt('/b/abc123');
    await waitFor(() => expect(screen.getByTestId('bin-page').textContent).toBe('/bin/bin-1'));
    expect(mockLookup).toHaveBeenCalledWith('abc123');
  });

  it('shows not found for an unknown code', async () => {
    mockLookup.mockResolvedValue({ bin: null, status: 'not_found' });
    renderAt('/b/NOPE00');
    await waitFor(() => expect(screen.getByText('Bin not found')).toBeTruthy());
    expect(screen.queryByTestId('bin-page')).toBeNull();
  });

  it('explains when the user has no access', async () => {
    mockLookup.mockResolvedValue({ bin: null, status: 'forbidden' });
    renderAt('/b/SECRET');
    await waitFor(() => expect(screen.getByText(/don't have access/)).toBeTruthy());
  });
});
