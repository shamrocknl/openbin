import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Location } from '@/types';
import { AwayPill, awayLabel, isOverdue } from '../AwayPill';
import { MoveBinDialog } from '../MoveBinDialog';

vi.mock('@/features/areas/AreaPicker', () => ({ AreaPicker: ({ locationId }: { locationId?: string }) => <div>areas-of-{locationId}</div> }));
vi.mock('@/lib/terminology', () => ({
  useTerminology: () => ({ bin: 'bin', bins: 'bins', Bin: 'Bin', Bins: 'Bins', area: 'area', areas: 'areas', Area: 'Area', Areas: 'Areas', location: 'location', locations: 'locations', Location: 'Location', Locations: 'Locations' }),
}));

const zeeland = { id: 'z', name: 'Zeeland', bin_count: 1, area_count: 0 } as Location;

describe('MoveBinDialog', () => {
  it('moves for a while with an area and a back-by date', () => {
    const onConfirm = vi.fn();
    render(<MoveBinDialog open onOpenChange={() => {}} binName="Pasta" locations={[zeeland]} onConfirm={onConfirm} />);
    expect(screen.getByRole('button', { name: 'Move' })).toBeDisabled();
    fireEvent.click(screen.getByText('Zeeland'));
    expect(screen.getByText('areas-of-z')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Back by/), { target: { value: '2027-01-05' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    expect(onConfirm).toHaveBeenCalledWith({ mode: 'temporary', locationId: 'z', areaId: null, backBy: '2027-01-05' });
  });

  it('offers Return home only for a bin that is away', () => {
    const onConfirm = vi.fn();
    const { rerender } = render(<MoveBinDialog open onOpenChange={() => {}} binName="Pasta" locations={[zeeland]} onConfirm={onConfirm} />);
    expect(screen.queryByRole('radio', { name: 'Return home' })).toBeNull();
    rerender(<MoveBinDialog open onOpenChange={() => {}} binName="Pasta" locations={[zeeland]} homeName="Home" onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Return home' }));
    fireEvent.click(screen.getByRole('button', { name: 'Return home' }));
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ mode: 'home' }));
  });
});

describe('MoveBinDialog within one location', () => {
  it('keeps the current location in the list, so a bin can go to another area of it', () => {
    const onConfirm = vi.fn();
    const home = { id: 'h', name: 'Home', bin_count: 3, area_count: 2 } as Location;
    render(<MoveBinDialog open onOpenChange={() => {}} binName="Pasta" locations={[home, zeeland]} currentLocationId="h" onConfirm={onConfirm} />);
    fireEvent.click(screen.getByText(/Home \(current, pick another area\)/));
    expect(screen.getByText('areas-of-h')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    expect(onConfirm).toHaveBeenCalledWith({ mode: 'temporary', locationId: 'h', areaId: null, backBy: '' });
  });
});

describe('AwayPill', () => {
  it('shows nothing for a bin at home and the home location when away', () => {
    expect(awayLabel({ home_location_id: null })).toBeNull();
    const { container } = render(<AwayPill bin={{ home_location_id: null }} />);
    expect(container).toBeEmptyDOMElement();
    expect(awayLabel({ home_location_id: 'h', home_location_name: 'Home', back_by_date: '2027-01-05' })).toBe('Away from Home, back by 2027-01-05');
  });

  it('knows when the back-by date has passed', () => {
    expect(isOverdue('2027-01-01', '2027-01-02')).toBe(true);
    expect(isOverdue('2027-01-02', '2027-01-02')).toBe(false);
    expect(isOverdue(null)).toBe(false);
  });
});

describe('history line for a moved bin', () => {
  it('describes a bin move', async () => {
    const { describeItemEvent } = await import('../BinDetailHistoryTab');
    expect(describeItemEvent({ action: 'bin_moved', item_name: 'Pasta box', quantity_delta: null, quantity_after: null, detail: 'Home → Zeeland (temporarily)' }))
      .toBe('Bin moved: Home → Zeeland (temporarily)');
  });
});
