import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BinItem } from '@/types';
import { AiSuggestionsPanel } from '../AiSuggestionsPanel';

const current: BinItem[] = [{ id: 'i1', name: 'Rope', quantity: 1 }];

describe('AiSuggestionsPanel add mode', () => {
  it('only offers new items, keeps the name alone, and shows expiry dates', () => {
    const onApply = vi.fn();
    render(
      <AiSuggestionsPanel
        mode="add"
        suggestions={{
          name: 'Whatever',
          items: [
            { name: 'rope ', quantity: 1 },
            { name: 'Milk', quantity: 2, expiry_date: '2030-01-05' },
          ],
        }}
        currentName="Pantry"
        currentItems={current}
        onApply={onApply}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.queryByText('Whatever')).toBeNull();
    expect(screen.getByText(/1 already in this bin/)).toBeTruthy();
    expect(screen.getByText(/expires 2030-01-05/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 item' }));
    expect(onApply).toHaveBeenCalledWith({ items: [{ name: 'Milk', quantity: 2, expiry_date: '2030-01-05' }] });
  });
});
