import { fireEvent, render, screen } from '@testing-library/react';
import { Pencil, Trash2 } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { ActionMenu, MenuItem } from '../action-menu';

function Card({ count }: { count: number }) {
  return (
    <div data-testid="card" style={{ overflow: 'hidden', height: 40 }}>
      {Array.from({ length: count }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static test rows
        <ActionMenu key={i} triggerClassName="t" triggerAriaLabel={`Item actions ${i}`}>
          <MenuItem icon={Pencil} label="Edit details" />
          <MenuItem icon={Trash2} label="Delete" />
        </ActionMenu>
      ))}
    </div>
  );
}

describe('ActionMenu is not clipped by its card', () => {
  for (const count of [1, 2, 10]) {
    it(`renders the open menu outside the overflow-hidden card with ${count} item(s)`, () => {
      render(<Card count={count} />);
      fireEvent.click(screen.getByRole('button', { name: 'Item actions 0' }));
      const menu = screen.getByRole('menu');
      expect(screen.getByTestId('card').contains(menu)).toBe(false);
      expect(menu.parentElement).toBe(document.body);
      expect(screen.getByText('Delete')).toBeTruthy();
    });
  }

  it('closes on an outside click but not on a click inside the menu', () => {
    render(<Card count={1} />);
    fireEvent.click(screen.getByRole('button', { name: 'Item actions 0' }));
    fireEvent.mouseDown(screen.getByRole('menu'));
    expect(screen.queryByRole('menu')).not.toBeNull();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
