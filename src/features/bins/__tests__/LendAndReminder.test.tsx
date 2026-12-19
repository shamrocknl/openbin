import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardBinReminders } from '@/features/dashboard/DashboardBinReminders';
import type { Bin } from '@/types';
import { describeItemEvent } from '../BinDetailHistoryTab';
import { LentBanner, ReminderCard } from '../BinStatusBanners';
import { LendBinDialog } from '../LendBinDialog';
import { isLentOverdue, parseSeasonReminder, reminderWhen } from '../lendAndReminder';

const returnLentBin = vi.fn().mockResolvedValue(undefined);
const saveSeasonReminder = vi.fn().mockResolvedValue(undefined);
const moveBin = vi.fn().mockResolvedValue(undefined);
const due = vi.hoisted(() => ({ value: [] as unknown[] }));

vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/features/areas/AreaPicker', () => ({ AreaPicker: () => <div>areas</div> }));
vi.mock('@/features/locations/useLocations', () => ({ useLocationList: () => ({ locations: [{ id: 'home', name: 'Home' }] }) }));
vi.mock('../lendAndReminder', async (orig) => ({
  ...(await orig<typeof import('../lendAndReminder')>()),
  returnLentBin: (...a: unknown[]) => returnLentBin(...a),
  saveSeasonReminder: (...a: unknown[]) => saveSeasonReminder(...a),
}));
vi.mock('../useBins', () => ({ moveBin: (...a: unknown[]) => moveBin(...a) }));
vi.mock('../useLentBins', () => ({ useDueReminders: () => ({ reminders: due.value, isLoading: false }) }));

beforeEach(() => vi.clearAllMocks());

const bin = { id: 'b1', name: 'TEST-Box-Home', short_code: 'AAAAAA', location_id: 'home', items: [{ id: 'i', name: 'Plates' }] } as unknown as Bin;

describe('lending a bin', () => {
  it('asks who and back-by, then checks out', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<LendBinDialog open onOpenChange={() => {}} binName="the box" onConfirm={onConfirm} />);
    expect(screen.getByRole('button', { name: 'Check out' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Who'), { target: { value: 'Sam' } });
    fireEvent.change(screen.getByLabelText(/Back by/), { target: { value: '2027-01-05' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check out' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('Sam', '2027-01-05'));
  });

  it('shows Out with who and when, marks overdue and returns', () => {
    const lent = { ...bin, checked_out_to: 'Sam', checked_out_at: '2026-12-01 10:00:00', checked_out_back_by: '2020-01-01', checked_out_by_name: 'Mark' } as Bin;
    render(<LentBanner bin={lent} canWrite />);
    expect(screen.getByText(/Out with Sam/)).toBeInTheDocument();
    expect(screen.getByText('Overdue')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Returned' }));
    expect(returnLentBin).toHaveBeenCalledWith('b1');
  });

  it('shows nothing for a bin that is not lent, and no overdue before the date', () => {
    const { container } = render(<LentBanner bin={bin} canWrite />);
    expect(container).toBeEmptyDOMElement();
    expect(isLentOverdue('2027-01-02', '2027-01-02')).toBe(false);
    expect(isLentOverdue('2027-01-01', '2027-01-02')).toBe(true);
  });

  it('describes the History events', () => {
    expect(describeItemEvent({ action: 'bin_lent', item_name: 'x', quantity_delta: null, quantity_after: null, detail: 'to Sam' })).toBe('Lent out to Sam');
    expect(describeItemEvent({ action: 'bin_returned', item_name: 'x', quantity_delta: null, quantity_after: null, detail: 'from Sam' })).toBe('Returned from Sam');
  });
});

describe('season reminders', () => {
  const reminder = JSON.stringify({ message: 'Move in November', month: 11, day: 1, targetLocationId: 'home', targetAreaId: null });

  it('sets a reminder on a bin without one', async () => {
    render(<ReminderCard bin={bin} canWrite />);
    fireEvent.click(screen.getByRole('button', { name: 'Set reminder' }));
    fireEvent.change(screen.getByLabelText('Reminder'), { target: { value: 'Move in November' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saveSeasonReminder).toHaveBeenCalledWith('b1', expect.objectContaining({ message: 'Move in November', targetLocationId: 'home' })));
  });

  it('shows, changes and clears a saved reminder', () => {
    render(<ReminderCard bin={{ ...bin, season_reminder: reminder } as Bin} canWrite />);
    expect(screen.getByText('Move in November')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(saveSeasonReminder).toHaveBeenCalledWith('b1', null);
    expect(screen.getByRole('button', { name: 'Change' })).toBeInTheDocument();
  });

  it('parses and words a reminder', () => {
    expect(parseSeasonReminder(reminder)).toMatchObject({ month: 11, message: 'Move in November' });
    expect(parseSeasonReminder('nonsense')).toBeNull();
    expect(parseSeasonReminder(null)).toBeNull();
    expect(reminderWhen({ month: 11, day: 1 })).toBe('from November');
  });

  it('moves the bin temporarily from the dashboard with one tap', async () => {
    due.value = [{ ...bin, reminder: { message: 'Christmas to the living room', month: 11, day: 1, targetLocationId: 'home', targetAreaId: 'a1' }, target_location_name: 'Home', target_area_name: 'Living room' }];
    render(<MemoryRouter><DashboardBinReminders locationId="home" canWrite /></MemoryRouter>);
    expect(screen.getByText('Christmas to the living room')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    await waitFor(() => expect(moveBin).toHaveBeenCalledWith('b1', { mode: 'temporary', locationId: 'home', areaId: 'a1' }));
    due.value = [];
  });
});
