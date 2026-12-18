import { type Request, Router } from 'express';
import { d, generateUuid, query } from '../db.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { COLOR_KEY_REGEX } from '../lib/binValidation.js';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../lib/httpErrors.js';
import { HEX_COLOR_REGEX } from '../lib/validation.js';
import { authenticate } from '../middleware/auth.js';

/**
 * Shared maintained lists: item categories, units and bin types.
 * They belong to the whole instance (not to one location). Everyone signed in can read;
 * writing needs an admin or a member role in at least one location (viewers are read-only).
 */

export const ITEM_KINDS = ['durable', 'consumable', 'perishable'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

async function requireListEditor(req: Request): Promise<void> {
  const result = await query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM location_members WHERE user_id = $1 AND role IN ('admin', 'member')`,
    [req.user!.id],
  );
  if (Number(result.rows[0]?.n ?? 0) === 0) {
    throw new ForbiddenError('Viewers cannot change shared lists');
  }
}

function cleanName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new ValidationError('name is required');
  const name = value.trim();
  if (name.length > 60) throw new ValidationError('name must be 60 characters or fewer');
  return name;
}

function cleanColor(value: unknown): string {
  if (value == null || value === '') return '';
  if (typeof value !== 'string' || (!HEX_COLOR_REGEX.test(value) && !COLOR_KEY_REGEX.test(value))) {
    throw new ValidationError('Color must be a valid hex color or color key');
  }
  return value;
}

function cleanIcon(value: unknown): string {
  if (value == null) return '';
  if (typeof value !== 'string' || value.length > 40 || !/^[A-Za-z0-9]*$/.test(value)) {
    throw new ValidationError('Icon must be an icon name');
  }
  return value;
}

type Row = Record<string, unknown>;

interface ListSpec {
  table: 'categories' | 'units' | 'bin_types';
  hasUpdatedAt: boolean;
  /** SQL counting how many things point at a row (alias t = the list row). */
  usageSql: string;
  usageField: string;
  /** Statement that repoints references from one id ($2) to another ($1) when merging. */
  repointSql: string;
  columns: string;
  readInput(body: Row, existing?: Row): Row;
}

const SPECS: Record<'categories' | 'units' | 'binTypes', ListSpec> = {
  categories: {
    table: 'categories',
    hasUpdatedAt: true,
    usageSql: 'SELECT COUNT(*) FROM bin_items i WHERE i.category_id = t.id AND i.deleted_at IS NULL',
    usageField: 'item_count',
    repointSql: 'UPDATE bin_items SET category_id = $1 WHERE category_id = $2',
    columns: 't.id, t.name, t.color, t.icon',
    readInput: (b, e) => ({
      name: cleanName(b.name ?? e?.name),
      color: b.color !== undefined ? cleanColor(b.color) : (e?.color ?? ''),
      icon: b.icon !== undefined ? cleanIcon(b.icon) : (e?.icon ?? ''),
    }),
  },
  units: {
    table: 'units',
    hasUpdatedAt: false,
    usageSql: 'SELECT COUNT(*) FROM bin_items i WHERE i.unit_id = t.id AND i.deleted_at IS NULL',
    usageField: 'item_count',
    repointSql: 'UPDATE bin_items SET unit_id = $1 WHERE unit_id = $2',
    columns: 't.id, t.name, t.abbreviation',
    readInput: (b, e) => {
      const name = cleanName(b.name ?? e?.name);
      const abbr = b.abbreviation !== undefined ? String(b.abbreviation ?? '').trim() : String(e?.abbreviation ?? name);
      if (abbr.length > 12) throw new ValidationError('abbreviation must be 12 characters or fewer');
      return { name, abbreviation: abbr || name };
    },
  },
  binTypes: {
    table: 'bin_types',
    hasUpdatedAt: true,
    usageSql: 'SELECT COUNT(*) FROM bins b WHERE b.type_id = t.id AND b.deleted_at IS NULL',
    usageField: 'bin_count',
    repointSql: 'UPDATE bins SET type_id = $1 WHERE type_id = $2',
    columns: 't.id, t.name, t.icon, t.color, t.default_item_kind',
    readInput: (b, e) => {
      const kind = b.defaultItemKind ?? b.default_item_kind ?? e?.default_item_kind ?? 'durable';
      if (!ITEM_KINDS.includes(kind as ItemKind)) {
        throw new ValidationError('defaultItemKind must be durable, consumable or perishable');
      }
      return {
        name: cleanName(b.name ?? e?.name),
        icon: b.icon !== undefined ? cleanIcon(b.icon) : (e?.icon ?? ''),
        color: b.color !== undefined ? cleanColor(b.color) : (e?.color ?? ''),
        default_item_kind: kind,
      };
    },
  },
};

async function fetchRow(spec: ListSpec, id: string): Promise<Row | undefined> {
  const r = await query<Row>(
    `SELECT ${spec.columns}, (${spec.usageSql}) AS ${spec.usageField} FROM ${spec.table} t WHERE t.id = $1`,
    [id],
  );
  return r.rows[0];
}

function buildRouter(spec: ListSpec): Router {
  const router = Router();
  router.use(authenticate);

  router.get('/', asyncHandler(async (_req, res) => {
    const r = await query<Row>(
      `SELECT ${spec.columns}, (${spec.usageSql}) AS ${spec.usageField} FROM ${spec.table} t ORDER BY t.name ${d.nocase()}`,
    );
    res.json({ results: r.rows, count: r.rows.length });
  }));

  router.post('/', asyncHandler(async (req, res) => {
    await requireListEditor(req);
    const input = spec.readInput(req.body ?? {});
    const dup = await query(`SELECT 1 FROM ${spec.table} WHERE LOWER(name) = LOWER($1)`, [input.name]);
    if (dup.rows.length > 0) throw new ConflictError(`"${input.name}" already exists`);
    const id = generateUuid();
    const cols = ['id', ...Object.keys(input)];
    await query(
      `INSERT INTO ${spec.table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
      [id, ...Object.values(input)],
    );
    res.status(201).json(await fetchRow(spec, id));
  }));

  router.put('/:id', asyncHandler(async (req, res) => {
    await requireListEditor(req);
    const existing = await query<Row>(`SELECT * FROM ${spec.table} WHERE id = $1`, [req.params.id]);
    if (existing.rows.length === 0) throw new NotFoundError('Not found');
    const input = spec.readInput(req.body ?? {}, existing.rows[0]);
    const dup = await query(`SELECT 1 FROM ${spec.table} WHERE LOWER(name) = LOWER($1) AND id <> $2`, [input.name, req.params.id]);
    if (dup.rows.length > 0) throw new ConflictError(`"${input.name}" already exists`);
    const keys = Object.keys(input);
    const touch = spec.hasUpdatedAt ? `, updated_at = ${d.now()}` : '';
    await query(
      `UPDATE ${spec.table} SET ${keys.map((k, i) => `${k} = $${i + 1}`).join(', ')}${touch} WHERE id = $${keys.length + 1}`,
      [...Object.values(input), req.params.id],
    );
    res.json(await fetchRow(spec, req.params.id));
  }));

  // Remove a row, optionally moving everything that uses it to another row first (?mergeInto=<id>).
  router.delete('/:id', asyncHandler(async (req, res) => {
    await requireListEditor(req);
    const { id } = req.params;
    const mergeInto = typeof req.query.mergeInto === 'string' ? req.query.mergeInto : '';
    if (!(await fetchRow(spec, id))) throw new NotFoundError('Not found');
    if (mergeInto) {
      if (mergeInto === id) throw new ValidationError('Cannot merge into itself');
      const target = await query(`SELECT 1 FROM ${spec.table} WHERE id = $1`, [mergeInto]);
      if (target.rows.length === 0) throw new NotFoundError('Merge target not found');
      await query(spec.repointSql, [mergeInto, id]);
    }
    await query(`DELETE FROM ${spec.table} WHERE id = $1`, [id]);
    res.json({ success: true });
  }));

  return router;
}

export const categoriesRoutes = buildRouter(SPECS.categories);
export const unitsRoutes = buildRouter(SPECS.units);
export const binTypesRoutes = buildRouter(SPECS.binTypes);
