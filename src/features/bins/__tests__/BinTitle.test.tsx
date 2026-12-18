import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BinTitle } from '../BinTitle';

describe('BinTitle', () => {
  it('shows the name first and the code small next to it', () => {
    const { container } = render(<BinTitle bin={{ short_code: 'QWRBET', name: 'Camping box', status: 'active' }} />);
    expect(container.textContent?.startsWith('Camping box')).toBe(true);
    expect(screen.getByTestId('bin-code')).toHaveTextContent('QWRBET');
    expect(screen.getByTestId('bin-code').className).toContain('text-[0.72em]');
  });

  it('shows only the code when there is no name', () => {
    const { container } = render(<BinTitle bin={{ short_code: 'QWRBET', name: '', status: 'active' }} />);
    expect(container.textContent).toBe('QWRBET');
  });
});

describe('BinTitle expiry marker', () => {
  const base = { short_code: 'QWRBET', name: 'Pantry', status: 'active' as const };
  const day = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  it('is red when an item has expired, amber within 14 days, and absent otherwise', () => {
    const { rerender } = render(<BinTitle bin={{ ...base, earliest_expiry: day(-1) }} />);
    expect(screen.getByTestId('expiry-marker')).toHaveTextContent('Expired');
    rerender(<BinTitle bin={{ ...base, earliest_expiry: day(14) }} />);
    expect(screen.getByTestId('expiry-marker')).toHaveTextContent('Expires soon');
    rerender(<BinTitle bin={{ ...base, earliest_expiry: day(15) }} />);
    expect(screen.queryByTestId('expiry-marker')).toBeNull();
    rerender(<BinTitle bin={{ ...base, earliest_expiry: null }} />);
    expect(screen.queryByTestId('expiry-marker')).toBeNull();
  });
});
