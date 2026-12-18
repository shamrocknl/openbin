import { Check, Share2, ShoppingCart, X } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { BinIconBadge } from '@/components/ui/bin-icon-badge';
import { Button } from '@/components/ui/button';
import { Crossfade } from '@/components/ui/crossfade';
import { EmptyState } from '@/components/ui/empty-state';
import { Highlight } from '@/components/ui/highlight';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { SearchInput } from '@/components/ui/search-input';
import { Skeleton } from '@/components/ui/skeleton';
import { SkeletonList } from '@/components/ui/skeleton-list';
import { type SortDirection, SortHeader } from '@/components/ui/sort-header';
import { Table, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { Tooltip } from '@/components/ui/tooltip';
import { useLocationList } from '@/features/locations/useLocations';
import { useAuth } from '@/lib/auth';
import { resolveColor } from '@/lib/colorPalette';
import { resolveIcon } from '@/lib/iconMap';
import { useDebounce } from '@/lib/useDebounce';
import { usePermissions } from '@/lib/usePermissions';
import { useTableSearchParams } from '@/lib/useTableSearchParams';
import { cn } from '@/lib/utils';
import type { ShoppingListEntry } from '@/types';
import { PurchaseDialog } from './PurchaseDialog';
import { groupByCategory, shoppingListText } from './shoppingText';
import {
  addToShoppingList,
  markAsBought,
  type PurchaseInput,
  removeFromShoppingList,
  useAllShoppingList,
} from './useShoppingList';

type ShoppingSortColumn = 'alpha' | 'bin';

function sortEntries(
  entries: ShoppingListEntry[],
  column: ShoppingSortColumn,
  direction: SortDirection,
): ShoppingListEntry[] {
  const sorted = [...entries].sort((a, b) => {
    if (column === 'bin') {
      const aKey = a.target_bin_name ?? a.origin_bin_name ?? '￿';
      const bKey = b.target_bin_name ?? b.origin_bin_name ?? '￿';
      const cmp = aKey.localeCompare(bKey);
      if (cmp !== 0) return cmp;
      return a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name);
  });
  return direction === 'asc' ? sorted : sorted.reverse();
}

export function ShoppingListPage() {
  const { activeLocationId } = useAuth();
  const { canWrite } = usePermissions();
  const { showToast } = useToast();
  const locationId = activeLocationId ?? null;
  const { locations } = useLocationList();
  // Which location's list to show: the active one by default, or all of them.
  const [filter, setFilter] = useState<string | 'all' | null>(null);
  const shownLocation = filter === 'all' ? null : (filter ?? locationId);
  const { entries, isLoading } = useAllShoppingList(shownLocation);
  const [groupByCat, setGroupByCat] = useState(false);
  const [purchaseEntry, setPurchaseEntry] = useState<ShoppingListEntry | null>(null);
  const { search, sortColumn, sortDirection, setSearch, setSort } =
    useTableSearchParams<ShoppingSortColumn>('alpha');
  const debouncedSearch = useDebounce(search, 300);
  const [newName, setNewName] = useState('');

  const visibleEntries = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    const filtered = q
      ? entries.filter(
          (e) =>
            e.name.toLowerCase().includes(q) ||
            (e.origin_bin_name ?? '').toLowerCase().includes(q),
        )
      : entries;
    return sortEntries(filtered, sortColumn, sortDirection);
  }, [entries, debouncedSearch, sortColumn, sortDirection]);

  async function handleAdd() {
    const name = newName.trim();
    const target = shownLocation ?? locationId;
    if (!name || !target) return;
    try {
      await addToShoppingList(target, name);
      setNewName('');
    } catch {
      showToast({ message: 'Failed to add', variant: 'error' });
    }
  }

  async function handleBought(entry: ShoppingListEntry, input: PurchaseInput) {
    try {
      const result = await markAsBought(entry.id, input);
      if (result.restored) {
        showToast({
          message: `Added to ${entry.target_bin_name ?? entry.origin_bin_name ?? 'bin'}`,
          variant: 'success',
        });
      } else {
        showToast({ message: 'Marked bought' });
      }
    } catch {
      showToast({ message: 'Failed to mark bought', variant: 'error' });
      throw new Error('purchase failed');
    }
  }

  async function handleShare() {
    try {
      await navigator.clipboard.writeText(shoppingListText(visibleEntries));
      showToast({ message: 'Shopping list copied' });
    } catch {
      showToast({ message: 'Could not copy the list', variant: 'error' });
    }
  }

  async function handleRemove(entry: ShoppingListEntry) {
    try {
      await removeFromShoppingList(entry.id);
    } catch {
      showToast({ message: 'Failed to remove', variant: 'error' });
    }
  }

  return (
    <div className="page-content-wide">
      <PageHeader
        title="Shopping List"
        actions={
          canWrite && locationId ? (
            <div className="flex items-center gap-2">
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAdd();
                  }
                }}
                placeholder="Add an item…"
                className="max-w-xs"
              />
              <Button
                type="button"
                onClick={() => void handleAdd()}
                disabled={!newName.trim()}
              >
                Add
              </Button>
            </div>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-2 mb-3">
        {locations.length > 1 && (
          <fieldset className="flex flex-wrap gap-1 border-0 p-0 m-0">
            <legend className="sr-only">Location</legend>
            {[{ id: 'all', name: 'All locations' }, ...locations].map((l) => {
              const selected = (shownLocation ?? 'all') === l.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setFilter(l.id)}
                  className={cn(
                    'rounded-[var(--radius-full)] px-3 py-1 text-[13px] border transition-colors',
                    selected ? 'bg-[var(--accent)] text-white border-transparent' : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]',
                  )}
                >
                  {l.name}
                </button>
              );
            })}
          </fieldset>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Button type="button" size="sm" variant={groupByCat ? 'secondary' : 'ghost'} aria-pressed={groupByCat} onClick={() => setGroupByCat((v) => !v)}>
            Group by category
          </Button>
          {entries.length > 0 && (
            <Button type="button" size="sm" variant="ghost" onClick={() => void handleShare()}>
              <Share2 className="h-4 w-4 mr-1.5" /> Share
            </Button>
          )}
        </div>
      </div>

      {(entries.length > 0 || search) && (
        <SearchInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onClear={search ? () => setSearch('') : undefined}
          placeholder="Search items..."
        />
      )}

      <Crossfade
        isLoading={isLoading && entries.length === 0}
        skeleton={
          <div className="flex flex-col gap-4">
            <Skeleton className="h-10 w-full rounded-[var(--radius-sm)]" />
            <div className="flat-card rounded-[var(--radius-md)] overflow-hidden">
              <div className="flex items-center gap-3 px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-hover)]">
                <Skeleton className="h-4 w-10 flex-[2]" />
                <Skeleton className="h-4 w-8 flex-1 hidden sm:block" />
                <Skeleton className="h-4 w-10 shrink-0" />
                <Skeleton className="h-4 w-10 shrink-0" />
              </div>
              <SkeletonList count={6} className="gap-0">
                {(i) => (
                  <div
                    className={cn(
                      'px-3 py-2.5 flex items-center gap-3',
                      i < 5 && 'border-b border-[var(--border-subtle)]',
                    )}
                  >
                    <Skeleton
                      className={cn(
                        'h-4 flex-[2]',
                        i % 3 === 0 ? 'w-2/3' : i % 3 === 1 ? 'w-1/2' : 'w-3/5',
                      )}
                    />
                    <div className="flex-1 min-w-0 items-center gap-2 hidden sm:flex">
                      <Skeleton className="h-5 w-5 rounded-[var(--radius-xs)] shrink-0" />
                      <Skeleton className={cn('h-4', i % 2 === 0 ? 'w-1/2' : 'w-2/5')} />
                    </div>
                    <Skeleton className="h-8 w-8 rounded-[var(--radius-sm)] shrink-0" />
                    <Skeleton className="h-8 w-8 rounded-[var(--radius-sm)] shrink-0" />
                  </div>
                )}
              </SkeletonList>
            </div>
          </div>
        }
      >
        {visibleEntries.length === 0 ? (
          <EmptyState
            icon={ShoppingCart}
            title={search ? 'No items match your search' : 'No items on your shopping list'}
            subtitle={
              search
                ? 'Try a different search term'
                : "When you remove an item from a bin, the undo toast offers an 'Add to list' shortcut. Items you add here also show up."
            }
            variant={search ? 'search' : undefined}
          />
        ) : (
          <Table>
            <TableHeader>
              <SortHeader
                label="Item"
                column="alpha"
                currentColumn={sortColumn}
                currentDirection={sortDirection}
                onSort={setSort}
                className="flex-[2]"
              />
              <SortHeader
                label="Bin"
                column="bin"
                currentColumn={sortColumn}
                currentDirection={sortDirection}
                onSort={setSort}
                className="hidden sm:flex flex-1"
              />
              {canWrite && <span className="w-10 shrink-0" />}
              {canWrite && <span className="w-10 shrink-0" />}
            </TableHeader>

            {(groupByCat ? groupByCategory(visibleEntries) : [{ category: '', entries: visibleEntries }]).map((group) => (
              <Fragment key={group.category || 'all'}>
                {group.category && (
                  <div className="px-3 pt-3 pb-1 ui-eyebrow">{group.category}</div>
                )}
                {group.entries.map((entry) => {
              const BinIcon = resolveIcon(entry.origin_bin_icon ?? '');
              const colorPreset = entry.origin_bin_color
                ? resolveColor(entry.origin_bin_color)
                : undefined;
              return (
                <TableRow key={entry.id} className="cursor-default">
                  <div className="flex-[2] min-w-0">
                    <span className="truncate font-medium text-[14px] text-[var(--text-primary)] block">
                      <Highlight text={entry.name} query={debouncedSearch} />
                      {(entry.amount_needed ?? 1) > 1 || entry.unit_abbreviation ? (
                        <span className="ml-1.5 font-normal text-[var(--text-secondary)]" data-testid="amount">
                          ×{entry.amount_needed ?? 1}
                          {entry.unit_abbreviation && entry.unit_name !== 'pcs' ? ` ${entry.unit_abbreviation}` : ''}
                        </span>
                      ) : null}
                    </span>
                    {(shownLocation == null && entry.location_name) || entry.source === 'automatic' ? (
                      <span className="block truncate text-[12px] text-[var(--text-tertiary)]">
                        {[shownLocation == null ? entry.location_name : null, entry.source === 'automatic' ? 'Below minimum' : null].filter(Boolean).join(' · ')}
                      </span>
                    ) : null}
                  </div>
                  <div
                    className={cn(
                      'hidden sm:flex flex-1 min-w-0 items-center gap-2',
                      entry.origin_bin_trashed && 'opacity-60',
                    )}
                  >
                    {entry.target_bin_id || entry.origin_bin_id ? (
                      <>
                        <BinIconBadge icon={BinIcon} colorPreset={colorPreset} />
                        <span className="truncate text-[13px] text-[var(--text-tertiary)]">
                          <Highlight
                            text={entry.target_bin_name ?? entry.origin_bin_name ?? ''}
                            query={debouncedSearch}
                          />
                        </span>
                      </>
                    ) : (
                      <span className="text-[13px] text-[var(--text-tertiary)]">
                        &mdash;
                      </span>
                    )}
                  </div>
                  {canWrite && (
                    <div className="w-10 shrink-0 flex justify-end">
                      <Tooltip content="Mark bought">
                        <button
                          type="button"
                          onClick={() => setPurchaseEntry(entry)}
                          aria-label={`Mark ${entry.name} bought`}
                          className="h-9 w-9 rounded-[var(--radius-lg)] flex items-center justify-center text-green-700 dark:text-green-400 hover:bg-green-100 dark:hover:bg-green-900/30 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      </Tooltip>
                    </div>
                  )}
                  {canWrite && (
                    <div className="w-10 shrink-0 flex justify-end">
                      <Tooltip content="Remove">
                        <button
                          type="button"
                          onClick={() => void handleRemove(entry)}
                          aria-label={`Remove ${entry.name}`}
                          className="h-9 w-9 rounded-[var(--radius-lg)] flex items-center justify-center text-[var(--text-tertiary)] hover:bg-[var(--bg-active)] transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </Tooltip>
                    </div>
                  )}
                </TableRow>
              );
            })}
              </Fragment>
            ))}
          </Table>
        )}
      </Crossfade>

      <PurchaseDialog
        entry={purchaseEntry}
        onOpenChange={(v) => { if (!v) setPurchaseEntry(null); }}
        onConfirm={handleBought}
      />
    </div>
  );
}
