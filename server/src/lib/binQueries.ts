import { d, query } from '../db.js';

/** Shared SELECT columns for bin queries (requires b alias for bins, a alias for areas). */
export function BIN_SELECT_COLS(): string {
  return `b.id, b.short_code, b.location_id, (SELECT lo.name FROM locations lo WHERE lo.id = b.location_id) AS location_name, b.name, b.area_id, COALESCE(a.name, '') AS area_name, COALESCE((SELECT ${d.jsonGroupArray(d.jsonObject("'id'", 'bi.id', "'name'", 'bi.name', "'quantity'", 'bi.quantity', "'kind'", 'bi.kind', "'category_id'", 'bi.category_id', "'unit_id'", 'bi.unit_id', "'status'", 'bi.status', "'size'", 'bi.size', "'owner_user_id'", 'bi.owner_user_id', "'owner_name'", 'bi.owner_name', "'notes'", 'bi.notes', "'photo_id'", 'bi.photo_id', "'product_id'", 'bi.product_id', "'expiry_date'", 'bi.expiry_date', "'min_stock'", 'bi.min_stock', "'bring_to_location_id'", 'bi.bring_to_location_id'))} FROM (SELECT id, name, quantity, kind, category_id, unit_id, status, size, owner_user_id, owner_name, notes, photo_id, product_id, expiry_date, bring_to_location_id, (SELECT lm.min_stock FROM location_minimums lm WHERE lm.product_id = bi.product_id AND lm.location_id = b.location_id) AS min_stock FROM bin_items bi WHERE bi.bin_id = b.id AND bi.deleted_at IS NULL ORDER BY bi.position) bi), '[]') AS items, b.notes, b.tags, b.icon, b.color, b.card_style, b.created_by, COALESCE((SELECT u.display_name FROM users u WHERE u.id = b.created_by), '') AS created_by_name, b.visibility, b.status, (SELECT MIN(xi.expiry_date) FROM bin_items xi WHERE xi.bin_id = b.id AND xi.deleted_at IS NULL AND xi.kind = 'perishable' AND xi.quantity > 0 AND xi.expiry_date IS NOT NULL) AS earliest_expiry, b.home_location_id, b.home_area_id, b.back_by_date, b.checked_out_to, b.checked_out_at, b.checked_out_back_by, (SELECT cu.display_name FROM users cu WHERE cu.id = b.checked_out_by) AS checked_out_by_name, b.season_reminder, (SELECT hl.name FROM locations hl WHERE hl.id = b.home_location_id) AS home_location_name, (SELECT ha.name FROM areas ha WHERE ha.id = b.home_area_id) AS home_area_name, b.type_id, (SELECT bt.name FROM bin_types bt WHERE bt.id = b.type_id) AS type_name, (SELECT bt.icon FROM bin_types bt WHERE bt.id = b.type_id) AS type_icon, (SELECT bt.color FROM bin_types bt WHERE bt.id = b.type_id) AS type_color, (SELECT ph.id FROM photos ph WHERE ph.bin_id = b.id ORDER BY ph.position, ph.created_at, ph.id LIMIT 1) AS first_photo_id, b.created_at, b.updated_at, COALESCE((SELECT ${d.jsonGroupObject('bcfv.field_id', 'bcfv.value')} FROM bin_custom_field_values bcfv WHERE bcfv.bin_id = b.id), '{}') AS custom_fields`;
}

/**
 * Fetch a single bin by ID with BIN_SELECT_COLS.
 * - `userId`: include `is_pinned` column via pinned_bins join
 * - `excludeDeleted`: add `AND b.deleted_at IS NULL` filter
 */
export async function fetchBinById(
  binId: string,
  options?: { userId?: string; excludeDeleted?: boolean },
): Promise<Record<string, any> | null> {
  const userId = options?.userId;
  const excludeDeleted = options?.excludeDeleted ?? false;

  const pinnedCol = userId ? ', CASE WHEN pb.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_pinned' : '';
  const pinnedJoin = userId ? 'LEFT JOIN pinned_bins pb ON pb.bin_id = b.id AND pb.user_id = $2' : '';
  const deletedFilter = excludeDeleted ? ' AND b.deleted_at IS NULL' : '';

  const params: unknown[] = userId ? [binId, userId] : [binId];

  const result = await query(
    `SELECT ${BIN_SELECT_COLS()}${pinnedCol} FROM bins b LEFT JOIN areas a ON a.id = b.area_id ${pinnedJoin} WHERE b.id = $1${deletedFilter}`,
    params,
  );

  return result.rows.length > 0 ? result.rows[0] : null;
}

