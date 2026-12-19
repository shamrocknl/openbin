import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { DashboardSettings } from '@/lib/dashboardSettings';
import { DashboardSettingsMenu } from '../DashboardSettingsMenu';

vi.mock('@/lib/userPreferences', () => ({
  useUserPreferences: () => ({ preferences: { checklist_eligible: false } }),
}));

const baseSettings: DashboardSettings = {
  showChecklist: true,
  showNeedsOrganizing: false,
  showSavedViews: true,
  showActivity: true,
  expiryDays: 14,
};

function renderMenu(overrides: { settings?: Partial<DashboardSettings>; onUpdate?: (p: Partial<DashboardSettings>) => void; onReset?: () => void } = {}) {
  const onUpdate = overrides.onUpdate ?? vi.fn();
  const onReset = overrides.onReset ?? vi.fn();
  const settings: DashboardSettings = { ...baseSettings, ...(overrides.settings ?? {}) };
  const result = render(<DashboardSettingsMenu settings={settings} onUpdate={onUpdate} onReset={onReset} />);
  fireEvent.click(screen.getByLabelText('Dashboard settings'));
  return { ...result, onUpdate, onReset };
}

describe('DashboardSettingsMenu', () => {
  it('renders each section toggle with role=switch and correct aria-checked', () => {
    renderMenu();
    expect(screen.getByRole('switch', { name: /organize banner/i })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('switch', { name: /saved searches/i })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: /activity/i })).toHaveAttribute('aria-checked', 'true');
  });

  it('no longer offers the removed sections', () => {
    renderMenu();
    expect(screen.queryByRole('switch', { name: /stats|pinned|recent scans|checked out/i })).not.toBeInTheDocument();
  });

  it('toggling a section tile calls onUpdate with the corresponding key', () => {
    const { onUpdate } = renderMenu();
    fireEvent.click(screen.getByRole('switch', { name: /organize banner/i }));
    expect(onUpdate).toHaveBeenCalledWith({ showNeedsOrganizing: true });
  });

  it('shows the expiry window and updates it with the slider', () => {
    const { onUpdate } = renderMenu({ settings: { expiryDays: 21 } });
    const slider = screen.getByLabelText(/days before expiry/i) as HTMLInputElement;
    expect(slider.value).toBe('21');
    expect(screen.getByText('21 d')).toBeInTheDocument();
    fireEvent.change(slider, { target: { value: '30' } });
    expect(onUpdate).toHaveBeenCalledWith({ expiryDays: 30 });
  });

  it('calls onReset and closes the popover when Reset is clicked', async () => {
    const { onReset } = renderMenu();
    expect(screen.getByText(/^sections$/i)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/reset to defaults/i));
    expect(onReset).toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByText(/^sections$/i)).not.toBeInTheDocument();
    });
  });

  it('hides the reset footer when onReset is not provided', () => {
    render(<DashboardSettingsMenu settings={baseSettings} onUpdate={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('Dashboard settings'));
    expect(screen.queryByText(/reset to defaults/i)).not.toBeInTheDocument();
  });
});
