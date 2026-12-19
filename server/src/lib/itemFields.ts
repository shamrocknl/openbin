import { query } from '../db.js';
import { ValidationError } from './httpErrors.js';

export const ITEM_KIND_VALUES = ['durable', 'consumable', 'perishable'] as const;
export type ItemKindValue = (typeof ITEM_KIND_VALUES)[number];

export type ItemStatus = 'in_stock' | 'out_of_stock';

/** Query function shape shared by `query` and the transaction callback. */
type QueryFn = <T = any>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;

export interface ItemInput {
  id?: string;
  name: string;
  /** undefined = not given (keep current, or 1 for new items) */
  quantity?: number;
  kind?: ItemKindValue;
  categoryId?: string | null;
  unitId?: string | null;
  size?: string | null;
  ownerUserId?: string | null;
  /** An owner without an account (free text); setting it clears ownerUserId and the other way round. */
  ownerName?: string | null;
  notes?: string;
  photoId?: string | null;
  /** YYYY-MM-DD; null clears it. */
  expiryDate?: string | null;
  /** Minimum stock of the item's product at its location; null or 0 removes it. */
  minStock?: number | null;
}

/** Accepts YYYY-MM-DD for a real calendar date; empty or null means no date. */
export function normalizeExpiryDate(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new ValidationError('expiryDate must be YYYY-MM-DD');
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new ValidationError('expiryDate is not a valid date');
  return value;
}

export function isItemKind(value: unknown): value is ItemKindValue {
  return typeof value === 'string' && (ITEM_KIND_VALUES as readonly string[]).includes(value);
}

/** Whole number >= 0. Anything else (null, text, decimals) is rejected or floored. */
export function normalizeQuantity(value: unknown): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new ValidationError('quantity must be a number');
  return Math.max(0, Math.floor(value));
}

export function statusForQuantity(quantity: number): ItemStatus {
  return quantity <= 0 ? 'out_of_stock' : 'in_stock';
}

function optionalId(value: unknown, label: string): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string') throw new ValidationError(`${label} must be an id`);
  return value;
}

/** camelCase wins over snake_case; an explicit null is kept (it clears the field). */
function pick(o: Record<string, unknown>, camel: string, snake: string): unknown {
  return o[camel] !== undefined ? o[camel] : o[snake];
}

/**
 * Read one item from a request body. Accepts a bare string (name only) or an object.
 * Returns null for entries without a name so callers can skip them.
 * Accepts camelCase and snake_case spellings of the id fields.
 */
export function parseItemInput(raw: unknown): ItemInput | null {
  if (typeof raw === 'string') {
    const name = raw.trim();
    return name ? { name } : null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const name = typeof o.name === 'string' ? o.name.trim() : '';
  if (!name) return null;

  const input: ItemInput = { name };
  if (typeof o.id === 'string') input.id = o.id;
  const qty = normalizeQuantity(o.quantity);
  if (qty !== undefined) input.quantity = qty;
  if (o.kind !== undefined) {
    if (!isItemKind(o.kind)) throw new ValidationError('kind must be durable, consumable or perishable');
    input.kind = o.kind;
  }
  const categoryId = optionalId(pick(o, 'categoryId', 'category_id'), 'categoryId');
  if (categoryId !== undefined) input.categoryId = categoryId;
  const unitId = optionalId(pick(o, 'unitId', 'unit_id'), 'unitId');
  if (unitId !== undefined) input.unitId = unitId;
  const owner = optionalId(pick(o, 'ownerUserId', 'owner_user_id'), 'ownerUserId');
  if (owner !== undefined) input.ownerUserId = owner;
  const ownerNameRaw = pick(o, 'ownerName', 'owner_name');
  if (ownerNameRaw !== undefined) {
    if (ownerNameRaw !== null && typeof ownerNameRaw !== 'string') throw new ValidationError('ownerName must be text');
    const ownerName = typeof ownerNameRaw === 'string' ? ownerNameRaw.trim() : '';
    if (ownerName.length > 60) throw new ValidationError('ownerName must be 60 characters or fewer');
    input.ownerName = ownerName || null;
  }
  // One owner at a time: naming a person clears the account owner, picking an account clears the name.
  if (input.ownerName) input.ownerUserId = null;
  else if (input.ownerUserId) input.ownerName = null;
  if (o.size !== undefined) {
    if (o.size !== null && typeof o.size !== 'string') throw new ValidationError('size must be text');
    const size = typeof o.size === 'string' ? o.size.trim() : '';
    if (size.length > 40) throw new ValidationError('size must be 40 characters or fewer');
    input.size = size || null;
  }
  if (o.notes !== undefined) {
    if (typeof o.notes !== 'string') throw new ValidationError('notes must be text');
    if (o.notes.length > 2000) throw new ValidationError('notes must be 2000 characters or fewer');
    input.notes = o.notes;
  }
  const expiry = normalizeExpiryDate(pick(o, 'expiryDate', 'expiry_date'));
  if (expiry !== undefined) input.expiryDate = expiry;
  if (o.minStock !== undefined) {
    if (o.minStock !== null && (typeof o.minStock !== 'number' || !Number.isFinite(o.minStock) || o.minStock < 0)) {
      throw new ValidationError('minStock must be a whole number of 0 or more');
    }
    input.minStock = o.minStock === null ? null : Math.floor(o.minStock);
  }
  const photoId = optionalId(pick(o, 'photoId', 'photo_id'), 'photoId');
  if (photoId !== undefined) input.photoId = photoId;
  return input;
}

/** Throws a ValidationError when a category, unit or owner id does not exist. */
export async function assertItemRefsExist(inputs: ItemInput[], q: QueryFn = query): Promise<void> {
  const checks: Array<[string, string, Set<string>]> = [
    ['categories', 'category', new Set()],
    ['units', 'unit', new Set()],
    ['users', 'owner', new Set()],
  ];
  for (const i of inputs) {
    if (i.categoryId) checks[0][2].add(i.categoryId);
    if (i.unitId) checks[1][2].add(i.unitId);
    if (i.ownerUserId) checks[2][2].add(i.ownerUserId);
  }
  for (const [table, label, ids] of checks) {
    for (const id of ids) {
      const r = await q(`SELECT 1 FROM ${table} WHERE id = $1`, [id]);
      if (r.rows.length === 0) throw new ValidationError(`Unknown ${label}`);
    }
  }
}

/** Item kind new items get in a bin: the bin type's default, otherwise durable. */
export async function defaultKindForBin(binId: string, q: QueryFn = query): Promise<ItemKindValue> {
  const r = await q<{ default_item_kind: string | null }>(
    'SELECT bt.default_item_kind FROM bins b LEFT JOIN bin_types bt ON bt.id = b.type_id WHERE b.id = $1',
    [binId],
  );
  const kind = r.rows[0]?.default_item_kind;
  return isItemKind(kind) ? kind : 'durable';
}
