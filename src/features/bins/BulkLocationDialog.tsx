import { useState } from 'react';
import { useLocationList } from '@/features/locations/useLocations';
import { useAuth } from '@/lib/auth';
import { BulkUpdateDialog } from '@/lib/bulk/BulkUpdateDialog';
import { EMPTY_MOVE, type MoveChoice, MoveFields, moveChoiceValid } from './MoveFields';
import { pluralizeBins } from './pluralizeBins';
import { moveBinsBulk } from './useBins';

interface BulkLocationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  binIds: string[];
  onDone: () => void;
}

export function BulkLocationDialog({ open, onOpenChange, binIds, onDone }: BulkLocationDialogProps) {
  const { activeLocationId } = useAuth();
  const { locations } = useLocationList();
  const otherLocations = locations.filter((l) => l.id !== activeLocationId);
  const [choice, setChoice] = useState<MoveChoice>(EMPTY_MOVE);

  async function apply(ids: string[]) {
    if (!moveChoiceValid(choice)) return;
    await moveBinsBulk(ids, choice);
    setChoice(EMPTY_MOVE);
  }

  return (
    <BulkUpdateDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Move to Location"
      description={`Move ${pluralizeBins(binIds.length)} to another location, or send them back home.`}
      selectedIds={binIds}
      onApply={apply}
      onApplied={onDone}
      applyDisabled={!moveChoiceValid(choice)}
      applyLabel={choice.mode === 'home' ? 'Return home' : 'Move'}
      loadingLabel="Moving..."
    >
      <MoveFields value={choice} onChange={setChoice} locations={otherLocations} canReturnHome />
    </BulkUpdateDialog>
  );
}
