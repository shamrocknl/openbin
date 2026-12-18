import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Select } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { ICON_NAMES, resolveIcon } from '@/lib/iconMap';
import { usePermissions } from '@/lib/usePermissions';
import { getErrorMessage } from '@/lib/utils';
import type { BinType, Category, ItemKind, Unit } from '@/types';
import {
  createBinType,
  createCategory,
  createUnit,
  deleteBinType,
  deleteCategory,
  deleteUnit,
  updateBinType,
  updateCategory,
  updateUnit,
  useBinTypes,
  useCategories,
  useUnits,
} from './useStockLists';

type ListKind = 'category' | 'unit' | 'type';
type Row = Category | Unit | BinType;

interface EditorState {
  kind: ListKind;
  row: Row | null;
}

const KIND_OPTIONS: { value: ItemKind; label: string }[] = [
  { value: 'durable', label: 'Durable' },
  { value: 'consumable', label: 'Consumable' },
  { value: 'perishable', label: 'Perishable' },
];

const TITLES: Record<ListKind, string> = { category: 'Category', unit: 'Unit', type: 'Bin type' };

function usageCount(row: Row): number {
  return 'item_count' in row ? row.item_count : row.bin_count;
}

function EditorDialog({ state, rows, onClose }: { state: EditorState; rows: Row[]; onClose: () => void }) {
  const { showToast } = useToast();
  const { kind, row } = state;
  const [name, setName] = useState(row?.name ?? '');
  const [abbr, setAbbr] = useState(row && 'abbreviation' in row ? row.abbreviation : '');
  const [icon, setIcon] = useState(row && 'icon' in row ? row.icon : '');
  const [color, setColor] = useState(row && 'color' in row ? row.color : '');
  const [itemKind, setItemKind] = useState<ItemKind>(row && 'default_item_kind' in row ? row.default_item_kind : 'durable');
  const [mergeInto, setMergeInto] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      if (kind === 'category') {
        if (row) await updateCategory(row.id, { name: trimmed, color, icon });
        else await createCategory(trimmed, color, icon);
      } else if (kind === 'unit') {
        if (row) await updateUnit(row.id, { name: trimmed, abbreviation: abbr.trim() });
        else await createUnit(trimmed, abbr.trim());
      } else {
        const body = { name: trimmed, icon, color, defaultItemKind: itemKind };
        if (row) await updateBinType(row.id, body);
        else await createBinType(body);
      }
      onClose();
    } catch (err) {
      showToast({ message: getErrorMessage(err, 'Failed to save'), variant: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!row) return;
    setBusy(true);
    try {
      const target = mergeInto || undefined;
      if (kind === 'category') await deleteCategory(row.id, target);
      else if (kind === 'unit') await deleteUnit(row.id, target);
      else await deleteBinType(row.id, target);
      onClose();
    } catch (err) {
      showToast({ message: getErrorMessage(err, 'Failed to delete'), variant: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const others = rows.filter((r) => r.id !== row?.id);
  const used = row ? usageCount(row) : 0;
  const hasIcon = kind !== 'unit';

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{row ? `Edit ${TITLES[kind].toLowerCase()}` : `New ${TITLES[kind].toLowerCase()}`}</DialogTitle>
          <DialogDescription>Shared by all locations.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="list-name">Name</Label>
            <Input id="list-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          {kind === 'unit' && (
            <div className="space-y-1.5">
              <Label htmlFor="list-abbr">Abbreviation</Label>
              <Input id="list-abbr" value={abbr} onChange={(e) => setAbbr(e.target.value)} placeholder="e.g. kg" />
            </div>
          )}
          {hasIcon && (
            <div className="space-y-1.5">
              <Label>Icon</Label>
              <div className="flex flex-wrap gap-1.5">
                {ICON_NAMES.map((n) => {
                  const Icon = resolveIcon(n);
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-label={n}
                      aria-pressed={icon === n}
                      onClick={() => setIcon(n)}
                      className={`h-8 w-8 rounded-[var(--radius-sm)] flex items-center justify-center border ${icon === n ? 'border-[var(--accent)] bg-[var(--bg-active)]' : 'border-[var(--border-subtle)]'}`}
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {hasIcon && (
            <div className="space-y-1.5">
              <Label htmlFor="list-color">Colour</Label>
              <Input id="list-color" type="color" value={color || '#64748b'} onChange={(e) => setColor(e.target.value)} className="h-9 w-20 p-1" />
            </div>
          )}
          {kind === 'type' && (
            <div className="space-y-1.5">
              <Label>Default item kind</Label>
              <Select value={itemKind} ariaLabel="Default item kind" options={KIND_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} onChange={setItemKind} />
            </div>
          )}
          {row && confirmDelete && (
            <div className="space-y-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] p-3">
              <p className="text-[13px]">
                {used > 0 ? `${used} in use. Move them to another entry, or leave empty to clear.` : 'Not in use.'}
              </p>
              {used > 0 && (
                <Select
                  value={mergeInto}
                  ariaLabel="Merge into"
                  options={[{ value: '', label: 'None (clear)' }, ...others.map((o) => ({ value: o.id, label: o.name }))]}
                  onChange={setMergeInto}
                />
              )}
              <Button variant="destructive" size="sm" onClick={remove} disabled={busy}>Confirm delete</Button>
            </div>
          )}
        </div>
        <DialogFooter>
          {row && !confirmDelete && (
            <Button variant="ghost" onClick={() => setConfirmDelete(true)} className="mr-auto text-[var(--destructive)]">
              <Trash2 className="h-4 w-4 mr-1.5" /> Delete
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy || !name.trim()}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ListSection({ title, kind, rows, canEdit, onEdit }: {
  title: string;
  kind: ListKind;
  rows: Row[];
  canEdit: boolean;
  onEdit: (s: EditorState) => void;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {canEdit && (
          <Button size="sm" variant="outline" onClick={() => onEdit({ kind, row: null })}>
            <Plus className="h-4 w-4 mr-1" /> Add
          </Button>
        )}
      </div>
      <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
        {rows.length === 0 && <p className="p-3 text-[13px] text-[var(--text-tertiary)]">Nothing here yet.</p>}
        {rows.map((r) => {
          const Icon = 'icon' in r ? resolveIcon(r.icon) : null;
          return (
            <div key={r.id} className="flex items-center gap-3 px-3 py-2.5">
              {Icon && <Icon className="h-4 w-4 text-[var(--text-tertiary)]" style={'color' in r && r.color ? { color: r.color } : undefined} />}
              <span className="flex-1 truncate text-[14px]">{r.name}{'abbreviation' in r && r.abbreviation ? ` (${r.abbreviation})` : ''}</span>
              <span className="text-[12px] text-[var(--text-tertiary)]">{usageCount(r)} in use</span>
              {canEdit && (
                <Button size="icon-sm" variant="ghost" aria-label={`Edit ${r.name}`} onClick={() => onEdit({ kind, row: r })}>
                  <Pencil className="h-4 w-4" />
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function ListsPage() {
  const { canCreateBin } = usePermissions();
  const { categories } = useCategories();
  const { units } = useUnits();
  const { binTypes } = useBinTypes();
  const [editor, setEditor] = useState<EditorState | null>(null);

  const rowsFor = (k: ListKind): Row[] => (k === 'category' ? categories : k === 'unit' ? units : binTypes);

  return (
    <div className="page-content max-w-2xl space-y-8">
      <PageHeader title="Lists" />
      <p className="text-[13px] text-[var(--text-tertiary)]">Categories, units and bin types are shared by all locations.</p>
      <ListSection title="Bin types" kind="type" rows={binTypes} canEdit={canCreateBin} onEdit={setEditor} />
      <ListSection title="Categories" kind="category" rows={categories} canEdit={canCreateBin} onEdit={setEditor} />
      <ListSection title="Units" kind="unit" rows={units} canEdit={canCreateBin} onEdit={setEditor} />
      {editor && <EditorDialog key={`${editor.kind}-${editor.row?.id ?? 'new'}`} state={editor} rows={rowsFor(editor.kind)} onClose={() => setEditor(null)} />}
    </div>
  );
}
