import { apiFetch } from '@/lib/api';
import type { Bin } from '@/types';

export const BIN_SUMMARY_MAX_LENGTH = 60;

/** Deterministic display name from the first few items — used when AI is off or fails. */
export function fallbackBinName(itemNames: string[], maxItems = 3): string {
  const names = itemNames.map((n) => n.trim()).filter(Boolean);
  if (names.length === 0) return '';
  const head = names.slice(0, maxItems).join(', ');
  const summary = names.length > maxItems ? `${head}, …` : head;
  return summary.length > BIN_SUMMARY_MAX_LENGTH ? `${summary.slice(0, BIN_SUMMARY_MAX_LENGTH - 1).trimEnd()}…` : summary;
}

export interface GeneratedBinName {
  name: string;
  source: 'ai' | 'fallback';
}

/**
 * Suggest a display name from a bin's current contents. Uses the configured
 * AI provider when `useAi` is true, otherwise (or on any AI error) falls back
 * to listing the first few items.
 */
export async function generateBinName(
  bin: Pick<Bin, 'items' | 'tags' | 'notes'>,
  useAi: boolean,
): Promise<GeneratedBinName> {
  const itemNames = bin.items.map((i) => i.name);
  if (itemNames.length === 0) return { name: '', source: 'fallback' };

  if (useAi) {
    try {
      const res = await apiFetch<{ name: string }>('/api/ai/summarize-bin', {
        method: 'POST',
        body: { items: itemNames, tags: bin.tags, notes: bin.notes },
      });
      if (res.name?.trim()) return { name: res.name.trim(), source: 'ai' };
    } catch {
      // fall through to the deterministic summary
    }
  }
  return { name: fallbackBinName(itemNames), source: 'fallback' };
}
