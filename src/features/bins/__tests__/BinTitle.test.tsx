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
