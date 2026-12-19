import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { SearchInput } from '@/components/ui/search-input';
import { type SortDirection, SortHeader } from '@/components/ui/sort-header';
import { useToast } from '@/components/ui/toast';
import { checkoutItem, returnItem } from '@/features/checkouts/useCheckouts';
import { addItemsToShoppingList, removeFromShoppingList } from '@/features/shopping-list/useShoppingList';
import { setBringToLocation } from '@/features/stock/crossLocation';
import { expirySummary } from '@/features/stock/expiry';
import { consumeItem, markItemUsedUp, moveItem, removeItem, restockItem, restoreItem, updateItemsKindCategory } from '@/features/stock/itemActions';
import { unitLabel, useCategories, useUnits } from '@/features/stock/useStockLists';
import { Events, notify } from '@/lib/eventBus';
import { cn } from '@/lib/utils';
import type { BinItem, ItemCheckout, ItemKind } from '@/types';
import { BringTripHost, DeleteItemDialog, ItemAmountDialog, MoveItemDialog } from './ItemActionDialogs';
import { ItemBulkDialog } from './ItemBulkDialog';
import { ItemDetailPanel } from './ItemDetailPanel';
import { ItemListCheckoutRow } from './ItemListCheckoutRow';
import { ItemListPagination } from './ItemListPagination';
import { ItemListReadOnlyRow } from './ItemListReadOnlyRow';
import { ItemListRow } from './ItemListRow';
import { ACTIONS_COL_WIDTH, EXPIRY_COL_WIDTH, QTY_COL_WIDTH, QTY_STEPPER_HEADER_WIDTH } from './itemListLayout';
import { type SortColumn, sortBinItems } from './itemListSort';
import { removeItemFromBin, renameItem, reorderItems, updateItemQuantity } from './useBins';
import { useItemPageSize } from './useItemPageSize';
import { useItemPagination } from './useItemPagination';

// Filter-search input appears once the bin has more than this many items.
// The page-size preference itself lives in Settings → Preferences → Display.
const FILTER_THRESHOLD = 15;

// How long Remove, Used up and Delete can be undone.
const UNDO_MS = 8000;

interface ItemListProps {
  items: BinItem[];
  binId?: string;
  readOnly?: boolean;
  hideWhenEmpty?: boolean;
  hideHeader?: boolean;
  checkouts?: ItemCheckout[];
  onItemsChange?: (items: BinItem[]) => void;
  headerExtra?: React.ReactNode;
  /** Node rendered inside the card below items, separated by a subtle divider.
   *  When set, the card renders even if there are no items (so the slot stays visible). */
  footerSlot?: React.ReactNode;
}

