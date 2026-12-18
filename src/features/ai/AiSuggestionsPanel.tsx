import { Check, RefreshCw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import type { AiSuggestedItem, AiSuggestions, BinItem } from '@/types';

export type AiSuggestionChanges = Partial<{ name: string; items: AiSuggestedItem[] }>;

function nameChanged(prev: AiSuggestions | null | undefined, suggestions: AiSuggestions): boolean {
  if (!prev) return false;
  return prev.name !== suggestions.name;
}

function itemsChanged(prev: AiSuggestions | null | undefined, suggestions: AiSuggestions): boolean {
  if (!prev) return false;
  const prevNames = prev.items.map((i) => `${i.name}:${i.quantity ?? ''}`).sort().join(',');
  const newNames = suggestions.items.map((i) => `${i.name}:${i.quantity ?? ''}`).sort().join(',');
  return prevNames !== newNames;
}

interface AiSuggestionsPanelProps {
  suggestions: AiSuggestions;
  previousResult?: AiSuggestions | null;
  currentName: string;
  currentItems: BinItem[];
  /** 'add' keeps what is in the bin and only offers items that are not there yet. */
  mode?: 'replace' | 'add';
  onApply: (changes: AiSuggestionChanges) => void;
  onDismiss: () => void;
}

export function AiSuggestionsPanel({
  suggestions,
  previousResult,
  currentName,
  currentItems,
  mode = 'replace',
  onApply,
  onDismiss,
}: AiSuggestionsPanelProps) {
  const isAdd = mode === 'add';
  const known = new Set(currentItems.map((i) => i.name.trim().toLowerCase()));
  const shownItems = isAdd ? suggestions.items.filter((i) => !known.has(i.name.trim().toLowerCase())) : suggestions.items;
  const alreadyThere = suggestions.items.length - shownItems.length;
  const isReanalysis = !!previousResult;
  const nameDidChange = isReanalysis && nameChanged(previousResult, suggestions);
  const itemsDidChange = isReanalysis && itemsChanged(previousResult, suggestions);
  const [acceptName, setAcceptName] = useState(true);
  const [acceptItems, setAcceptItems] = useState(true);

  const hasName = !isAdd && !!suggestions.name;
  const hasItems = shownItems.length > 0;

  function handleApply() {
    const changes: AiSuggestionChanges = {};
    if (acceptName && hasName) changes.name = suggestions.name;
    if (acceptItems && hasItems) changes.items = shownItems;
    onApply(changes);
  }

  const anySelected = (acceptName && hasName) || (acceptItems && hasItems);

  return (
    <Card>
      <CardContent className="space-y-4">
        <div>
          <Label className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
            AI Suggestions
          </Label>
          {isReanalysis ? (
            <div className="flex items-center gap-1.5 mt-1 text-[13px] text-[var(--accent)]">
              <RefreshCw className="h-3 w-3" />
              <span>Reanalysis complete — compare with previous results</span>
            </div>
          ) : (
            <p className="text-[13px] text-[var(--text-tertiary)] mt-0.5">
              {isAdd ? 'Items found in your photos. Existing items stay as they are.' : 'Select which suggestions to apply to this bin.'}
            </p>
          )}
        </div>

        {/* Name */}
        {hasName && (
          <button type="button" onClick={() => setAcceptName(!acceptName)} className="flex items-start gap-3 cursor-pointer text-left w-full">
            <span className={cn(
              'shrink-0 mt-1 h-4 w-4 rounded border-2 flex items-center justify-center transition-colors',
              acceptName ? 'bg-[var(--accent)] border-[var(--accent)]' : 'border-[var(--text-tertiary)] bg-transparent',
            )}>
              {acceptName && <Check className="h-3 w-3 text-[var(--text-on-accent)] animate-check-pop" strokeWidth={3} />}
            </span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="text-[13px] font-medium text-[var(--text-secondary)]">Name</p>
                {nameDidChange && (
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">Changed</Badge>
                )}
              </div>
              <p className="text-[15px] text-[var(--text-primary)] font-semibold">{suggestions.name}</p>
              <p className="text-[12px] text-[var(--text-tertiary)]">Current: {currentName}</p>
            </div>
          </button>
        )}

        {/* Items */}
        {hasItems && (
          <button type="button" onClick={() => setAcceptItems(!acceptItems)} className="flex items-start gap-3 cursor-pointer text-left w-full">
            <span className={cn(
              'shrink-0 mt-1 h-4 w-4 rounded border-2 flex items-center justify-center transition-colors',
              acceptItems ? 'bg-[var(--accent)] border-[var(--accent)]' : 'border-[var(--text-tertiary)] bg-transparent',
            )}>
              {acceptItems && <Check className="h-3 w-3 text-[var(--text-on-accent)] animate-check-pop" strokeWidth={3} />}
            </span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="text-[13px] font-medium text-[var(--text-secondary)]">Items</p>
                {itemsDidChange && (
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">Changed</Badge>
                )}
              </div>
              <ul className="mt-1 space-y-0.5">
                {shownItems.map((item, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: items may contain duplicates
                  <li key={i} className="text-[14px] text-[var(--text-primary)] flex items-start gap-1.5">
                    <span className="text-[var(--text-tertiary)]">•</span>
                    {item.quantity ? `${item.name} (×${item.quantity})` : item.name}
                    {item.expiry_date && <span className="text-[12px] text-[var(--text-tertiary)]">expires {item.expiry_date}</span>}
                  </li>
                ))}
              </ul>
              {isAdd && alreadyThere > 0 && (
                <p className="text-[12px] text-[var(--text-tertiary)] mt-1">
                  {alreadyThere} already in this bin, skipped
                </p>
              )}
              {!isAdd && currentItems.length > 0 && (
                <p className="text-[12px] text-[var(--text-tertiary)] mt-1">
                  Will replace current {currentItems.length} item{currentItems.length !== 1 ? 's' : ''}
                </p>
              )}
            </div>
          </button>
        )}

        {/* Buttons */}
        <div className="flex gap-2 justify-end pt-1">
          <Button
            variant="ghost"
            onClick={onDismiss}
          >
            Dismiss
          </Button>
          <Button
            onClick={handleApply}
            disabled={!anySelected}
          >
            {isAdd ? `Add ${shownItems.length} ${shownItems.length === 1 ? 'item' : 'items'}` : 'Apply Selected'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
