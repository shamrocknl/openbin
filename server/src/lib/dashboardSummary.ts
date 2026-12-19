import { query } from '../db.js';
import { type SpareElsewhere, spareElsewhere } from './crossLocation.js';
import { getMinimum, linkUnlinkedItems, productHasItems, productStock } from './products.js';
import { isReminderDue, parseSeasonReminder } from './seasonReminder.js';

export type ActivityFilter = 'moves' | 'stock' | 'all';

export const DEFAULT_EXPIRY_DAYS = 14;
export const MAX_ATTENTION_ROWS = 100;
export const MAX_MOVE_ROWS = 100;
export const ACTIVITY_ROWS = 5;

export interface SummaryOptions {
  userId: string;
  /** One location, or null for every location the user belongs to. */
  scope: string | null;
  expiryDays?: number;
  activity?: ActivityFilter;
  /** YYYY-MM-DD, for tests. */
  today?: string;
}

interface Loc {
  id: string;
  name: string;
}

type Row = Record<string, any>;

const BIN_COLS = `b.id AS bin_id, b.name AS bin_name, b.short_code AS bin_code, b.status AS bin_status, b.area_id,
  b.location_id, l.name AS location_name, COALESCE(a.name, '') AS area_name,
  b.home_location_id, hl.name AS home_location_name, COALESCE(ha.name, '') AS home_area_name, b.back_by_date,
  b.checked_out_to, b.checked_out_at, b.checked_out_back_by, b.season_reminder`;

const BIN_JOINS = `JOIN locations l ON l.id = b.location_id
  LEFT JOIN areas a ON a.id = b.area_id
  LEFT JOIN locations hl ON hl.id = b.home_location_id
  LEFT JOIN areas ha ON ha.id = b.home_area_id`;

/** Placeholders $2.. for a list of ids ($1 is the user). */
function marks(ids: string[], from = 2): string {
  return ids.map((_, i) => `$${i + from}`).join(', ');
}

function dayDiff(a: string, b: string): number {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(ya, ma - 1, da) - Date.UTC(yb, mb - 1, db)) / 86400000);
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function normalizeExpiryDays(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_EXPIRY_DAYS;
  return Math.max(1, Math.min(365, Math.round(n)));
}

/** The sort order of the Needs attention list: overdue first, then below minimum, expiring, reminders. */
const ATTENTION_RANK: Record<string, number> = { overdue_away: 0, overdue_lent: 0, below_minimum: 1, expiring: 2, reminder: 3 };

export function sortAttention(rows: Row[]): Row[] {
  return [...rows].sort((x, y) => {
    const rank = ATTENTION_RANK[x.type] - ATTENTION_RANK[y.type];
    if (rank !== 0) return rank;
    if (x.type === 'expiring') return String(x.expiry_date).localeCompare(String(y.expiry_date)) || String(x.item_name).localeCompare(String(y.item_name));
    if (x.type === 'overdue_away' || x.type === 'overdue_lent') return (y.days_overdue ?? 0) - (x.days_overdue ?? 0) || String(x.bin_code).localeCompare(String(y.bin_code));
    if (x.type === 'below_minimum') return (y.min_stock - y.stock) - (x.min_stock - x.stock) || String(x.name).localeCompare(String(y.name));
    return String(x.bin_code).localeCompare(String(y.bin_code));
  });
}

const MOVE_RANK: Record<string, number> = { away: 0, lent: 1, transit: 2, checkout: 3 };

/** Overdue rows come first, then by date (undated last: in transit, then checked out). */
function sortMoves(rows: Row[]): Row[] {
  return [...rows].sort((x, y) => {
    if (!!x.overdue !== !!y.overdue) return x.overdue ? -1 : 1;
    const dx = x.back_by ?? '9999-99-99';
    const dy = y.back_by ?? '9999-99-99';
    return dx.localeCompare(dy) || MOVE_RANK[x.type] - MOVE_RANK[y.type] || String(x.bin_code ?? '').localeCompare(String(y.bin_code ?? ''));
  });
}

