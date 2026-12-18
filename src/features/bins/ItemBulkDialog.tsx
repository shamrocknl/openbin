import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { OptionGroup } from '@/components/ui/option-group';
import { Select } from '@/components/ui/select';
import { useCategories } from '@/features/stock/useStockLists';
import type { ItemKind } from '@/types';

const KIND_OPTIONS = [
  { key: 'durable' as const, label: 'Durable' },
  { key: 'consumable' as const, label: 'Consumable' },
  { key: 'perishable' as const, label: 'Perishable' },
];

interface ItemBulkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'kind' | 'category';
  count: number;
  onConfirm: (value: { kind?: ItemKind; categoryId?: string | null }) => Promise<void> | void;
}

/** Set the kind or the category of all selected items in one go. */
export function ItemBulkDialog({ open, onOpenChange, mode, count, onConfirm }: ItemBulkDialogProps) {
  const { categories } = useCategories(open && mode === 'category');
  const [kind, setKind] = useState<ItemKind>('durable');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setKind('durable');
      setCategoryId(null);
      setBusy(false);
    }
  }, [open]);

  async function submit() {
    setBusy(true);
    try {
      await onConfirm(mode === 'kind' ? { kind } : { categoryId });
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  const options = [
    { value: null as string | null, label: 'No category' },
    ...categories.map((c) => ({ value: c.id as string | null, label: c.name })),
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{mode === 'kind' ? 'Set kind' : 'Set category'}</DialogTitle>
          <DialogDescription>For {count} selected {count === 1 ? 'item' : 'items'}.</DialogDescription>
        </DialogHeader>
        <div className="py-2">
          {mode === 'kind' ? (
            <OptionGroup options={KIND_OPTIONS} value={kind} onChange={setKind} aria-label="Kind" />
          ) : (
            <Select ariaLabel="Category" value={categoryId} options={options} onChange={setCategoryId} />
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={busy}>Apply</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
