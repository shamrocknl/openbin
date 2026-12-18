import { Minus, Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { expiryClass, expiryState, formatExpiry } from '@/features/stock/expiry';
import { parseBareQuantity } from '@/lib/itemQuantities';
import { cn } from '@/lib/utils';
import type { ItemKind } from '@/types';
import { ItemListActionMenu } from './ItemListActionMenu';
import { ACTIONS_COL_WIDTH, EXPIRY_COL_WIDTH, QTY_COL_WIDTH, ROW_BASE } from './itemListLayout';

type MenuProps = Parameters<typeof ItemListActionMenu>[0];

interface ItemListRowProps {
  text: string;
  quantity: number | null;
  kind?: ItemKind;
  /** Unit label next to the quantity (hidden for pcs). */
  unit?: string | null;
  /** Small second line: category and size. */
  subline?: string | null;
  outOfStock?: boolean;
  /** YYYY-MM-DD of a perishable item. */
  expiryDate?: string | null;
  /** Reserve the Expiry column (desktop) so rows line up. */
  showExpiryCol?: boolean;
  saved?: boolean;
  /** Inline − / + on the row. Omit to hide the stepper (e.g. while a bin is being created). */
  onStep?: (delta: number) => void;
  onSave: (value: string, quantity: number | null) => void;
  menu: MenuProps;
  /** Tapping the name opens the detail panel (instead of renaming in place). */
  onOpenDetails?: () => void;
  /** Multi-select mode: shows a checkbox before the name. */
  selection?: { checked: boolean; onToggle: () => void };
}

export function ItemListRow({ text, quantity, kind = 'durable', unit, subline, outOfStock, expiryDate, showExpiryCol, saved, onStep, onSave, menu, onOpenDetails, selection }: ItemListRowProps) {
  const [editValue, setEditValue] = useState(text);
  const [qtyDraft, setQtyDraft] = useState(quantity != null ? String(quantity) : '');
  // "committed" tracks the last reconciled value — used as the Escape-revert target,
  // the save-diff baseline, and the sentinel for detecting prop changes from the server.
  const committedNameRef = useRef(text);
  const committedQtyRef = useRef(quantity);

  if (text !== committedNameRef.current) {
    committedNameRef.current = text;
    setEditValue(text);
  }
  if (quantity !== committedQtyRef.current) {
    committedQtyRef.current = quantity;
    setQtyDraft(quantity != null ? String(quantity) : '');
  }

  const rowRef = useRef<HTMLDivElement>(null);

  function handleSave() {
    const trimmed = editValue.trim();
    const parsed = parseBareQuantity(qtyDraft);
    const finalQty = parsed != null && parsed >= 0
      ? parsed
      : (qtyDraft.trim() === '' ? null : committedQtyRef.current);
    if (!trimmed) return;
    if (trimmed === committedNameRef.current && finalQty === committedQtyRef.current) return;
    committedNameRef.current = trimmed;
    committedQtyRef.current = finalQty;
    onSave(trimmed, finalQty);
  }

  const current = quantity ?? 0;
  // Durable items never step down to 0; use "Used up" / "Remove" for those.
  const minusDisabled = kind === 'durable' ? current <= 1 : current <= 0;
  const stepBtn = 'shrink-0 flex items-center justify-center size-8 rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-active)] disabled:opacity-30 disabled:hover:bg-transparent transition-colors';

  return (
    <div
      ref={rowRef}
      className={cn(
        'group hover:bg-[var(--bg-hover)] transition-colors',
        ROW_BASE,
        outOfStock && 'opacity-55',
        saved && 'animate-save-flash'
      )}
    >
      {selection && (
        <Checkbox checked={selection.checked} onCheckedChange={selection.onToggle} aria-label={`Select ${text}`} />
      )}
      <div className="flex-1 min-w-0">
        {onOpenDetails ? (
          <button
            type="button"
            onClick={onOpenDetails}
            aria-label={`Open details for ${text}`}
            className={cn(
              'block w-full text-left bg-transparent text-[15px] text-[var(--text-primary)] leading-relaxed min-h-[1.5em] py-0.5 break-words',
              outOfStock && 'line-through decoration-[var(--text-tertiary)]',
            )}
          >
            {text}
          </button>
        ) : (
        <textarea
          rows={1}
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              (e.target as HTMLElement).blur();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setEditValue(committedNameRef.current);
              (e.target as HTMLElement).blur();
            }
          }}
          onBlur={() => {
            requestAnimationFrame(() => {
              if (!rowRef.current?.contains(document.activeElement)) handleSave();
            });
          }}
          className={cn(
            'w-full bg-transparent text-[15px] text-[var(--text-primary)] leading-relaxed outline-none resize-none [field-sizing:content] min-h-[1.5em]',
            outOfStock && 'line-through decoration-[var(--text-tertiary)]',
          )}
          aria-label="Item name"
        />
        )}
        {expiryDate && !outOfStock && (
          <span className={cn('sm:hidden block -mt-1 text-[12px]', expiryClass(expiryState(expiryDate)))}>
            Expires {formatExpiry(expiryDate)}
          </span>
        )}
        {(subline || outOfStock) && (
          <span className="block -mt-1 text-[12px] text-[var(--text-tertiary)] truncate">
            {outOfStock ? `Out of stock${subline ? ` · ${subline}` : ''}` : subline}
          </span>
        )}
      </div>

      {showExpiryCol && (
        <span
          data-testid="expiry-cell"
          className={cn(EXPIRY_COL_WIDTH, 'hidden sm:block text-[13px] text-right tabular-nums', !outOfStock && expiryClass(expiryState(expiryDate)))}
        >
          {expiryDate && !outOfStock ? formatExpiry(expiryDate) : ''}
        </span>
      )}
      {onStep && (
        <button
          type="button"
          aria-label="Decrease quantity"
          disabled={minusDisabled}
          onClick={() => onStep(-1)}
          className={stepBtn}
        >
          <Minus className="h-4 w-4" />
        </button>
      )}
      <div className={cn(QTY_COL_WIDTH, 'flex items-baseline justify-end gap-1')}>
        <input
          value={qtyDraft}
          onChange={(e) => setQtyDraft(e.target.value.replace(/[^0-9]/g, ''))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              (e.target as HTMLElement).blur();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setQtyDraft(committedQtyRef.current != null ? String(committedQtyRef.current) : '');
              (e.target as HTMLElement).blur();
            }
          }}
          onBlur={() => {
            requestAnimationFrame(() => {
              if (!rowRef.current?.contains(document.activeElement)) handleSave();
            });
          }}
          className="w-8 bg-transparent text-right text-[15px] text-[var(--text-primary)] leading-relaxed outline-none tabular-nums"
          inputMode="numeric"
          aria-label="Quantity"
        />
        {unit && <span className="text-[12px] text-[var(--text-tertiary)] truncate max-w-[40px]">{unit}</span>}
      </div>
      {onStep && (
        <button
          type="button"
          aria-label="Increase quantity"
          onClick={() => onStep(1)}
          className={stepBtn}
        >
          <Plus className="h-4 w-4" />
        </button>
      )}

      <div className={cn(ACTIONS_COL_WIDTH, 'inline-flex items-center justify-end')}>
        <ItemListActionMenu {...menu} />
      </div>
    </div>
  );
}
