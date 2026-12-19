import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_MOVE } from '../MoveFields';
import { moveWithUndo } from '../moveWithUndo';

const moveBin = vi.fn().mockResolvedValue(undefined);
const returnBinHome = vi.fn().mockResolvedValue(undefined);
vi.mock('../useBins', () => ({
  moveBin: (...a: unknown[]) => moveBin(...a),
  returnBinHome: (...a: unknown[]) => returnBinHome(...a),
}));

beforeEach(() => vi.clearAllMocks());

const here = { location_id: 'home', area_id: 'pantry', home_location_id: null };

describe('moveWithUndo', () => {
  it('undoes a permanent area move in the same location by going back to the previous area', async () => {
    const choice = { ...EMPTY_MOVE, mode: 'permanent' as const, locationId: 'home', areaId: 'living' };
    const { sameLocation, undo } = await moveWithUndo('b1', here, choice);
    expect(sameLocation).toBe(true);
    expect(moveBin).toHaveBeenCalledWith('b1', choice);
    await undo?.();
    expect(moveBin).toHaveBeenLastCalledWith('b1', { mode: 'permanent', locationId: 'home', areaId: 'pantry' });
  });

  it('goes back to no area when the bin had none', async () => {
    const { undo } = await moveWithUndo('b1', { ...here, area_id: null }, { ...EMPTY_MOVE, mode: 'permanent', locationId: 'home', areaId: 'living' });
    await undo?.();
    expect(moveBin).toHaveBeenLastCalledWith('b1', { mode: 'permanent', locationId: 'home', areaId: null });
  });

  it('undoes a first temporary move by returning home, and a move of a bin that was already away by moving it back', async () => {
    const temp = { ...EMPTY_MOVE, mode: 'temporary' as const, locationId: 'z', areaId: null };
    const first = await moveWithUndo('b1', here, temp);
    await first.undo?.();
    expect(returnBinHome).toHaveBeenCalledWith('b1');

    const away = { location_id: 'z', area_id: null, home_location_id: 'home' };
    const second = await moveWithUndo('b1', away, { ...temp, locationId: 'boat' });
    await second.undo?.();
    expect(moveBin).toHaveBeenLastCalledWith('b1', { mode: 'temporary', locationId: 'z', areaId: null });
  });

  it('has no undo for a move for good of a bin that is away, since that replaces its home', async () => {
    const { undo } = await moveWithUndo('b1', { location_id: 'z', area_id: null, home_location_id: 'home' }, { ...EMPTY_MOVE, mode: 'permanent', locationId: 'boat' });
    expect(undo).toBeNull();
  });

  it('has no undo for returning home', async () => {
    const { undo } = await moveWithUndo('b1', { ...here, home_location_id: 'home' }, { ...EMPTY_MOVE, mode: 'home' });
    expect(undo).toBeNull();
  });
});
