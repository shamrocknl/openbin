import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '@/lib/api';
import { fallbackBinName, generateBinName } from '../generateBinName';

const mockApiFetch = vi.mocked(apiFetch);

function bin(items: string[]) {
  return { items: items.map((name, i) => ({ id: String(i), name, quantity: null })), tags: [], notes: '' };
}

describe('fallbackBinName', () => {
  it('lists up to three items', () => {
    expect(fallbackBinName(['Pans', 'Lids'])).toBe('Pans, Lids');
    expect(fallbackBinName(['Pans', 'Lids', 'Whisk', 'Blender'])).toBe('Pans, Lids, Whisk, …');
  });

  it('returns an empty string for no items', () => {
    expect(fallbackBinName([])).toBe('');
  });

  it('caps the length at 60 characters', () => {
    expect(fallbackBinName(['x'.repeat(80)]).length).toBeLessThanOrEqual(60);
  });
});

describe('generateBinName', () => {
  beforeEach(() => {
    mockApiFetch.mockReset();
  });

  it('uses the AI summary when available', async () => {
    mockApiFetch.mockResolvedValue({ name: 'Kitchen pans and lids' });
    await expect(generateBinName(bin(['Pans', 'Lids']), true)).resolves.toEqual({ name: 'Kitchen pans and lids', source: 'ai' });
  });

  it('falls back to items when AI fails', async () => {
    mockApiFetch.mockImplementation(() => Promise.reject(new Error('boom')));
    await expect(generateBinName(bin(['Pans', 'Lids']), true)).resolves.toEqual({ name: 'Pans, Lids', source: 'fallback' });
  });

  it('does not call the API when AI is off', async () => {
    await expect(generateBinName(bin(['Pans']), false)).resolves.toEqual({ name: 'Pans', source: 'fallback' });
    expect(mockApiFetch).not.toHaveBeenCalled();
  });
});
