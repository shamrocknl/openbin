import { apiFetch } from '@/lib/api';
import { Events, notify } from '@/lib/eventBus';
import { useListData } from '@/lib/useListQuery';
import type { BinType, Category, ItemKind, Unit } from '@/types';

/** Shared (all locations) lists: item categories, units and bin types. */

/** `enabled = false` skips the request (form mode, signed-out views). */
export function useCategories(enabled = true) {
  const { data, isLoading } = useListData<Category>(enabled ? '/api/categories' : null, [Events.STOCK_LISTS]);
  return { categories: data, isLoading };
}

export function useUnits(enabled = true) {
  const { data, isLoading } = useListData<Unit>(enabled ? '/api/units' : null, [Events.STOCK_LISTS]);
  return { units: data, isLoading };
}

export function useBinTypes(enabled = true) {
  const { data, isLoading } = useListData<BinType>(enabled ? '/api/bin-types' : null, [Events.STOCK_LISTS]);
  return { binTypes: data, isLoading };
}

type ListPath = 'categories' | 'units' | 'bin-types';

async function createRow<T>(path: ListPath, body: Record<string, unknown>): Promise<T> {
  const row = await apiFetch<T>(`/api/${path}`, { method: 'POST', body });
  notify(Events.STOCK_LISTS);
  return row;
}

async function updateRow<T>(path: ListPath, id: string, body: Record<string, unknown>): Promise<T> {
  const row = await apiFetch<T>(`/api/${path}/${id}`, { method: 'PUT', body });
  notify(Events.STOCK_LISTS);
  notify(Events.BINS);
  return row;
}

/** Delete a row; when `mergeInto` is given, everything that used it moves to that row first. */
async function deleteRow(path: ListPath, id: string, mergeInto?: string): Promise<void> {
  const qs = mergeInto ? `?mergeInto=${encodeURIComponent(mergeInto)}` : '';
  await apiFetch(`/api/${path}/${id}${qs}`, { method: 'DELETE' });
  notify(Events.STOCK_LISTS);
  notify(Events.BINS);
}

export const createCategory = (name: string, color = '', icon = '') => createRow<Category>('categories', { name, color, icon });
export const updateCategory = (id: string, body: { name?: string; color?: string; icon?: string }) => updateRow<Category>('categories', id, body);
export const deleteCategory = (id: string, mergeInto?: string) => deleteRow('categories', id, mergeInto);

export const createUnit = (name: string, abbreviation = '') => createRow<Unit>('units', { name, abbreviation });
export const updateUnit = (id: string, body: { name?: string; abbreviation?: string }) => updateRow<Unit>('units', id, body);
export const deleteUnit = (id: string, mergeInto?: string) => deleteRow('units', id, mergeInto);

export const createBinType = (body: { name: string; icon?: string; color?: string; defaultItemKind?: ItemKind }) => createRow<BinType>('bin-types', body);
export const updateBinType = (id: string, body: { name?: string; icon?: string; color?: string; defaultItemKind?: ItemKind }) => updateRow<BinType>('bin-types', id, body);
export const deleteBinType = (id: string, mergeInto?: string) => deleteRow('bin-types', id, mergeInto);

/** Name of a unit for display next to a quantity; null for pcs / unset. */
export function unitLabel(unit: Unit | undefined): string | null {
  if (!unit) return null;
  const label = unit.abbreviation || unit.name;
  return label === 'pcs' ? null : label;
}