export async function buildDashboardSummary(opts: SummaryOptions) {
  const { userId, scope } = opts;
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const expiryDays = normalizeExpiryDays(opts.expiryDays ?? DEFAULT_EXPIRY_DAYS);
  const activityFilter: ActivityFilter = opts.activity ?? 'moves';

  const locRes = await query<Loc>(
    'SELECT l.id, l.name FROM locations l JOIN location_members lm ON lm.location_id = l.id WHERE lm.user_id = $1 ORDER BY l.name',
    [userId],
  );
  const locs = locRes.rows;
  const ids = locs.map((l) => l.id);
  const nameOf = new Map(locs.map((l) => [l.id, l.name]));
  const empty = {
    scope, today, expiry_days: expiryDays,
    locations: [] as Row[], organize: { count: 0, by_location: [] as Row[] },
    attention: { total: 0, rows: [] as Row[] }, trips: [] as Row[],
    on_the_move: { total: 0, rows: [] as Row[] }, shopping: [] as Row[],
    activity: { filter: activityFilter, rows: [] as Row[] },
  };
  if (ids.length === 0) return empty;

  const inScope = (involved: Array<string | null | undefined>) => scope === null || involved.includes(scope);
  const visible = 'AND (b.visibility = \'location\' OR b.created_by = $1)';

  // ── Below minimum ────────────────────────────────────────────────
  const belowMin: Row[] = [];
  for (const id of ids) await linkUnlinkedItems(id);
  const mins = await query<{ product_id: string; location_id: string; name: string }>(
    `SELECT lm.product_id, lm.location_id, p.name FROM location_minimums lm JOIN products p ON p.id = lm.product_id
     WHERE lm.location_id IN (${marks(ids, 1)}) ORDER BY p.name`,
    ids,
  );
  for (const m of mins.rows) {
    // A product without any item left (e.g. its last bin was deleted) is nothing to restock
    if (!(await productHasItems(m.product_id))) continue;
    const min = (await getMinimum(m.product_id, m.location_id)) ?? 0;
    const stock = await productStock(m.product_id, m.location_id);
    if (stock >= min) continue;
    const spare: SpareElsewhere[] = await spareElsewhere(m.product_id, m.location_id, userId);
    const listed = await query('SELECT 1 FROM shopping_list_items WHERE location_id = $1 AND product_id = $2', [m.location_id, m.product_id]);
    const planned = await query(
      `SELECT bi.id FROM bin_items bi JOIN bins b ON b.id = bi.bin_id
       WHERE bi.product_id = $1 AND bi.bring_to_location_id = $2 AND b.location_id <> $2 AND bi.deleted_at IS NULL AND b.deleted_at IS NULL`,
      [m.product_id, m.location_id],
    );
    const home = await query<Row>(
      `SELECT b.id AS bin_id, b.short_code AS bin_code, b.name AS bin_name
       FROM bin_items bi JOIN bins b ON b.id = bi.bin_id
       WHERE bi.product_id = $2 AND b.location_id = $3 AND b.deleted_at IS NULL AND bi.deleted_at IS NULL ${visible}
       ORDER BY bi.updated_at DESC LIMIT 1`,
      [userId, m.product_id, m.location_id],
    );
    belowMin.push({
      type: 'below_minimum', key: `min:${m.product_id}:${m.location_id}`,
      product_id: m.product_id, name: m.name, stock, min_stock: min,
      location_id: m.location_id, location_name: nameOf.get(m.location_id) ?? '', locations: [m.location_id, ...spare.map((s) => s.location_id)],
      spare, on_shopping_list: listed.rows.length > 0, planned: planned.rows.length > 0,
      bin_id: home.rows[0]?.bin_id ?? null, bin_code: home.rows[0]?.bin_code ?? null, bin_name: home.rows[0]?.bin_name ?? null,
    });
  }

  // ── Expiring ─────────────────────────────────────────────────────
  const expLimit = addDays(today, expiryDays);
  const expRes = await query<Row>(
    `SELECT bi.id AS item_id, bi.name AS item_name, bi.quantity, bi.expiry_date, ${BIN_COLS}
     FROM bin_items bi JOIN bins b ON b.id = bi.bin_id ${BIN_JOINS}
     WHERE bi.deleted_at IS NULL AND b.deleted_at IS NULL AND bi.kind = 'perishable' AND bi.quantity > 0
       AND bi.expiry_date IS NOT NULL AND bi.expiry_date <= $2 AND b.location_id IN (${marks(ids, 3)}) ${visible}
     ORDER BY bi.expiry_date, bi.name`,
    [userId, expLimit, ...ids],
  );
  const expiring: Row[] = expRes.rows.map((r) => ({
    type: 'expiring', key: `exp:${r.item_id}`, ...r, days_left: dayDiff(r.expiry_date, today), expired: r.expiry_date < today,
    locations: [r.location_id, r.home_location_id].filter(Boolean),
  }));

  // ── Bins away, lent, reminders ───────────────────────────────────
  const binRes = await query<Row>(
    `SELECT ${BIN_COLS} FROM bins b ${BIN_JOINS}
     WHERE b.deleted_at IS NULL AND b.location_id IN (${marks(ids, 2)}) ${visible}
       AND (b.home_location_id IS NOT NULL OR b.checked_out_to IS NOT NULL OR b.season_reminder IS NOT NULL)`,
    [userId, ...ids],
  );
  const away: Row[] = [];
  const lent: Row[] = [];
  const reminders: Row[] = [];
  for (const b of binRes.rows) {
    if (b.home_location_id) {
      const overdue = !!b.back_by_date && b.back_by_date < today;
      away.push({ ...b, locations: [b.location_id, b.home_location_id], overdue, back_by: b.back_by_date, days_overdue: overdue ? dayDiff(today, b.back_by_date) : 0 });
    }
    if (b.checked_out_to) {
      const overdue = !!b.checked_out_back_by && b.checked_out_back_by < today;
      lent.push({ ...b, locations: [b.location_id], overdue, back_by: b.checked_out_back_by, days_overdue: overdue ? dayDiff(today, b.checked_out_back_by) : 0 });
    }
    const r = parseSeasonReminder(b.season_reminder);
    if (r && isReminderDue(r, today) && !(r.targetLocationId === b.location_id && (r.targetAreaId ?? null) === (b.area_id ?? null))) {
      let targetArea = '';
      if (r.targetAreaId) {
        const a = await query<{ name: string }>('SELECT name FROM areas WHERE id = $1', [r.targetAreaId]);
        targetArea = a.rows[0]?.name ?? '';
      }
      reminders.push({
        type: 'reminder', key: `rem:${b.bin_id}`, ...b, locations: [b.location_id, r.targetLocationId],
        message: r.message, target_location_id: r.targetLocationId, target_area_id: r.targetAreaId,
        target_location_name: nameOf.get(r.targetLocationId) ?? '', target_area_name: targetArea,
      });
    }
  }

  const attentionAll: Row[] = [
    ...away.filter((r) => r.overdue).map((r) => ({ type: 'overdue_away', key: `away:${r.bin_id}`, ...r, tile_location_id: r.home_location_id })),
    ...lent.filter((r) => r.overdue).map((r) => ({ type: 'overdue_lent', key: `lent:${r.bin_id}`, ...r, tile_location_id: r.location_id })),
    ...belowMin.map((r) => ({ ...r, tile_location_id: r.location_id })),
    ...expiring.map((r) => ({ ...r, tile_location_id: r.location_id })),
    ...reminders.map((r) => ({ ...r, tile_location_id: r.location_id })),
  ];

  // ── On the move ──────────────────────────────────────────────────
  const transitRes = await query<Row>(
    `SELECT bi.id AS item_id, bi.name AS item_name, bi.quantity, bi.bring_to_location_id, bl.name AS to_location_name, ${BIN_COLS}
     FROM bin_items bi JOIN bins b ON b.id = bi.bin_id ${BIN_JOINS}
     JOIN locations bl ON bl.id = bi.bring_to_location_id
     WHERE bi.deleted_at IS NULL AND b.deleted_at IS NULL AND bi.bring_to_location_id IS NOT NULL AND bi.bring_to_location_id <> b.location_id
       AND b.location_id IN (${marks(ids, 2)}) ${visible}
     ORDER BY bi.name`,
    [userId, ...ids],
  );
  const transit: Row[] = transitRes.rows.map((r) => ({ ...r, locations: [r.location_id, r.bring_to_location_id] }));

  const coRes = await query<Row>(
    `SELECT ic.id AS checkout_id, ic.item_id, ic.origin_bin_id, ic.location_id, ic.checked_out_by, ic.checked_out_at,
            COALESCE(u.display_name, '') AS checked_out_by_name, bi.name AS item_name,
            ob.name AS origin_bin_name, ob.short_code AS origin_bin_code, ob.icon AS origin_bin_icon, ob.color AS origin_bin_color
     FROM item_checkouts ic JOIN bin_items bi ON bi.id = ic.item_id
     JOIN bins ob ON ob.id = ic.origin_bin_id
     LEFT JOIN users u ON u.id = ic.checked_out_by
     WHERE ic.returned_at IS NULL AND bi.deleted_at IS NULL AND ob.deleted_at IS NULL AND ic.location_id IN (${marks(ids, 2)})
       AND (ob.visibility = 'location' OR ob.created_by = $1)
     ORDER BY ic.checked_out_at`,
    [userId, ...ids],
  );

  const moves: Row[] = [
    ...away.map((r) => ({ type: 'away', key: `away:${r.bin_id}`, ...r })),
    ...lent.map((r) => ({ type: 'lent', key: `lent:${r.bin_id}`, ...r })),
    ...transit.map((r) => ({ type: 'transit', key: `transit:${r.item_id}`, ...r, overdue: false, back_by: null })),
    ...coRes.rows.map((r) => ({
      type: 'checkout', key: `co:${r.checkout_id}`, ...r, location_name: nameOf.get(r.location_id) ?? '',
      locations: [r.location_id], overdue: false, back_by: null,
      checkout: {
        id: r.checkout_id, item_id: r.item_id, origin_bin_id: r.origin_bin_id, location_id: r.location_id,
        checked_out_by: r.checked_out_by, checked_out_by_name: r.checked_out_by_name, checked_out_at: r.checked_out_at,
        returned_at: null, returned_by: null, return_bin_id: null, item_name: r.item_name,
        origin_bin_name: r.origin_bin_name, origin_bin_icon: r.origin_bin_icon, origin_bin_color: r.origin_bin_color,
      },
    })),
  ];

  // ── Tiles (always every location, never filtered) ────────────────
  const tiles: Row[] = [];
  for (const l of locs) {
    const [bins, areas, items] = await Promise.all([
      query<{ n: number }>(`SELECT COUNT(*) AS n FROM bins b WHERE b.location_id = $2 AND b.deleted_at IS NULL ${visible}`, [userId, l.id]),
      query<{ n: number }>('SELECT COUNT(*) AS n FROM areas WHERE location_id = $1', [l.id]),
      query<{ n: number }>(
        `SELECT COUNT(*) AS n FROM bin_items bi JOIN bins b ON b.id = bi.bin_id
         WHERE b.location_id = $2 AND b.deleted_at IS NULL AND bi.deleted_at IS NULL ${visible}`,
        [userId, l.id],
      ),
    ]);
    const visiting = await query<{ n: number }>(
      `SELECT COUNT(*) AS n FROM bins b WHERE b.location_id = $2 AND b.home_location_id IS NOT NULL AND b.home_location_id <> $2 AND b.deleted_at IS NULL ${visible}`,
      [userId, l.id],
    );
    tiles.push({
      id: l.id, name: l.name,
      bins: Number(bins.rows[0].n), areas: Number(areas.rows[0].n), items: Number(items.rows[0].n),
      // Same rule as the list when this location is selected: it is the source, destination or home
      needs_attention: attentionAll.filter((r) => (r.locations ?? [r.location_id]).includes(l.id)).length,
      away: away.filter((r) => r.home_location_id === l.id && r.location_id !== l.id).length,
      below_minimum: belowMin.filter((r) => r.location_id === l.id).length,
      visiting: Number(visiting.rows[0].n),
    });
  }

  // ── Trips ────────────────────────────────────────────────────────
  const trips: Row[] = [];
  for (const dest of locs) {
    const restock = belowMin.filter((r) => r.location_id === dest.id && r.spare.length > 0 && !r.planned);
    const planned = transit.filter((r) => r.bring_to_location_id === dest.id);
    const owned = await query<Row>(
      `SELECT bi.id AS item_id, bi.name, b.location_id, COALESCE(u.display_name, bi.owner_name) AS owner_name
       FROM bin_items bi JOIN bins b ON b.id = bi.bin_id LEFT JOIN users u ON u.id = bi.owner_user_id
       WHERE (bi.owner_user_id IS NOT NULL OR bi.owner_name IS NOT NULL) AND b.location_id <> $2 AND b.location_id IN (${marks(ids, 3)})
         AND bi.deleted_at IS NULL AND b.deleted_at IS NULL AND (bi.bring_to_location_id IS NULL OR bi.bring_to_location_id <> $2) ${visible}
       ORDER BY bi.name LIMIT 300`,
      [userId, dest.id, ...ids],
    );
    const count = restock.length + owned.rows.length;
    if (count === 0 && planned.length === 0) continue;
    const sources = new Set<string>([
      ...restock.flatMap((r) => r.spare.map((s: SpareElsewhere) => s.location_id)),
      ...planned.map((r) => r.location_id), ...owned.rows.map((r) => r.location_id),
    ]);
    trips.push({
      location_id: dest.id, location_name: dest.name, count, in_transit: planned.length,
      first_items: [...restock.map((r) => r.name), ...owned.rows.map((r) => r.name), ...planned.map((r) => r.item_name)].slice(0, 3),
      source_location_ids: [...sources],
    });
  }

  // ── Shopping lists ───────────────────────────────────────────────
  const shopping: Row[] = [];
  for (const l of locs) {
    if (!inScope([l.id])) continue;
    const rows = await query<{ name: string }>(
      `SELECT s.name FROM shopping_list_items s LEFT JOIN bins b ON b.id = s.origin_bin_id
       WHERE s.location_id = $2 AND (s.origin_bin_id IS NULL OR b.visibility = 'location' OR b.created_by = $1)
       ORDER BY s.created_at DESC`,
      [userId, l.id],
    );
    shopping.push({ location_id: l.id, location_name: l.name, count: rows.rows.length, first_items: rows.rows.slice(0, 3).map((r) => r.name) });
  }

  // ── Organize banner: bins with items but no area ─────────────────
  const orgRes = await query<{ location_id: string; n: number }>(
    `SELECT b.location_id, COUNT(*) AS n FROM bins b
     WHERE b.deleted_at IS NULL AND b.area_id IS NULL AND COALESCE(b.status, 'active') = 'active' AND b.location_id IN (${marks(ids, 2)}) ${visible}
       AND EXISTS (SELECT 1 FROM bin_items bi WHERE bi.bin_id = b.id AND bi.deleted_at IS NULL)
     GROUP BY b.location_id`,
    [userId, ...ids],
  );
  const orgBy = orgRes.rows.filter((r) => inScope([r.location_id])).map((r) => ({ location_id: r.location_id, location_name: nameOf.get(r.location_id) ?? '', count: Number(r.n) }));

  // ── Activity ─────────────────────────────────────────────────────
  const activity = await buildActivity(userId, ids, scope, activityFilter, nameOf);

  const attention = sortAttention(attentionAll.filter((r) => inScope(r.locations ?? [r.location_id])));
  const onMove = sortMoves(moves.filter((r) => inScope(r.locations)));
  return {
    scope, today, expiry_days: expiryDays,
    locations: tiles,
    organize: { count: orgBy.reduce((s, r) => s + r.count, 0), by_location: orgBy },
    attention: { total: attention.length, rows: attention.slice(0, MAX_ATTENTION_ROWS) },
    trips: trips.filter((t) => scope === null || t.location_id === scope || t.source_location_ids.includes(scope)),
    on_the_move: { total: onMove.length, rows: onMove.slice(0, MAX_MOVE_ROWS) },
    shopping,
    activity: { filter: activityFilter, rows: activity },
  };
}

