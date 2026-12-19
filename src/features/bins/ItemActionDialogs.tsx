import { useEffect, useState } from 'react';
import { BinPickerList } from '@/components/ui/bin-picker-list';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { LocationSelectList } from '@/features/locations/LocationSelectList';
import { useLocationList } from '@/features/locations/useLocations';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Location } from '@/types';

// ---------------------------------------------------------------------------
// Use… / Restock… — ask for an amount
// ---------------------------------------------------------------------------

interface ItemAmountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'use' | 'restock';
  itemName: string;
  unit?: string | null;
  /** Restock only: ask for the expiry date of the new batch (perishables). */
  askExpiry?: boolean;
  onConfirm: (amount: number, expiryDate?: string) => Promise<void> | void;
}

export function ItemAmountDialog({ open, onOpenChange, mode, itemName, unit, askExpiry, onConfirm }: ItemAmountDialogProps) {
  const [value, setValue] = useState('1');
  const [expiry, setExpiry] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setValue('1');
      setExpiry('');
      setBusy(false);
    }
  }, [open]);

  const amount = Number.parseInt(value, 10);
  const valid = Number.isFinite(amount) && amount >= 1;

  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    try {
      await onConfirm(amount, expiry || undefined);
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
        {mode === 'restock' && askExpiry && (
          <div className="pb-2 flex items-center gap-2">
            <label htmlFor="restock-expiry" className="text-[14px] text-[var(--text-secondary)]">New expiry date</label>
            <Input id="restock-expiry" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className="w-44" />
          </div>
        )}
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
// Delete… — permanent, with confirmation
// ---------------------------------------------------------------------------

interface DeleteItemDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemName: string;
  onConfirm: () => Promise<void> | void;
}

export function DeleteItemDialog({ open, onOpenChange, itemName, onConfirm }: DeleteItemDialogProps) {
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm();
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Delete {itemName} permanently?</DialogTitle>
          <DialogDescription>
            The item and its history are removed for good. This cannot be undone. Use Remove to keep the history.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button variant="destructive" onClick={submit} disabled={busy}>Delete permanently</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Bring next trip… — plan to take the item to another location
// ---------------------------------------------------------------------------

interface BringTripDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemName: string;
  locations: Location[];
  /** Current plan, if any. */
  current: string | null;
  onConfirm: (locationId: string | null) => Promise<void> | void;
}

export function BringTripDialog({ open, onOpenChange, itemName, locations, current, onConfirm }: BringTripDialogProps) {
  const [target, setTarget] = useState<string | null>(current);

  useEffect(() => {
    if (open) setTarget(current);
  }, [open, current]);

  async function submit(value: string | null) {
    await onConfirm(value);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Bring {itemName} next trip</DialogTitle>
          <DialogDescription>It shows up on the trip page of that location until it arrives.</DialogDescription>
        </DialogHeader>
        <LocationSelectList locations={locations} value={target} onChange={setTarget} emptyMessage="No other locations available" />
        <DialogFooter>
          {current && <Button variant="ghost" onClick={() => void submit(null)}>Clear plan</Button>}
          <Button onClick={() => void submit(target)} disabled={!target || target === current}>Plan it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Mounted only while open, so the location list is not fetched for every item list.
 * Offers every location except the one the bin is in (not the active location, which can differ).
 */
export function BringTripHost({ binId, itemName, current, onConfirm, onClose }: { binId?: string; itemName: string; current: string | null; onConfirm: (locationId: string | null) => Promise<void> | void; onClose: () => void }) {
  const { activeLocationId } = useAuth();
  const { locations } = useLocationList();
  const [binLocationId, setBinLocationId] = useState<string | null>(null);
  useEffect(() => {
    if (!binId) return;
    let cancelled = false;
    Promise.resolve(apiFetch<{ location_id?: string }>(`/api/bins/${binId}`))
      .then((b) => { if (!cancelled && b?.location_id) setBinLocationId(b.location_id); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [binId]);
  const from = binLocationId ?? activeLocationId;
  return (
    <BringTripDialog
      open
      onOpenChange={(v) => { if (!v) onClose(); }}
      itemName={itemName}
      locations={locations.filter((l) => l.id !== from)}
      current={current}
      onConfirm={onConfirm}
    />
  );
}
