import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface LendBinDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  binName: string;
  onConfirm: (to: string, backBy: string) => Promise<void> | void;
}

export function LendBinDialog({ open, onOpenChange, binName, onConfirm }: LendBinDialogProps) {
  const [to, setTo] = useState('');
  const [backBy, setBackBy] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setTo('');
      setBackBy('');
      setBusy(false);
    }
  }, [open]);

  async function submit() {
    if (!to.trim() || busy) return;
    setBusy(true);
    try {
      await onConfirm(to.trim(), backBy);
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Check out to a person</DialogTitle>
          <DialogDescription>Who borrows {binName}? Its items stay in the bin.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 py-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="lend-to">Who</Label>
            <Input id="lend-to" value={to} maxLength={80} autoFocus onChange={(e) => setTo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void submit(); }} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="lend-back">Back by (optional)</Label>
            <Input id="lend-back" type="date" className="w-48" value={backBy} onChange={(e) => setBackBy(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={!to.trim() || busy}>Check out</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
