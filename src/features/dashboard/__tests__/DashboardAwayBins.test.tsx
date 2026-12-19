import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { DashboardAwayBins } from '../DashboardAwayBins';

vi.mock('@/lib/useListQuery', () => ({
  useListData: () => ({
    data: [{ id: 'b1', name: 'TEST-Travel-box', direction: 'away', location_name: 'Zeeland', area_name: 'Attic', home_location_id: 'h', home_location_name: 'Home', back_by_date: '2027-01-05' }],
    isLoading: false,
  }),
}));

describe('DashboardAwayBins', () => {
  it('shows the full bin name and the away text once', () => {
    render(<MemoryRouter><DashboardAwayBins locationId="h" /></MemoryRouter>);
    expect(screen.getByText('TEST-Travel-box')).not.toHaveClass('w-0');
    // The badge text is in the DOM exactly once, so a screen reader does not read it twice
    expect(screen.getAllByText('Away from Home, back by 2027-01-05')).toHaveLength(1);
  });
});