export interface BinListFilterParams {
  locationId: string;
  userId: string;
  q?: string;
  tag?: string;
  tags?: string;
  tagMode?: 'any' | 'all';
  areaId?: string;
  areas?: string;
  /** Comma-separated bin type ids; '__none__' matches bins without a type */
  types?: string;
  colors?: string;
  hasItems?: string;
  hasNotes?: string;
  needsOrganizing?: string;
  /** 'active' | 'inactive' — omit (or 'all') for both */
  status?: string;
  unusedSince?: string;  // NEW — ISO 'YYYY-MM-DD'
  sort?: string;
  sortDir?: string;
}

export interface BinListQuery {
  ctePrefix: string;
  whereSQL: string;
  orderClause: string;
  params: unknown[];
}

export function buildBinListQuery(filters: BinListFilterParams): BinListQuery {
  const whereClauses: string[] = ['b.location_id = $1', 'b.deleted_at IS NULL', '(b.visibility = \'location\' OR b.created_by = $2)'];
  const params: unknown[] = [filters.locationId, filters.userId];
  let paramIdx = 3;

  if (filters.q?.trim()) {
    const searchTerm = filters.q.trim();
    whereClauses.push(
      `(${d.fuzzyMatch('b.name', `$${paramIdx}`)} OR ${d.fuzzyMatch('b.notes', `$${paramIdx}`)} OR ${d.fuzzyMatch('b.short_code', `$${paramIdx}`)} OR EXISTS (SELECT 1 FROM bin_types bt WHERE bt.id = b.type_id AND ${d.fuzzyMatch('bt.name', `$${paramIdx}`)}) OR EXISTS (SELECT 1 FROM bin_items bic JOIN categories cat ON cat.id = bic.category_id WHERE bic.bin_id = b.id AND bic.deleted_at IS NULL AND ${d.fuzzyMatch('cat.name', `$${paramIdx}`)}) OR ${d.fuzzyMatch("COALESCE(a.name, '')", `$${paramIdx}`)} OR EXISTS (SELECT 1 FROM bin_items bi WHERE bi.bin_id = b.id AND bi.deleted_at IS NULL AND ${d.fuzzyMatch('bi.name', `$${paramIdx}`)}) OR EXISTS (SELECT 1 FROM ${d.jsonEach('b.tags')} WHERE ${d.fuzzyMatch('value', `$${paramIdx}`)}) OR EXISTS (SELECT 1 FROM bin_custom_field_values bcfv WHERE bcfv.bin_id = b.id AND ${d.fuzzyMatch('bcfv.value', `$${paramIdx}`)}))`
    );
    params.push(searchTerm);
    paramIdx++;
  }

  // Multi-tag filter (tags param takes precedence over single tag)
  // Each tag is expanded to also match children: value = tag OR value IN (children of tag)
  const tagList = filters.tags ? filters.tags.split(',').map((t) => t.trim()).filter(Boolean) : [];
  if (tagList.length > 0) {
    const expandedClauses: string[] = [];
    for (const t of tagList) {
      const p = `$${paramIdx}`;
      expandedClauses.push(
        `(value = ${p} OR value IN (SELECT tag FROM tag_colors WHERE parent_tag = ${p} AND location_id = $1))`,
      );
      params.push(t);
      paramIdx++;
    }
    const existsClauses = expandedClauses.map(
      (clause) => `EXISTS (SELECT 1 FROM ${d.jsonEach('b.tags')} WHERE ${clause})`,
    );
    const joiner = filters.tagMode === 'all' ? ' AND ' : ' OR ';
    whereClauses.push(`(${existsClauses.join(joiner)})`);
  } else if (filters.tag?.trim()) {
    const p = `$${paramIdx}`;
    whereClauses.push(
      `EXISTS (SELECT 1 FROM ${d.jsonEach('b.tags')} WHERE value = ${p} OR value IN (SELECT tag FROM tag_colors WHERE parent_tag = ${p} AND location_id = $1))`,
    );
    params.push(filters.tag.trim());
    paramIdx++;
  }

  // Multi-area filter (areas param takes precedence over single area_id)
  // Uses recursive CTE to expand selected areas to include all descendants
  let ctePrefix = '';
  const areaList = filters.areas ? filters.areas.split(',').map((a) => a.trim()).filter(Boolean) : [];
  if (areaList.length > 0) {
    const hasUnassigned = areaList.includes('__unassigned__');
    const realAreas = areaList.filter((a) => a !== '__unassigned__');
    const parts: string[] = [];
    if (realAreas.length > 0) {
      const areaPlaceholders = realAreas.map((_, i) => `$${paramIdx + i}`);
      ctePrefix = `WITH RECURSIVE area_subtree AS (SELECT id FROM areas WHERE id IN (${areaPlaceholders.join(', ')}) UNION ALL SELECT c.id FROM areas c JOIN area_subtree s ON c.parent_id = s.id) `;
      parts.push('b.area_id IN (SELECT id FROM area_subtree)');
      params.push(...realAreas);
      paramIdx += realAreas.length;
    }
    if (hasUnassigned) {
      parts.push('b.area_id IS NULL');
    }
    whereClauses.push(`(${parts.join(' OR ')})`);
  } else if (filters.areaId) {
    if (filters.areaId === '__unassigned__') {
      whereClauses.push('b.area_id IS NULL');
    } else {
      const placeholder = `$${paramIdx}`;
      ctePrefix = `WITH RECURSIVE area_subtree AS (SELECT id FROM areas WHERE id = ${placeholder} UNION ALL SELECT c.id FROM areas c JOIN area_subtree s ON c.parent_id = s.id) `;
      whereClauses.push('b.area_id IN (SELECT id FROM area_subtree)');
      params.push(filters.areaId);
      paramIdx++;
    }
  }

  // Bin type filter
  const typeList = filters.types ? filters.types.split(',').map((t) => t.trim()).filter(Boolean) : [];
  if (typeList.length > 0) {
    const parts: string[] = [];
    const realTypes = typeList.filter((t) => t !== '__none__');
    if (realTypes.length > 0) {
      parts.push(`b.type_id IN (${realTypes.map((_, i) => `$${paramIdx + i}`).join(', ')})`);
      params.push(...realTypes);
      paramIdx += realTypes.length;
    }
    if (typeList.includes('__none__')) parts.push('b.type_id IS NULL');
    whereClauses.push(`(${parts.join(' OR ')})`);
  }

  // Color filter
  const colorList = filters.colors ? filters.colors.split(',').map((c) => c.trim()).filter(Boolean) : [];
  if (colorList.length > 0) {
    const colorPlaceholders = colorList.map((_, i) => `$${paramIdx + i}`);
    whereClauses.push(`b.color IN (${colorPlaceholders.join(', ')})`);
    params.push(...colorList);
    paramIdx += colorList.length;
  }

  // Status filter (active / inactive bins)
  if (filters.status === 'active' || filters.status === 'inactive') {
    whereClauses.push(`b.status = $${paramIdx}`);
    params.push(filters.status);
    paramIdx++;
  }

  // Has items filter
  if (filters.hasItems === 'true') {
    whereClauses.push('EXISTS (SELECT 1 FROM bin_items bi WHERE bi.bin_id = b.id AND bi.deleted_at IS NULL)');
  }

  // Has notes filter
  if (filters.hasNotes === 'true') {
    whereClauses.push("b.notes IS NOT NULL AND b.notes != '' AND TRIM(b.notes) != ''");
  }

  // Needs organizing (dashboard banner): active bins that hold items but have no area yet.
  if (filters.needsOrganizing === 'true') {
    whereClauses.push(`b.area_id IS NULL AND COALESCE(b.status, 'active') = 'active' AND EXISTS (SELECT 1 FROM bin_items bi WHERE bi.bin_id = b.id AND bi.deleted_at IS NULL)`);
  }

  // Unused-since filter: match bins whose most recent usage row is before the cutoff,
  // OR bins that have no usage row at all.
  if (filters.unusedSince && /^\d{4}-\d{2}-\d{2}$/.test(filters.unusedSince)) {
    const p = `$${paramIdx}`;
    whereClauses.push(
      `((SELECT MAX(date) FROM bin_usage_days WHERE bin_id = b.id) IS NULL OR (SELECT MAX(date) FROM bin_usage_days WHERE bin_id = b.id) < ${p})`,
    );
    params.push(filters.unusedSince);
    paramIdx++;
  }

  const validSorts: Record<string, string> = {
    name: `b.name ${d.nocase()}`,
    created_at: 'b.created_at',
    updated_at: 'b.updated_at',
  };
  const dir = filters.sortDir === 'asc' ? 'ASC' : 'DESC';
  const sortKey = filters.sort || '';

  let orderClause: string;
  if (sortKey === 'area') {
    orderClause = `CASE WHEN a.name IS NULL OR a.name = '' THEN 1 ELSE 0 END ASC, a.name ${d.nocase()} ${dir}, b.name ${d.nocase()} ASC`;
  } else if (sortKey === 'last_used') {
    // Subquery-based to keep BIN_SELECT_COLS untouched; NULLs (never-used) always sort to the tail.
    const lastUsedExpr = '(SELECT MAX(date) FROM bin_usage_days WHERE bin_id = b.id)';
    orderClause = `CASE WHEN ${lastUsedExpr} IS NULL THEN 1 ELSE 0 END ASC, ${lastUsedExpr} ${dir}, b.name ${d.nocase()} ASC`;
  } else {
    const orderBy = validSorts[sortKey] || 'b.updated_at';
    orderClause = `${orderBy} ${dir}`;
  }

  return {
    ctePrefix,
    whereSQL: whereClauses.join(' AND '),
    orderClause,
    params,
  };
}
