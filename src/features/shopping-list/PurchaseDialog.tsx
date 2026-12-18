import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { binLabel } from '@/lib/binLabel';
import { Events } from '@/lib/eventBus';
import { useListData } from '@/lib/useListQuery';
import type { Bin, ShoppingListEntry } from '@/types';
import type { PurchaseInput } from './useShoppingList';

interface PurchaseDialogProps {
  entry: ShoppingListEntry | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (entry: ShoppingListEntry, input: PurchaseInput) => Promise<void>;
}

/** Ticking an entry off: confirm the amount and the bin, and optionally a new expiry date. */
export function PurchaseDialog({ entry, onOpenChange, onConfirm }: PurchaseDialogProps) {
  const open = entry != null;
  const { data: bins } = useListData<Bin>(
    entry ? `/api/bins?location_id=${encodeURIComponent(entry.location_id)}&status=active` : null,
    [Events.BINS],
  );
  const [amount, setAmount] = useState('1');
  const [binId, setBinId] = useState<string | null>(null);
  const [expiry, setExpiry] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (entry) {
      setAmount(String(entry.amount_needed ?? 1));
      setBinId(entry.target_bin_id ?? entry.origin_bin_id ?? null);
      setExpiry('');
      setBusy(false);
    }
  }, [entry]);

  const n = Number.parseInt(amount, 10);
  const valid = Number.isFinite(n) && n >= 1;
  const unit = entry?.unit_abbreviation || entry?.unit_name || null;
  const options = [
    ...(binId && !bins.some((b) => b.id === binId) && entry?.target_bin_name
      ? [{ value: binId as string | null, label: entry.target_bin_name }]
      : []),
    ...bins.map((b) => ({ value: b.id as string | null, label: binLabel(b) })),
  ];

  async function submit() {
    if (!entry || !valid || busy) return;
    setBusy(true);
    try {
      await onConfirm(entry, {
        amount: n,
        ...(binId ? { binId } : {}),
        ...(expiry ? { expiryDate: expiry } : {}),
      });
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Bought {entry?.name}</DialogTitle>
          <DialogDescription>It goes back into a bin and the quantity goes up.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <FormField label="Amount bought" htmlFor="buy-amount">
            <div className="flex items-center gap-2">
              <Input
                id="buy-amount"
                autoFocus
                inputMode="numeric"
                className="w-28"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))}
              />
              {unit && <span className="text-[14px] text-[var(--text-secondary)]">{unit}</span>}
            </div>
          </FormField>
          <FormField label="Into bin" htmlFor="buy-bin">
            <Select id="buy-bin" ariaLabel="Into bin" value={binId} options={options} placeholder="Choose a bin" onChange={setBinId} />
          </FormField>
          <FormField label="New expiry date (optional)" htmlFor="buy-expiry" hint="For perishables. Replaces the date on that item.">
            <Input id="buy-expiry" type="date" className="w-48" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={!valid || busy}>Add to bin</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