const MOVE_ACTIONS = ['bin_moved', 'bin_lent', 'bin_returned'];

async function buildActivity(userId: string, ids: string[], scope: string | null, filter: ActivityFilter, nameOf: Map<string, string>): Promise<Row[]> {
  const ev: Row[] = [];
  const eventFilter = filter === 'moves' ? `AND e.action IN ('bin_moved', 'bin_lent', 'bin_returned')` : filter === 'stock' ? `AND e.action NOT IN ('bin_moved', 'bin_lent', 'bin_returned')` : '';
  const evRes = await query<Row>(
    `SELECT e.id, e.action, e.item_name, e.quantity_delta, e.quantity_after, e.detail, e.created_at,
            COALESCE(u.display_name, '') AS user_name, b.id AS bin_id, b.name AS bin_name, b.short_code AS bin_code,
            b.location_id, b.home_location_id
     FROM bin_item_events e JOIN bins b ON b.id = e.bin_id LEFT JOIN users u ON u.id = e.user_id
     WHERE b.deleted_at IS NULL AND b.location_id IN (${marks(ids, 2)}) AND (b.visibility = 'location' OR b.created_by = $1) ${eventFilter}
     ORDER BY e.created_at DESC LIMIT 60`,
    [userId, ...ids],
  );
  for (const r of evRes.rows) {
    if (scope !== null && r.location_id !== scope && r.home_location_id !== scope) continue;
    ev.push({ id: r.id, kind: MOVE_ACTIONS.includes(r.action) ? 'move' : 'stock', action: r.action, item_name: r.item_name, quantity_delta: r.quantity_delta, detail: r.detail, user_name: r.user_name, bin_id: r.bin_id, bin_code: r.bin_code, bin_name: r.bin_name, location_id: r.location_id, location_name: nameOf.get(r.location_id) ?? '', created_at: r.created_at });
  }
  if (filter === 'all') {
    // Plain edits of a bin (lending and moving are logged as updates too, but show up above)
    const edits = await query<Row>(
      `SELECT al.id, al.entity_id, al.entity_name, al.location_id, al.created_at, al.changes,
              COALESCE(u.display_name, al.user_name) AS user_name, b.short_code AS bin_code, b.name AS bin_name
       FROM activity_log al LEFT JOIN users u ON u.id = al.user_id LEFT JOIN bins b ON b.id = al.entity_id
       WHERE al.action = 'update' AND al.entity_type = 'bin' AND al.location_id IN (${marks(ids, 1)})
       ORDER BY al.created_at DESC LIMIT 60`,
      ids,
    );
    for (const r of edits.rows) {
      if (scope !== null && r.location_id !== scope) continue;
      if (typeof r.changes === 'string' && /lent_to|"location"/.test(r.changes)) continue;
      if (r.changes && typeof r.changes === 'object' && ('lent_to' in r.changes || 'location' in r.changes)) continue;
      ev.push({ id: r.id, kind: 'edit', action: 'bin_updated', item_name: '', quantity_delta: null, detail: null, user_name: r.user_name, bin_id: r.entity_id, bin_code: r.bin_code ?? null, bin_name: r.bin_name ?? r.entity_name, location_id: r.location_id, location_name: nameOf.get(r.location_id) ?? '', created_at: r.created_at });
    }
  }
  ev.sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)));
  return ev.slice(0, ACTIVITY_ROWS);
}
