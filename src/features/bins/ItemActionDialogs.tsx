import { useEffect, useState } from 'react';
import { BinPickerList } from '@/components/ui/bin-picker-list';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { updateItemDetails } from '@/features/stock/itemActions';
import { useCategories, useUnits } from '@/features/stock/useStockLists';
import type { BinItem, ItemKind } from '@/types';

// ---------------------------------------------------------------------------
// Use… / Restock… — ask for an amount
// ---------------------------------------------------------------------------

interface ItemAmountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'use' | 'restock';
  itemName: string;
  unit?: string | null;
  onConfirm: (amount: number) => Promise<void> | void;
}

export function ItemAmountDialog({ open, onOpenChange, mode, itemName, unit, onConfirm }: ItemAmountDialogProps) {
  const [value, setValue] = useState('1');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setValue('1');
      setBusy(false);
    }
  }, [open]);

  const amount = Number.parseInt(value, 10);
  const valid = Number.isFinite(amount) && amount >= 1;

  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    try {
      await onConfirm(amount);
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{mode === 'use' ? 'Use' : 'Restock'} {itemName}</DialogTitle>
          <DialogDescription>
            {mode === 'use' ? 'How many did you use?' : 'How many did you add?'}
          </DialogDescription>
        </DialogHeader>
        <div className="py-2 flex items-center gap-2">
          <Input
            autoFocus
            inputMode="numeric"
            aria-label="Amount"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/[^0-9]/g, ''))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void submit();
              }
            }}
            className="w-28"
          />
          {unit && <span className="text-[14px] text-[var(--text-secondary)]">{unit}</span>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={!valid || busy}>
            {mode === 'use' ? 'Use' : 'Restock'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Move to… — pick another bin
// ---------------------------------------------------------------------------

interface MoveItemDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  binId: string;
  itemName: string;
  onConfirm: (toBinId: string) => Promise<void>;
}

export function MoveItemDialog({ open, onOpenChange, binId, itemName, onConfirm }: MoveItemDialogProps) {
  const [search, setSearch] = useState('');
  const [targetId, setTargetId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setSearch('');
      setTargetId(null);
      setBusy(false);
    }
  }, [open]);

  async function submit() {
    if (!targetId || busy) return;
    setBusy(true);
    try {
      await onConfirm(targetId);
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Move {itemName}</DialogTitle>
          <DialogDescription>Choose the bin it goes into.</DialogDescription>
        </DialogHeader>
        <BinPickerList
          excludeBinId={binId}
          selectedBinId={targetId}
          onSelect={setTargetId}
          search={search}
          onSearchChange={setSearch}
          paused={!open}
        />
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={!targetId || busy}>Move</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Edit details… — name, kind, quantity, category, unit, size
// ---------------------------------------------------------------------------

const KIND_OPTIONS: Array<{ value: ItemKind; label: string }> = [
  { value: 'durable', label: 'Durable (kept, can be lent)' },
  { value: 'consumable', label: 'Consumable (gets used up)' },
  { value: 'perishable', label: 'Perishable (used up, can expire)' },
];

interface ItemDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  binId: string;
  item: BinItem | null;
}

export function ItemDetailsDialog({ open, onOpenChange, binId, item }: ItemDetailsDialogProps) {
  const { showToast } = useToast();
  const { categories } = useCategories();
  const { units } = useUnits();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<ItemKind>('durable');
  const [quantity, setQuantity] = useState('1');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [unitId, setUnitId] = useState<string | null>(null);
  const [size, setSize] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && item) {
      setName(item.name);
      setKind(item.kind ?? 'durable');
      setQuantity(String(item.quantity ?? 1));
      setCategoryId(item.category_id ?? null);
      setUnitId(item.unit_id ?? null);
      setSize(item.size ?? '');
      setBusy(false);
    }
  }, [open, item]);

  const qty = Number.parseInt(quantity, 10);
  const valid = name.trim().length > 0 && Number.isFinite(qty) && qty >= 0;

  async function submit() {
    if (!item || !valid || busy) return;
    setBusy(true);
    try {
      await updateItemDetails(binId, item.id, {
        name: name.trim(),
        quantity: qty,
        kind,
        categoryId,
        unitId,
        size: size.trim() || null,
      });
      onOpenChange(false);
    } catch {
      showToast({ message: 'Failed to save item', variant: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const categoryOptions = [{ value: null as string | null, label: 'No category' }, ...categories.map((c) => ({ value: c.id as string | null, label: c.name }))];
  const unitOptions = [{ value: null as string | null, label: 'pcs' }, ...units.filter((u) => u.name !== 'pcs').map((u) => ({ value: u.id as string | null, label: u.name }))];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Item details</DialogTitle>
          <DialogDescription>What kind of item this is decides which actions it gets.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <FormField label="Name" htmlFor="item-name">
            <Input id="item-name" value={name} onChange={(e) => setName(e.target.value)} />
          </FormField>
          <FormField label="Kind" htmlFor="item-kind">
            <Select id="item-kind" ariaLabel="Kind" value={kind} options={KIND_OPTIONS} onChange={setKind} />
          </FormField>
          <div className="flex gap-3">
            <FormField label="Quantity" htmlFor="item-qty" className="w-28">
              <Input id="item-qty" inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/[^0-9]/g, ''))} />
            </FormField>
            <FormField label="Unit" htmlFor="item-unit" className="flex-1">
              <Select id="item-unit" ariaLabel="Unit" value={unitId} options={unitOptions} onChange={setUnitId} />
            </FormField>
          </div>
          <FormField label="Category" htmlFor="item-category">
            <Select id="item-category" ariaLabel="Category" value={categoryId} options={categoryOptions} onChange={setCategoryId} />
          </FormField>
          <FormField label="Size" htmlFor="item-size" hint="Clothes and shoes, e.g. 40, M, 152">
            <Input id="item-size" value={size} maxLength={40} onChange={(e) => setSize(e.target.value)} />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={!valid || busy}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
