import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BinNotesEditor } from '../BinNotesEditor';

function setup(value = '') {
  const onChange = vi.fn();
  render(<BinNotesEditor value={value} onChange={onChange} editable />);
  const editor = screen.getByLabelText('Notes');
  return { onChange, editor };
}

const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls[fn.mock.calls.length - 1]?.[0] as string;

describe('BinNotesEditor formatting', () => {
  it('applies a heading and saves it as Markdown', async () => {
    const { onChange } = setup('Title');
    fireEvent.click(await screen.findByLabelText('Heading'));
    await waitFor(() => expect(last(onChange)).toMatch(/^## Title/));
  });

  it('applies a bulleted list and saves it as Markdown', async () => {
    const { onChange } = setup('Item');
    fireEvent.click(await screen.findByLabelText('Bulleted list'));
    await waitFor(() => expect(last(onChange)).toMatch(/^[-*] Item/));
  });

  it('renders Markdown links as links', async () => {
    setup('See [docs](https://example.com)');
    const link = await screen.findByRole('link', { name: 'docs' });
    expect(link).toHaveAttribute('href', 'https://example.com');
  });

  it('turns a pasted URL into a link', async () => {
    const { onChange, editor } = setup('');
    editor.focus();
    const data = { getData: (t: string) => (t === 'text/plain' ? 'https://example.com/a' : ''), types: ['text/plain'] };
    await act(async () => {
      fireEvent.paste(editor, { clipboardData: data });
    });
    await waitFor(() => expect(last(onChange)).toMatch(/<https:\/\/example.com\/a>|\[https:\/\/example.com\/a\]\(https:\/\/example.com\/a\)/));
  });
});
