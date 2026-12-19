import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bin } from '@/types';
import { BinDetailTabs } from '../BinDetailTabs';

vi.mock('@/lib/api', () => ({ apiFetch: vi.fn() }));
vi.mock('@/lib/auth', () => ({ useAuth: vi.fn(() => ({ activeLocationId: 'loc-1', token: 't' })) }));
vi.mock('../BinDetailContentsTab', () => ({
  BinDetailContentsTab: () => <div data-testid="tab-contents">contents</div>,
}));
vi.mock('../BinDetailFilesTab', () => ({
  BinDetailFilesTab: () => <div data-testid="tab-files">files</div>,
}));
vi.mock('../BinDetailNotesTab', () => ({
  BinDetailNotesTab: () => <div data-testid="tab-notes">notes</div>,
}));
vi.mock('../BinDetailHistoryTab', () => ({
  BinDetailHistoryTab: () => <div data-testid="tab-history">history</div>,
}));
vi.mock('../BinDetailInformationTab', () => ({
  BinDetailInformationTab: () => <div data-testid="tab-information">information</div>,
}));

const bin: Bin = {
  id: 'abc123', short_code: 'ABC123', location_id: 'loc-1', name: 'Test',
  area_id: null, area_name: '', items: [], notes: '', tags: [],
  icon: 'Package', color: '', card_style: '', created_by: 'u1',
  created_by_name: 'U', visibility: 'location', custom_fields: {},
  created_at: '', updated_at: '',
};

const baseProps = {
  bin,
  canEdit: true,
  quickAdd: {} as never,
  dictation: {} as never,
  canTranscribe: false,
  aiEnabled: false,
  customFields: [],
  photos: [],
  checkouts: [],
  autoSave: {
    savedFields: new Set<never>(), savingFields: new Set<never>(),
    saveName: vi.fn(), saveNotes: vi.fn(), saveTags: vi.fn(),
    saveAreaId: vi.fn(), saveIcon: vi.fn(), saveColor: vi.fn(),
    saveCardStyle: vi.fn(), saveVisibility: vi.fn(), saveCustomFields: vi.fn(),
    saveStatus: vi.fn(), saveTypeId: vi.fn(),
  } as never,
};

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('BinDetailTabs', () => {
  it('defaults to Contents tab', () => {
    render(<BinDetailTabs {...baseProps} />);
    expect(screen.getByTestId('tab-contents')).toBeInTheDocument();
    expect(screen.queryByTestId('tab-files')).toBeNull();
  });

  it('switches tabs', () => {
    render(<BinDetailTabs {...baseProps} />);
    fireEvent.click(screen.getByRole('tab', { name: /files/i }));
    expect(screen.getByTestId('tab-files')).toBeInTheDocument();
  });

  it('opens on Contents even when another tab was used last', () => {
    localStorage.setItem('openbin-detail-tab', 'history');
    render(<BinDetailTabs {...baseProps} />);
    expect(screen.getByTestId('tab-contents')).toBeInTheDocument();
  });

  it('returns to Contents when another bin is shown', () => {
    const { rerender } = render(<BinDetailTabs {...baseProps} />);
    fireEvent.click(screen.getByRole('tab', { name: /history/i }));
    expect(screen.getByTestId('tab-history')).toBeInTheDocument();
    rerender(<BinDetailTabs {...baseProps} bin={{ ...baseProps.bin, id: 'other' }} />);
    expect(screen.getByTestId('tab-contents')).toBeInTheDocument();
  });

  it('does not render an Appearance tab', () => {
    render(<BinDetailTabs {...baseProps} />);
    expect(screen.queryByRole('tab', { name: /appearance/i })).toBeNull();
  });

  it('switches tabs via arrow keys', () => {
    render(<BinDetailTabs {...baseProps} />);
    const contents = screen.getByRole('tab', { name: /contents/i });
    contents.focus();
    fireEvent.keyDown(contents, { key: 'ArrowRight' });
    expect(screen.getByTestId('tab-notes')).toBeInTheDocument();
  });

  it('switches tabs via number key 3', () => {
    render(<BinDetailTabs {...baseProps} />);
    fireEvent.keyDown(window, { key: '3' });
    expect(screen.getByTestId('tab-files')).toBeInTheDocument();
  });

  it('switches to Information tab via number key 4', () => {
    render(<BinDetailTabs {...baseProps} />);
    fireEvent.keyDown(window, { key: '4' });
    expect(screen.getByTestId('tab-information')).toBeInTheDocument();
  });

  it('does not bind number key 6 (no sixth tab)', () => {
    render(<BinDetailTabs {...baseProps} />);
    fireEvent.keyDown(window, { key: '6' });
    // Should remain on Contents
    expect(screen.getByTestId('tab-contents')).toBeInTheDocument();
  });
});
