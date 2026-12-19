import { describe, expect, it } from 'vitest';
import { buildBinBulkActions } from '../buildBinBulkActions';

const noop = () => {};
const actions = buildBinBulkActions({
  isAdmin: true, pinLabel: 'Pin', aiEnabled: false, aiGated: false, canCopyStyle: false, canPasteStyle: false, showPrint: false, showReorganize: false,
  onTag: noop, onMove: noop, onDelete: noop, onAppearance: noop, onVisibility: noop, onMoveLocation: noop, onPin: noop, onDuplicate: noop,
});

describe('buildBinBulkActions', () => {
  it('calls the area action "Set area" and keeps Move to Location under more actions', () => {
    expect(actions.find((a) => a.id === 'move')).toMatchObject({ label: 'Set area', group: 'primary' });
    expect(actions.find((a) => a.id === 'moveLocation')).toMatchObject({ label: 'Move to Location', group: 'more' });
    expect(actions.some((a) => a.label === 'Move')).toBe(false);
  });
});
