import { generateObject } from 'ai';
import type { AiProviderConfig } from './aiCaller.js';
import { mapSdkError } from './aiErrors.js';
import { BinSummarySchema } from './aiSchemas.js';
import { resolvePinnedFetch } from './aiSsrf.js';
import { createSdkModel } from './sdkProviderFactory.js';

export const BIN_SUMMARY_MAX_LENGTH = 60;

export interface SummarizeBinRequest {
  items: string[];
  tags?: string[];
  notes?: string;
}

export interface SummarizeBinOverrides {
  temperature?: number | null;
  top_p?: number | null;
  request_timeout?: number | null;
}

const SUMMARY_PROMPT = `You write short display names for storage containers (moving boxes, bins, totes).
Given the container's current contents, return a concise name that tells a person what is inside at a glance.
Rules:
- At most 6 words and ${BIN_SUMMARY_MAX_LENGTH} characters.
- Describe the contents, not the container (no "Box with ..." or "Bin of ...").
- Prefer a grouping word when items share a theme (e.g. "Kitchen pans and utensils"); otherwise list the 2-3 most important items.
- Write in the same language as the item names.
- No quotes, no trailing punctuation.`;

/** Deterministic fallback used when AI is unavailable: the first few item names. */
export function fallbackBinSummary(items: string[], maxItems = 3): string {
  const names = items.map((n) => n.trim()).filter(Boolean);
  if (names.length === 0) return '';
  const head = names.slice(0, maxItems).join(', ');
  const summary = names.length > maxItems ? `${head}, …` : head;
  return summary.length > BIN_SUMMARY_MAX_LENGTH ? `${summary.slice(0, BIN_SUMMARY_MAX_LENGTH - 1).trimEnd()}…` : summary;
}

export function cleanBinSummary(raw: string): string {
  const cleaned = raw.replace(/^["'\s]+|["'.\s]+$/g, '').replace(/\s+/g, ' ');
  return cleaned.length > BIN_SUMMARY_MAX_LENGTH ? `${cleaned.slice(0, BIN_SUMMARY_MAX_LENGTH - 1).trimEnd()}…` : cleaned;
}

export async function summarizeBin(
  config: AiProviderConfig,
  request: SummarizeBinRequest,
  overrides?: SummarizeBinOverrides,
): Promise<string> {
  const pinnedFetch = await resolvePinnedFetch(config.endpointUrl);
  const model = createSdkModel(config, pinnedFetch);

  const lines = [`Items: ${JSON.stringify(request.items.slice(0, 200))}`];
  if (request.tags && request.tags.length > 0) lines.push(`Tags: ${JSON.stringify(request.tags.slice(0, 50))}`);
  if (request.notes?.trim()) lines.push(`Notes: ${request.notes.trim().slice(0, 500)}`);

  try {
    const result = await generateObject({
      model,
      schema: BinSummarySchema,
      system: SUMMARY_PROMPT,
      messages: [{ role: 'user' as const, content: lines.join('\n') }],
      maxOutputTokens: 100,
      temperature: overrides?.temperature ?? 0.2,
      topP: overrides?.top_p ?? undefined,
      abortSignal: overrides?.request_timeout ? AbortSignal.timeout(overrides.request_timeout * 1000) : undefined,
    });
    return cleanBinSummary(result.object.name);
  } catch (err) {
    throw mapSdkError(err);
  }
}
