import {
  ArrowRightLeft,
  Backpack,
  CircleSlash,
  ListPlus,
  Minus,
  PackageMinus,
  PackagePlus,
  Pencil,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { ActionMenu, MenuDivider, MenuItem } from '@/components/ui/action-menu';

interface ItemListActionMenuProps {
  /** Use one / Use… (consumable, perishable) */
  onUseOne?: () => void;
  onUseMany?: () => void;
  /** Restock… (consumable, perishable) */
  onRestock?: () => void;
  /** Gone, buy again */
  onUsedUp?: () => void;
  /** Gone, not needed again (kept in history) */
  onRemove?: () => void;
  onAddToList?: () => void;
  /** Check out (durable) / Return (checked-out durable) */
  onCheckout?: () => void;
  onReturn?: () => void;
  onMove?: () => void;
  /** Plan to bring the item to another location next trip */
  onBring?: () => void;
  onEdit?: () => void;
  /** Permanent: the item and its history are deleted (after a confirmation) */
  onDelete: () => void;
}

/**
 * Item menu. The button is always visible (not only on hover) so it works on a phone.
 * Entries name what happened to the item, not a database operation.
 */
export function ItemListActionMenu(props: ItemListActionMenuProps) {
  const { onUseOne, onUseMany, onRestock, onUsedUp, onRemove, onAddToList, onCheckout, onReturn, onMove, onBring, onEdit, onDelete } = props;
  const hasStock = onUseOne || onUseMany || onRestock;
  const hasGone = onUsedUp || onRemove || onAddToList;
  const hasLoan = onCheckout || onReturn;
  return (
    <ActionMenu
      triggerAriaLabel="Item actions"
      triggerClassName="shrink-0 flex items-center justify-center size-11 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors aria-expanded:text-[var(--text-primary)]"
      menuClassName="min-w-[190px]"
    >
      {onEdit && <MenuItem icon={Pencil} label="Edit details" onClick={onEdit} />}
      {onEdit && <MenuDivider />}
      {onUseOne && <MenuItem icon={Minus} label="Use one" onClick={onUseOne} />}
      {onUseMany && <MenuItem icon={PackageMinus} label="Use…" onClick={onUseMany} />}
      {onRestock && <MenuItem icon={PackagePlus} label="Restock…" onClick={onRestock} />}
      {hasStock && (hasGone || hasLoan || onMove || onEdit) && <MenuDivider />}
      {onCheckout && <MenuItem icon={PackageMinus} label="Check out" onClick={onCheckout} />}
      {onReturn && <MenuItem icon={Undo2} label="Return" onClick={onReturn} />}
      {onUsedUp && <MenuItem icon={CircleSlash} label="Used up" onClick={onUsedUp} />}
      {onAddToList && <MenuItem icon={ListPlus} label="Add to shopping list" onClick={onAddToList} />}
      {onMove && <MenuItem icon={ArrowRightLeft} label="Move to…" onClick={onMove} />}
      {onBring && <MenuItem icon={Backpack} label="Bring next trip…" onClick={onBring} />}
      {onRemove && <MenuItem icon={X} label="Remove" onClick={onRemove} />}
      <MenuDivider />
      <MenuItem icon={Trash2} label="Delete" onClick={onDelete} destructive />
    </ActionMenu>
  );
}
