import { cn } from '@/lib/utils';
import type { BinItem } from '@/types';
import { QTY_COL_WIDTH, ROW_BASE } from './itemListLayout';

interface ItemListReadOnlyRowProps {
  item: BinItem;
  unit?: string | null;
  subline?: string | null;
}

export function ItemListReadOnlyRow({ item, unit, subline }: ItemListReadOnlyRowProps) {
  const outOfStock = item.status === 'out_of_stock' || item.quantity === 0;
  return (
    <div className={cn(ROW_BASE, outOfStock && 'opacity-55')}>
      <span className="flex-1 min-w-0 text-[15px] text-[var(--text-primary)] leading-relaxed">
        <span className={cn('block', outOfStock && 'line-through decoration-[var(--text-tertiary)]')}>{item.name}</span>
        {(subline || outOfStock) && (
          <span className="block text-[12px] text-[var(--text-tertiary)]">
            {outOfStock ? `Out of stock${subline ? ` · ${subline}` : ''}` : subline}
          </span>
        )}
      </span>
      {item.quantity != null && (
        <span className={cn(QTY_COL_WIDTH, 'text-right text-[15px] text-[var(--text-primary)] leading-relaxed tabular-nums')}>
          {item.quantity}
          {unit && <span className="ml-1 text-[12px] text-[var(--text-tertiary)]">{unit}</span>}
        </span>
      )}
    </div>
  );
}
