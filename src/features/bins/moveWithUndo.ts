import type { Bin } from '@/types';
import type { MoveChoice } from './MoveFields';
import { moveBin, returnBinHome } from './useBins';

type MovedBin = Pick<Bin, 'location_id' | 'area_id' | 'home_location_id'>;

/**
 * Move a bin and return how to take it back.
 * - "for a while" from home: return home
 * - "for a while" while already away: move back to the previous place, the home stays
 * - "for good" from home: move back to the previous location and area (also "no area")
 * - returning home, or "for good" while away (that replaces the home): no undo
 */
export async function moveWithUndo(id: string, bin: MovedBin, choice: MoveChoice): Promise<{ sameLocation: boolean; undo: (() => Promise<void>) | null }> {
  const sameLocation = choice.mode !== 'home' && choice.locationId === bin.location_id;
  const wasAway = !!bin.home_location_id;
  const previous = { locationId: bin.location_id, areaId: bin.area_id };
  await moveBin(id, choice);
  if (choice.mode === 'home' || (choice.mode === 'permanent' && wasAway)) return { sameLocation, undo: null };
  const undo = async () => {
    if (choice.mode === 'temporary' && !wasAway) await returnBinHome(id);
    else await moveBin(id, { mode: wasAway ? 'temporary' : 'permanent', ...previous });
  };
  return { sameLocation, undo };
}
