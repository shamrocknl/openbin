import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { deleteBinType, updateBinType, useBinTypes } from '@/features/stock/useStockLists';
import { getErrorMessage } from '@/lib/utils';

/** Rename bin types, or merge one into another (its bins follow). */
export function BinTypesSettings() {
  const { binTypes } = useBinTypes();
  const { showToast } = useToast();
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [merging, setMerging] = useState<{ id: string; target: string } | null>(null);

  async function rename() {
    if (!renaming || !renaming.name.trim()) return;
    try {
      await updateBinType(renaming.id, { name: renaming.name.trim() });
      setRenaming(null);
    } catch (err) {
      showToast({ message: getErrorMessage(err, 'Failed to rename'), variant: 'error' });
    }
  }

  async function merge() {
    if (!merging || !merging.target) return;
    try {
      await deleteBinType(merging.id, merging.target);
      setMerging(null);
      showToast({ message: 'Bin types merged' });
    } catch (err) {
      showToast({ message: getErrorMessage(err, 'Failed to merge'), variant: 'error' });
    }
  }

  if (binTypes.length === 0) return <p className="settings-hint">No bin types yet. Add them on the Lists page.</p>;

  return (
    <ul className="flex flex-col gap-2">
      {binTypes.map((type) => {
        const isRenaming = renaming?.id === type.id;
        const isMerging = merging?.id === type.id;
        return (
          <li key={type.id} className="rounded-[var(--radius-md)] border border-[var(--border-flat)] p-3">
            <div className="flex flex-wrap items-center gap-2">
              {isRenaming ? (
                <Input
                  aria-label={`New name for ${type.name}`}
                  value={renaming.name}
                  onChange={(e) => setRenaming({ id: type.id, name: e.target.value })}
                  onKeyDown={(e) => { if (e.key === 'Enter') rename(); }}
                  className="max-w-xs"
                  autoFocus
                />
              ) : (
                <span className="font-medium">{type.name}</span>
              )}
              <span className="settings-hint">{type.bin_count} bins</span>
              <div className="ml-auto flex gap-2">
                {isRenaming ? (
                  <>
                    <Button size="sm" onClick={rename}>Save</Button>
                    <Button size="sm" variant="ghost" onClick={() => setRenaming(null)}>Cancel</Button>
                  </>
                ) : (
                  <>
                    <Button size="sm" variant="outline" onClick={() => setRenaming({ id: type.id, name: type.name })}>Rename</Button>
                    {binTypes.length > 1 && (
                      <Button size="sm" variant="outline" onClick={() => setMerging({ id: type.id, target: '' })}>Merge into…</Button>
                    )}
                  </>
                )}
              </div>
            </div>
            {isMerging && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Merge ${type.name} into`}
                  className="h-9 rounded-[var(--radius-md)] border border-[var(--border-flat)] bg-transparent px-2 text-sm"
                  value={merging.target}
                  onChange={(e) => setMerging({ id: type.id, target: e.target.value })}
                >
                  <option value="">Choose a type…</option>
                  {binTypes.filter((t) => t.id !== type.id).map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
                <Button size="sm" variant="destructive" disabled={!merging.target} onClick={merge}>
                  Merge {type.bin_count} bins and remove "{type.name}"
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setMerging(null)}>Cancel</Button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
