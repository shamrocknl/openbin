import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useTerminology } from '@/lib/terminology';
import type { Location } from '@/types';
import { EMPTY_MOVE, type MoveChoice, MoveFields, moveChoiceValid } from './MoveFields';

interface MoveBinDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  binName: string;
  locations: Location[];
  /** Set while the bin is away: offers "Return home". */
  homeName?: string | null;
  /** Where the bin is now (kept in the list for an area-only move). */
  currentLocationId?: string | null;
  onConfirm: (choice: MoveChoice) => void;
}

export function MoveBinDialog({ open, onOpenChange, binName, locations, homeName, currentLocationId, onConfirm }: MoveBinDialogProps) {
  const t = useTerminology();
  const [choice, setChoice] = useState<MoveChoice>(EMPTY_MOVE);

  function handleOpenChange(next: boolean) {
    if (!next) setChoice(EMPTY_MOVE);
    onOpenChange(next);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Move to another {t.location} or {t.area}</DialogTitle>
          <DialogDescription>
            Where does the &apos;{binName}&apos; {t.bin} go?
          </DialogDescription>
        </DialogHeader>
        <MoveFields value={choice} onChange={setChoice} locations={locations} canReturnHome={!!homeName} homeName={homeName} currentLocationId={currentLocationId} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => onConfirm(choice)} disabled={!moveChoiceValid(choice)}>
            {choice.mode === 'home' ? 'Return home' : 'Move'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
