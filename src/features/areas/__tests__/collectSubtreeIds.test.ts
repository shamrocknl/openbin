import { describe, expect, it } from 'vitest';
import type { Area } from '@/types';
import { collectSubtreeIds } from '../AreaDialogs';

function area(id: string, parent_id: string | null): Area {
  return { id, parent_id, name: id, location_id: 'loc', bin_count: 0, descendant_bin_count: 0, created_by: 'u', created_at: '', updated_at: '' } as Area;
}

describe('collectSubtreeIds', () => {
  it('returns the area and all its descendants', () => {
    const areas = [area('home', null), area('attic', 'home'), area('corner', 'attic'), area('zeeland', null), area('shed', 'zeeland')];
    expect([...collectSubtreeIds('home', areas)].sort()).toEqual(['attic', 'corner', 'home']);
  });

  it('returns only the area itself when it has no children', () => {
    const areas = [area('home', null), area('shed', null)];
    expect([...collectSubtreeIds('shed', areas)]).toEqual(['shed']);
  });
});
