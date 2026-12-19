import { useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import type { ItemEntry } from '@/features/items/useItems';
import { apiFetch } from '@/lib/api';
import { useDebounce } from '@/lib/useDebounce';
import { addToShoppingList } from './useShoppingList';

interface AddShoppingItemProps {
  locationId: string;
}

/**
 * "Add an item" with suggestions: typing shows matching items (name and bin). Choosing one links the
 * entry to that item's product and bin; pressing Add without choosing adds the typed text as it is.
 */
export function AddShoppingItem({ locationId }: AddShoppingItemProps) {
  const { showToast } = useToast();
  const listId = useId();
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<ItemEntry | null>(null);
  const [suggestions, setSuggestions] = useState<ItemEntry[]>([]);
  const [open, setOpen] = useState(false);
  const query = useDebounce(text.trim(), 250);

  useEffect(() => {
    if (chosen || query.length < 2) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    apiFetch<{ results: ItemEntry[] }>(`/api/items?location_id=${encodeURIComponent(locationId)}&q=${encodeURIComponent(query)}&limit=8`)
      .then((r) => {
        if (!cancelled) setSuggestions(r.results);
      })
      .catch(() => {
        if (!cancelled) setSuggestions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [query, locationId, chosen]);

  function choose(item: ItemEntry) {
    setChosen(item);
    setText(item.name);
    setSuggestions([]);
    setOpen(false);
  }

  async function add() {
    const name = text.trim();
    if (!name) return;
    try {
      await addToShoppingList(locationId, name, chosen?.bin_id ?? null, chosen?.product_id ?? null);
      setText('');
      setChosen(null);
      setSuggestions([]);
    } catch {
      showToast({ message: 'Failed to add', variant: 'error' });
    }
  }

  return (
    <div className="relative flex items-center gap-2">
      <Input
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setChosen(null);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void add();
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Add an item…"
        className="max-w-xs"
        role="combobox"
        aria-expanded={open && suggestions.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
      />
      <Button type="button" onClick={() => void add()} disabled={!text.trim()}>
        Add
      </Button>
      {open && suggestions.length > 0 && (
        <div
          id={listId}
          role="listbox"
          className="absolute left-0 top-full z-50 mt-1 max-h-64 w-full max-w-xs overflow-auto rounded-[var(--radius-md)] flat-popover py-1"
        >
          {suggestions.map((s) => (
            <button
              key={s.id}
              type="button"
              role="option"
              aria-selected={chosen?.id === s.id}
              className="flex w-full items-baseline justify-between gap-2 px-3 py-2 text-left text-[13px] hover:bg-[var(--bg-active)]"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(s)}
            >
              <span className="truncate text-[var(--text-primary)]">{s.name}</span>
              <span className="shrink-0 text-[12px] text-[var(--text-tertiary)]">in {s.bin_name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
