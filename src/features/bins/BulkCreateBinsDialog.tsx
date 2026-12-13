import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { AreaPicker } from '@/features/areas/AreaPicker';
import { useTerminology } from '@/lib/terminology';
import { getErrorMessage } from '@/lib/utils';
import type { Bin } from '@/types';
import { bulkCreateBins } from './useBins';

export const BULK_CREATE_MAX = 25;

interface BulkCreateBinsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locationId: string;
}

/**
 * Create a batch of empty, unnamed bins (e.g. a stack of moving boxes),
 * optionally going straight to printing their labels. Each bin only gets its 6-character code;
 * names and contents are added later when the bin is packed.
 */
export function BulkCreateBinsDialog({ open, onOpenChange, locationId }: BulkCreateBinsDialogProps) {
  const t = useTerminology();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [countText, setCountText] = useState('10');
  const [areaId, setAreaId] = useState<string | null>(null);
  const [startInactive, setStartInactive] = useState(true);

  const count = Number(countText);
  const countValid = Number.isInteger(count) && count >= 1 && count <= BULK_CREATE_MAX;

  const [submitting, setSubmittingMode] = useState<'create' | 'print' | null>(null);

  async function createBins(printLabels: boolean) {
    if (!countValid || submitting) return;
    setSubmittingMode(printLabels ? 'print' : 'create');
    try {
      const bins: Bin[] = await bulkCreateBins({ locationId, count, areaId, status: startInactive ? 'inactive' : 'active' });
      showToast({ message: `Created ${bins.length} ${bins.length === 1 ? t.bin : t.bins}`, variant: 'success' });
      onOpenChange(false);
      if (printLabels) navigate(`/print?ids=${bins.map((b) => b.id).join(',')}`);
    } catch (err) {
      showToast({ message: getErrorMessage(err, `Failed to create ${t.bins}`), variant: 'error' });
    } finally {
      setSubmittingMode(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{`Create empty ${t.bins}`}</DialogTitle>
          <DialogDescription>
            {`Create a batch of unnamed ${t.bins}, each with its own code, and optionally print their labels. Add contents when you pack them.`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); createBins(true); }} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="bulk-create-count" className="text-[13px]">{`Number of ${t.bins}`}</Label>
            <Input
              id="bulk-create-count"
              type="number"
              inputMode="numeric"
              min={1}
              max={BULK_CREATE_MAX}
              value={countText}
              onChange={(e) => setCountText(e.target.value)}
              aria-invalid={!countValid}
              autoFocus
            />
            {!countValid && (
              <p role="alert" className="text-[12px] text-[var(--destructive)]">{`Enter a number between 1 and ${BULK_CREATE_MAX}`}</p>
            )}
          </div>
          <div className="space-y-2">
            <Label className="text-[13px]">{`${t.Area} (optional)`}</Label>
            <AreaPicker locationId={locationId} value={areaId} onChange={setAreaId} />
          </div>
          <label htmlFor="bulk-create-inactive" className="row-spread gap-3 cursor-pointer">
            <span className="min-w-0">
              <span className="block text-[14px] text-[var(--text-primary)]">Start as inactive</span>
              <span className="block text-[12px] text-[var(--text-tertiary)]">{`Empty boxes that are not in use yet (e.g. folded). Activate them when you pack them.`}</span>
            </span>
            <Switch id="bulk-create-inactive" checked={startInactive} onCheckedChange={setStartInactive} />
          </label>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="button" variant="outline" disabled={!countValid || !!submitting} onClick={() => createBins(false)}>
              {submitting === 'create' ? 'Creating...' : 'Create'}
            </Button>
            <Button type="submit" disabled={!countValid || !!submitting}>
              {submitting === 'print' ? 'Creating...' : 'Create and print labels'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