export function ItemList({ items, binId, readOnly, hideWhenEmpty, hideHeader, checkouts = [], onItemsChange, headerExtra, footerSlot }: ItemListProps) {
  const [sortColumn, setSortColumn] = useState<SortColumn>('');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const { showToast, updateToast } = useToast();
  const [pendingDeleteIds, setPendingDeleteIds] = useState<Set<string>>(new Set());
  const pendingDeletesRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const deleteBatchRef = useRef<{ toastId: number; ids: Set<string> } | null>(null);

  const { categories } = useCategories(binId != null);
  const { units } = useUnits(binId != null);
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const unitById = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const [amountDialog, setAmountDialog] = useState<{ itemId: string; mode: 'use' | 'restock' } | null>(null);
  const [moveItemId, setMoveItemId] = useState<string | null>(null);
  const [deleteItemId, setDeleteItemId] = useState<string | null>(null);
  const [bringItemId, setBringItemId] = useState<string | null>(null);
  const [editItemId, setEditItemId] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkMode, setBulkMode] = useState<'kind' | 'category' | null>(null);

  const checkoutMap = useMemo(() => {
    const map = new Map<string, ItemCheckout>();
    for (const co of checkouts) map.set(co.item_id, co);
    return map;
  }, [checkouts]);

  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const savedTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  function markSaved(itemId: string) {
    setSavedIds(prev => new Set(prev).add(itemId));
    const existing = savedTimersRef.current.get(itemId);
    if (existing) clearTimeout(existing);
    savedTimersRef.current.set(itemId, setTimeout(() => {
      setSavedIds(prev => { const next = new Set(prev); next.delete(itemId); return next; });
      savedTimersRef.current.delete(itemId);
    }, 600));
  }

  // View mode = binId set, parent doesn't control items.
  // Mutations update localItems immediately and persist quietly, skipping the full bin refetch.
  const viewMode = binId != null && !onItemsChange;
  const [localItems, setLocalItems] = useState(items);
  const prevItemsRef = useRef(items);
  if (items !== prevItemsRef.current) {
    prevItemsRef.current = items;
    setLocalItems(items);
  }
  const effectiveItems = viewMode ? localItems : items;

  const reorderTimerRef = useRef<ReturnType<typeof setTimeout>>();

  const displayItems = useMemo(() => {
    const visible = effectiveItems.filter((item) => !pendingDeleteIds.has(item.id));
    // Out-of-stock items keep their place in the bin but sort after everything in stock.
    const inStock = visible.filter((i) => i.quantity !== 0);
    const out = visible.filter((i) => i.quantity === 0);
    return out.length > 0 ? [...inStock, ...out] : visible;
  }, [effectiveItems, pendingDeleteIds]);

  const [filterQuery, setFilterQuery] = useState('');
  const showFilter = displayItems.length > FILTER_THRESHOLD;

  useEffect(() => {
    if (!showFilter) setFilterQuery('');
  }, [showFilter]);

  const filteredItems = useMemo(() => {
    if (!filterQuery) return displayItems;
    const lower = filterQuery.toLowerCase();
    return displayItems.filter((i) => i.name.toLowerCase().includes(lower));
  }, [displayItems, filterQuery]);

  const { pageSize } = useItemPageSize();
  const {
    page,
    setPage,
    totalPages,
    visibleItems,
    rangeStart,
    rangeEnd,
    jumpToLastPage,
  } = useItemPagination(filteredItems, pageSize, [filterQuery, sortColumn, sortDirection, pageSize]);

  // Jump to the last page whenever the upstream `items` count grows (i.e. the
  // parent/server added one). We intentionally watch the raw `items` prop, NOT
  // `effectiveItems` or `displayItems`: (a) adds only arrive via the prop in
  // both form- and view-mode, so `items` is the authoritative signal; (b)
  // `displayItems` grows when a pending delete is undone, and we must NOT jump
  // in that case — the user is actively trying to retrieve something, not add.
  const prevItemsLengthRef = useRef(items.length);
  useEffect(() => {
    if (items.length > prevItemsLengthRef.current) {
      jumpToLastPage();
    }
    prevItemsLengthRef.current = items.length;
  }, [items.length, jumpToLastPage]);

  const onItemsChangeRef = useRef(onItemsChange);
  onItemsChangeRef.current = onItemsChange;
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const handleHeaderSort = useCallback((column: string, direction: SortDirection) => {
    if (column !== 'name' && column !== 'qty') return;
    setSortColumn(column);
    setSortDirection(direction);
    const source = viewMode ? localItems : items;
    const sorted = sortBinItems(source, column, direction);
    if (onItemsChange) {
      onItemsChange(sorted);
      return;
    }
    if (!binId) return;
    setLocalItems(sorted);
    if (reorderTimerRef.current) clearTimeout(reorderTimerRef.current);
    reorderTimerRef.current = setTimeout(() => {
      reorderItems(binId, sorted.map((i) => i.id), { quiet: true }).catch(() => {
        showToast({ message: 'Failed to sort items', variant: 'error' });
      });
    }, 500);
  }, [items, localItems, viewMode, binId, onItemsChange, showToast]);

  async function handleSaveEdit(itemId: string, value: string, quantity: number | null) {
    const next = effectiveItems.map((i) => (i.id === itemId ? { ...i, name: value, quantity } : i));
    if (onItemsChange) {
      onItemsChange(next);
      markSaved(itemId);
      return;
    }
    if (!binId) return;
    setLocalItems(next);
    try {
      await renameItem(binId, itemId, value, quantity, { quiet: true });
      markSaved(itemId);
    } catch {
      setLocalItems(items);
      showToast({ message: 'Failed to update item', variant: 'error' });
    }
  }

  function handleDelete(itemId: string) {
    if (pendingDeleteIds.has(itemId)) return;
    // Snapshot at click time: if the item has an active checkout, the server's
    // FK CASCADE will remove the checkout row along with the item — we need to
    // nudge CHECKOUTS subscribers so the "N out" count refreshes.
    const hadCheckout = checkoutMap.has(itemId);
    setPendingDeleteIds((prev) => new Set(prev).add(itemId));

    const timerId = setTimeout(() => {
      pendingDeletesRef.current.delete(itemId);
      const batch = deleteBatchRef.current;
      if (batch) {
        batch.ids.delete(itemId);
        if (batch.ids.size === 0) deleteBatchRef.current = null;
      }
      const next = itemsRef.current.filter((i) => i.id !== itemId);
      if (onItemsChangeRef.current) {
        onItemsChangeRef.current(next);
        return;
      }
      setLocalItems(next);
      if (binId) {
        removeItemFromBin(binId, itemId, { quiet: true })
          .then(() => {
            if (hadCheckout) notify(Events.CHECKOUTS);
          })
          .catch(() => {
            setLocalItems(itemsRef.current);
            setPendingDeleteIds((prev) => { const n = new Set(prev); n.delete(itemId); return n; });
            showToast({ message: 'Failed to delete item', variant: 'error' });
          });
      }
    }, UNDO_MS);
    pendingDeletesRef.current.set(itemId, timerId);

    // Coalesce into the active batch (if any) so rapid deletes share one toast
    // with a single Undo. The batch lives as long as any pending delete in it.
    const isNewBatch = !deleteBatchRef.current;
    const batch = deleteBatchRef.current ?? { toastId: 0, ids: new Set<string>() };
    if (isNewBatch) deleteBatchRef.current = batch;
    batch.ids.add(itemId);

    const undo = () => {
      const ids = Array.from(batch.ids);
      for (const id of ids) {
        const pending = pendingDeletesRef.current.get(id);
        if (pending != null) {
          clearTimeout(pending);
          pendingDeletesRef.current.delete(id);
        }
      }
      batch.ids.clear();
      if (deleteBatchRef.current === batch) deleteBatchRef.current = null;
      setPendingDeleteIds((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
    };

    const count = batch.ids.size;
    const addToList = () => {
      if (!binId) return;
      const ids = Array.from(batch.ids);
      const names = ids
        .map((itemId) => itemsRef.current.find((i) => i.id === itemId)?.name)
        .filter((n): n is string => !!n);
      if (names.length === 0) return;
      void addItemsToShoppingList(binId, names)
        .then((entries) => {
          showToast({
            message: names.length === 1 ? 'Added to shopping list' : `Added ${names.length} to list`,
            variant: 'success',
            action: {
              label: 'Undo',
              onClick: () => {
                void Promise.all(entries.map((e) => removeFromShoppingList(e.id)));
              },
            },
          });
        })
        .catch(() => {
          showToast({ message: 'Failed to add to list', variant: 'error' });
        });
    };
    const payload = {
      message: count === 1 ? 'Item removed' : `${count} items removed`,
      duration: UNDO_MS + 500,
      action: { label: 'Undo', onClick: undo },
      secondaryAction: { label: count === 1 ? 'Add to list' : 'Add all to list', onClick: addToList },
    };
    if (isNewBatch) {
      batch.toastId = showToast(payload);
    } else {
      updateToast(batch.toastId, payload);
    }
  }

  function patchLocal(itemId: string, patch: Partial<BinItem>) {
    setLocalItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, ...patch } : i)));
  }

  /** Inline − / +: one tap changes the quantity and is saved quietly. */
  async function handleStep(itemId: string, delta: number) {
    if (!binId) return;
    const item = localItems.find((i) => i.id === itemId);
    if (!item) return;
    const before = item.quantity ?? 0;
    const after = Math.max(0, before + delta);
    if (after === before) return;
    patchLocal(itemId, { quantity: after, status: after === 0 ? 'out_of_stock' : 'in_stock' });
    try {
      await updateItemQuantity(binId, itemId, after, { quiet: true });
      markSaved(itemId);
    } catch {
      patchLocal(itemId, { quantity: before, status: before === 0 ? 'out_of_stock' : 'in_stock' });
      showToast({ message: 'Failed to update quantity', variant: 'error' });
    }
  }

  async function handleUse(itemId: string, amount: number) {
    if (!binId) return;
    try {
      const r = await consumeItem(binId, itemId, amount);
      patchLocal(itemId, { quantity: r.quantity, status: r.status });
    } catch {
      showToast({ message: 'Failed to use item', variant: 'error' });
    }
  }

  async function handleRestock(itemId: string, amount: number, expiryDate?: string) {
    if (!binId) return;
    try {
      const r = await restockItem(binId, itemId, amount, false, expiryDate);
      patchLocal(itemId, { quantity: r.quantity, status: r.status, ...(expiryDate ? { expiry_date: expiryDate } : {}) });
    } catch {
      showToast({ message: 'Failed to restock item', variant: 'error' });
    }
  }

  async function handleUsedUp(itemId: string) {
    if (!binId) return;
    const item = localItems.find((i) => i.id === itemId);
    if (!item) return;
    const previous = item.quantity ?? 0;
    try {
      const r = await markItemUsedUp(binId, itemId);
      patchLocal(itemId, { quantity: 0, status: 'out_of_stock' });
      showToast({
        message: `${item.name} used up — on the shopping list`,
        duration: UNDO_MS,
        action: {
          label: 'Undo',
          onClick: () => {
            void (async () => {
              try {
                await updateItemQuantity(binId, itemId, previous);
                if (r.shoppingListEntryId) await removeFromShoppingList(r.shoppingListEntryId);
              } catch {
                showToast({ message: 'Failed to undo', variant: 'error' });
              }
            })();
          },
        },
      });
    } catch {
      showToast({ message: 'Failed to mark as used up', variant: 'error' });
    }
  }

  async function handleDeletePermanently(itemId: string) {
    if (!binId) return;
    const item = localItems.find((i) => i.id === itemId);
    try {
      await removeItemFromBin(binId, itemId);
      setLocalItems((prev) => prev.filter((i) => i.id !== itemId));
      showToast({ message: `${item?.name ?? 'Item'} deleted permanently` });
    } catch {
      showToast({ message: 'Failed to delete item', variant: 'error' });
    }
  }

  async function handleRemoveKeepHistory(itemId: string) {
    if (!binId) return;
    const item = localItems.find((i) => i.id === itemId);
    try {
      await removeItem(binId, itemId);
      showToast({
        message: item ? `${item.name} removed` : 'Item removed',
        duration: UNDO_MS,
        action: {
          label: 'Undo',
          onClick: () => {
            restoreItem(binId, itemId).catch(() => showToast({ message: 'Failed to undo', variant: 'error' }));
          },
        },
      });
    } catch {
      showToast({ message: 'Failed to remove item', variant: 'error' });
    }
  }

  async function handleAddToListOnly(itemId: string) {
    if (!binId) return;
    const item = localItems.find((i) => i.id === itemId);
    if (!item) return;
    try {
      const entries = await addItemsToShoppingList(binId, [item.name]);
      showToast({
        message: 'Added to shopping list',
        variant: 'success',
        duration: UNDO_MS,
        action: {
          label: 'Undo',
          onClick: () => {
            void Promise.all(entries.map((e) => removeFromShoppingList(e.id)));
          },
        },
      });
    } catch {
      showToast({ message: 'Failed to add to list', variant: 'error' });
    }
  }

  async function handleMoveTo(itemId: string, toBinId: string) {
    if (!binId) return;
    try {
      await moveItem(binId, itemId, toBinId);
      showToast({ message: 'Item moved', variant: 'success' });
    } catch {
      showToast({ message: 'Failed to move item', variant: 'error' });
      throw new Error('move failed');
    }
  }

  async function handleCheckout(itemId: string) {
    if (!binId) return;
    try {
      await checkoutItem(binId, itemId);
      showToast({ message: 'Item checked out' });
    } catch {
      showToast({ message: 'Failed to check out item' });
    }
  }

  async function handleReturn(itemId: string) {
    if (!binId) return;
    try {
      await returnItem(binId, itemId);
      showToast({ message: 'Item returned' });
    } catch {
      showToast({ message: 'Failed to return item' });
    }
  }

  useEffect(() => {
    const pending = pendingDeletesRef;
    const saved = savedTimersRef;
    const reorder = reorderTimerRef;
    return () => {
      for (const t of saved.current.values()) clearTimeout(t);
      clearTimeout(reorder.current);

      const entries = [...pending.current.entries()];
      pending.current.clear();
      if (entries.length === 0) return;
      for (const [, timerId] of entries) clearTimeout(timerId);

      const ids = new Set(entries.map(([id]) => id));
      if (onItemsChangeRef.current) {
        onItemsChangeRef.current(itemsRef.current.filter((i) => !ids.has(i.id)));
      } else if (binId) {
        for (const id of ids) {
          removeItemFromBin(binId, id, { quiet: true }).catch(() => {});
        }
      }
    };
  }, [binId]);

  if (hideWhenEmpty && items.length === 0) return null;

  const itemWord = displayItems.length === 1 ? 'Item' : 'Items';
  const outOfStockCount = displayItems.filter((i) => i.quantity === 0).length;
  const expiryCounts = expirySummary(displayItems);
  const showExpiryCol = displayItems.some((i) => !!i.expiry_date);
  const headerCount = (filterQuery
    ? `${filteredItems.length} of ${displayItems.length} ${itemWord}`
    : `${displayItems.length} ${itemWord}`)
    + (outOfStockCount > 0 ? ` · ${outOfStockCount} out of stock` : '')
    + (expiryCounts.thisWeek > 0 ? ` · ${expiryCounts.thisWeek} expires this week` : '')
    + (expiryCounts.expired > 0 ? ` · ${expiryCounts.expired} expired` : '');
  const showSortHeaders = !readOnly && effectiveItems.length >= 2;

  function itemSubline(item: BinItem): string | null {
    const parts = [
      item.category_id ? categoryById.get(item.category_id)?.name : undefined,
      item.size ? `size ${item.size}` : undefined,
    ].filter((p): p is string => !!p);
    return parts.length > 0 ? parts.join(' · ') : null;
  }

  const amountItem = amountDialog ? effectiveItems.find((i) => i.id === amountDialog.itemId) : undefined;
  const bringItemRow = bringItemId ? effectiveItems.find((i) => i.id === bringItemId) : undefined;
  const deleteItemRow = deleteItemId ? effectiveItems.find((i) => i.id === deleteItemId) : undefined;
  const moveItemRow = moveItemId ? effectiveItems.find((i) => i.id === moveItemId) : undefined;
  const editItemRow = editItemId ? effectiveItems.find((i) => i.id === editItemId) : undefined;

  const canSelect = !readOnly && viewMode && displayItems.length >= 2;
  const selectedItems = displayItems.filter((i) => selectedIds.has(i.id));

  function toggleSelectMode() {
    setSelectMode((v) => !v);
    setSelectedIds(new Set());
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkApply(patch: { kind?: ItemKind; categoryId?: string | null }) {
    if (!binId) return;
    const { updated, failed } = await updateItemsKindCategory(binId, selectedItems.map((i) => ({ id: i.id, name: i.name })), patch);
    if (failed.length > 0) {
      showToast({ message: `Updated ${updated}. Could not change: ${failed.join(', ')} (checked out items must be returned first).`, variant: 'error' });
    } else {
      showToast({ message: `Updated ${updated} ${updated === 1 ? 'item' : 'items'}` });
    }
    setSelectMode(false);
    setSelectedIds(new Set());
  }

  return (
    <div>
      {!hideHeader && (
        <div className="row-spread mb-2 min-h-8">
          <Label>
            {headerCount}
            {checkouts.length > 0 && ` · ${checkouts.length} out`}
          </Label>
          {headerExtra && <span className="inline-flex items-center gap-1.5">{headerExtra}</span>}
        </div>
      )}

      {canSelect && (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant={selectMode ? 'secondary' : 'ghost'} onClick={toggleSelectMode}>
            {selectMode ? 'Done' : 'Select'}
          </Button>
          {selectMode && (
            <>
              <span className="text-[13px] text-[var(--text-tertiary)]">{selectedIds.size} selected</span>
              <Button type="button" size="sm" variant="outline" disabled={selectedIds.size === 0} onClick={() => setBulkMode('kind')}>Set kind</Button>
              <Button type="button" size="sm" variant="outline" disabled={selectedIds.size === 0} onClick={() => setBulkMode('category')}>Set category</Button>
            </>
          )}
        </div>
      )}

      {showFilter && (
        <div className="mb-2">
          <SearchInput
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            onClear={filterQuery ? () => setFilterQuery('') : undefined}
            placeholder="Filter items..."
          />
        </div>
      )}

      {displayItems.length === 0 && !footerSlot ? (
        <p className="text-[14px] text-[var(--text-tertiary)] py-2">
          {readOnly ? 'No items' : 'No items yet — add one below'}
        </p>
      ) : (
        <div className="rounded-[var(--radius-sm)] bg-[var(--bg-input)] border border-[var(--border-flat)] overflow-hidden">
          {displayItems.length > 0 && (
            <div className="row-tight min-h-[44px] px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-hover)]">
              {showSortHeaders ? (
                <>
                  <SortHeader label="Name" column="name" currentColumn={sortColumn} currentDirection={sortDirection} onSort={handleHeaderSort} className="flex-1" />
                  {showExpiryCol && (
                    <SortHeader label="Expiry" column="expiry" currentColumn={sortColumn} currentDirection={sortDirection} onSort={handleHeaderSort} className={cn(EXPIRY_COL_WIDTH, 'hidden sm:flex justify-end')} />
                  )}
                  <SortHeader label="Qty" column="qty" currentColumn={sortColumn} currentDirection={sortDirection} onSort={handleHeaderSort} defaultDirection="desc" className={cn(binId ? QTY_STEPPER_HEADER_WIDTH : QTY_COL_WIDTH, 'justify-end')} />
                </>
              ) : (
                <>
                  <span className="ui-col-header flex-1">Name</span>
                  {showExpiryCol && <span className={cn('ui-col-header', EXPIRY_COL_WIDTH, 'hidden sm:block text-right')}>Expiry</span>}
                  <span className={cn('ui-col-header', binId ? QTY_STEPPER_HEADER_WIDTH : QTY_COL_WIDTH, 'text-right')}>Qty</span>
                </>
              )}
              {!readOnly && (
                <span className={cn('ui-col-header', ACTIONS_COL_WIDTH, 'text-right')}><span className="sr-only">Actions</span></span>
              )}
            </div>
          )}
          {displayItems.length > 0 && (
            visibleItems.length === 0 && filterQuery ? (
              <p className="px-3.5 py-3 text-[14px] text-[var(--text-tertiary)] italic">
                No items match &ldquo;{filterQuery}&rdquo;
              </p>
            ) : (
              <div key={page} className="animate-page-enter">
                {visibleItems.map((item, i) => {
                  const checkout = checkoutMap.get(item.id);
                  let row: React.ReactNode;
                  if (checkout) {
                    row = (
                      <ItemListCheckoutRow
                        item={item}
                        checkout={checkout}
                        onReturn={!readOnly && binId ? () => handleReturn(item.id) : undefined}
                        onDelete={!readOnly ? () => handleDelete(item.id) : undefined}
                      />
                    );
                  } else if (readOnly) {
                    row = <ItemListReadOnlyRow item={item} unit={unitLabel(item.unit_id ? unitById.get(item.unit_id) : undefined)} subline={itemSubline(item)} />;
                  } else {
                    const kind = item.kind ?? 'durable';
                    const stocked = kind !== 'durable';
                    row = (
                      <ItemListRow
                        text={item.name}
                        quantity={item.quantity}
                        kind={kind}
                        unit={unitLabel(item.unit_id ? unitById.get(item.unit_id) : undefined)}
                        subline={itemSubline(item)}
                        outOfStock={item.quantity === 0}
                        expiryDate={item.expiry_date}
                        showExpiryCol={showExpiryCol}
                        saved={savedIds.has(item.id)}
                        onStep={binId ? (delta) => handleStep(item.id, delta) : undefined}
                        onSave={(value, qty) => handleSaveEdit(item.id, value, qty)}
                        onOpenDetails={binId ? () => setEditItemId(item.id) : undefined}
                        selection={selectMode ? { checked: selectedIds.has(item.id), onToggle: () => toggleSelected(item.id) } : undefined}
                        menu={{
                          onUseOne: binId && stocked && (item.quantity ?? 0) > 0 ? () => handleUse(item.id, 1) : undefined,
                          onUseMany: binId && stocked && (item.quantity ?? 0) > 0 ? () => setAmountDialog({ itemId: item.id, mode: 'use' }) : undefined,
                          onRestock: binId && stocked ? () => setAmountDialog({ itemId: item.id, mode: 'restock' }) : undefined,
                          onUsedUp: binId && item.quantity !== 0 ? () => handleUsedUp(item.id) : undefined,
                          onRemove: binId ? () => handleRemoveKeepHistory(item.id) : undefined,
                          onAddToList: binId ? () => handleAddToListOnly(item.id) : undefined,
                          onCheckout: binId && kind === 'durable' ? () => handleCheckout(item.id) : undefined,
                          onMove: binId ? () => setMoveItemId(item.id) : undefined,
                          onBring: binId ? () => setBringItemId(item.id) : undefined,
                          onEdit: binId ? () => setEditItemId(item.id) : undefined,
                          onDelete: () => (binId ? setDeleteItemId(item.id) : handleDelete(item.id)),
                        }}
                      />
                    );
                  }
                  return (
                    <div key={item.id}>
                      {i > 0 && <div className="h-px mx-3.5 bg-[var(--border-subtle)]" />}
                      {row}
                    </div>
                  );
                })}
              </div>
            )
          )}
          {footerSlot && (
            <>
              {displayItems.length > 0 && <div className="h-px mx-3.5 bg-[var(--border-subtle)]" />}
              {footerSlot}
            </>
          )}
          <ItemListPagination
            page={page}
            totalPages={totalPages}
            totalCount={filteredItems.length}
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            onPageChange={setPage}
            itemLabel={displayItems.length === 1 ? 'item' : 'items'}
          />
        </div>
      )}

      {binId && (
        <>
          <ItemAmountDialog
            open={amountDialog != null && amountItem != null}
            onOpenChange={(v) => { if (!v) setAmountDialog(null); }}
            mode={amountDialog?.mode ?? 'use'}
            itemName={amountItem?.name ?? ''}
            unit={unitLabel(amountItem?.unit_id ? unitById.get(amountItem.unit_id) : undefined)}
            askExpiry={amountItem?.kind === 'perishable'}
            onConfirm={(amount, expiry) => (amountDialog?.mode === 'restock'
              ? handleRestock(amountDialog.itemId, amount, expiry)
              : handleUse(amountDialog?.itemId ?? '', amount))}
          />
          {bringItemRow && (
            <BringTripHost
              binId={binId}
              itemName={bringItemRow.name}
              current={bringItemRow.bring_to_location_id ?? null}
              onClose={() => setBringItemId(null)}
              onConfirm={async (locationId) => {
                await setBringToLocation(binId, bringItemRow.id, locationId);
                patchLocal(bringItemRow.id, { bring_to_location_id: locationId });
              }}
            />
          )}
          <DeleteItemDialog
            open={deleteItemRow != null}
            onOpenChange={(v) => { if (!v) setDeleteItemId(null); }}
            itemName={deleteItemRow?.name ?? ''}
            onConfirm={() => handleDeletePermanently(deleteItemRow?.id ?? '')}
          />
          <MoveItemDialog
            open={moveItemRow != null}
            onOpenChange={(v) => { if (!v) setMoveItemId(null); }}
            binId={binId}
            itemName={moveItemRow?.name ?? ''}
            onConfirm={(toBinId) => handleMoveTo(moveItemRow?.id ?? '', toBinId)}
          />
          <ItemBulkDialog
            open={bulkMode != null}
            onOpenChange={(v) => { if (!v) setBulkMode(null); }}
            mode={bulkMode ?? 'kind'}
            count={selectedIds.size}
            onConfirm={handleBulkApply}
          />
          <ItemDetailPanel
            open={editItemRow != null}
            onOpenChange={(v) => { if (!v) setEditItemId(null); }}
            binId={binId}
            item={editItemRow ?? null}
          />
        </>
      )}
    </div>
  );
}
