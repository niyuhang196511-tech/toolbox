import type { Database } from 'sql.js';
import { dbQuery } from './db.js';
import type { ConsumeRecord, SearchIntent, SearchResult, Stats } from './types.js';

export interface SearchOptions {
  page?: number;
  pageSize?: number;
  /** Province filter from sidebar (separate from intent.province) */
  provinceFilter?: string;
}

export interface SearchResponse {
  results: SearchResult[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  /** Per-province counts for the current query (ignores provinceFilter) */
  provinceCounts: Record<string, number>;
}

function buildConditions(intent: SearchIntent): { conditions: string[]; params: unknown[] } {
  const { province, code, name, category, keywords } = intent;
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (province) {
    conditions.push('province LIKE ?');
    params.push(`%${province}%`);
  }
  // Search code in both structured field AND raw_text (89% of records have code only in raw_text)
  if (code) {
    conditions.push('(code LIKE ? OR raw_text LIKE ?)');
    params.push(`%${code}%`, `%${code}%`);
  }
  if (name) {
    conditions.push('(name LIKE ? OR raw_text LIKE ?)');
    params.push(`%${name}%`, `%${name}%`);
  }
  if (category) {
    conditions.push('(category LIKE ? OR raw_text LIKE ?)');
    params.push(`%${category}%`, `%${category}%`);
  }
  if (keywords && keywords.length > 0) {
    const kwConds = keywords.map(() => '(raw_text LIKE ? OR name LIKE ? OR category LIKE ?)');
    conditions.push(`(${kwConds.join(' OR ')})`);
    for (const kw of keywords) {
      params.push(`%${kw}%`, `%${kw}%`, `%${kw}%`);
    }
  }

  return { conditions, params };
}

export function searchConsumables(
  db: Database,
  intent: SearchIntent,
  options: SearchOptions = {},
): SearchResponse {
  const { page = 1, pageSize = 50, provinceFilter } = options;

  const { conditions, params } = buildConditions(intent);

  // Province counts without the sidebar filter (so tabs always show all matching provinces)
  const provinceCounts: Record<string, number> = {};
  if (conditions.length > 0) {
    const pcSql = `SELECT province, COUNT(*) as cnt FROM consumables WHERE ${conditions.join(' AND ')} GROUP BY province ORDER BY cnt DESC`;
    const pcRows = dbQuery<{ province: string; cnt: number }>(db, pcSql, [...params]);
    for (const row of pcRows) {
      provinceCounts[row.province] = Number(row.cnt);
    }
  }

  // Apply sidebar province filter on top of intent conditions
  const allConditions = [...conditions];
  const allParams = [...params];

  if (provinceFilter) {
    allConditions.push('province = ?');
    allParams.push(provinceFilter);
  }

  if (allConditions.length === 0) {
    return { results: [], total: 0, page, pageSize, totalPages: 0, provinceCounts };
  }

  const whereClause = allConditions.join(' AND ');

  // Count
  const countRow = dbQuery<{ cnt: number }>(
    db, `SELECT COUNT(*) as cnt FROM consumables WHERE ${whereClause}`, [...allParams],
  )[0];
  const total = Number(countRow?.cnt ?? 0);
  const totalPages = Math.ceil(total / pageSize);
  const offset = (page - 1) * pageSize;

  const sql = `
    SELECT id, province, code, name, category, spec, unit, price, notes, source_file, raw_text
    FROM consumables
    WHERE ${whereClause}
    LIMIT ? OFFSET ?
  `;
  const rows = dbQuery<ConsumeRecord>(db, sql, [...allParams, pageSize, offset]);

  const results = rows
    .map(row => ({ ...row, _score: scoreRow(row, intent) }))
    .sort((a, b) => b._score - a._score);

  return { results, total, page, pageSize, totalPages, provinceCounts };
}

function scoreRow(row: ConsumeRecord, intent: SearchIntent): number {
  let score = 0;
  const { province, code, name, category, keywords } = intent;

  if (province && row.province.includes(province)) score += 10;
  if (code) {
    if (row.code === code) score += 20;
    else if (row.code.includes(code)) score += 10;
    else if (row.raw_text.includes(code)) score += 8;
  }
  if (name) {
    if (row.name.includes(name)) score += 15;
    else if (row.raw_text.includes(name)) score += 10;
  }
  if (category && (row.category.includes(category) || row.raw_text.includes(category))) score += 8;
  for (const kw of (keywords ?? [])) {
    if (row.name.includes(kw)) score += 6;
    else if (row.category.includes(kw)) score += 4;
    else if (row.raw_text.includes(kw)) score += 2;
  }
  return score;
}

export function getStats(db: Database): Stats {
  const totalRow = dbQuery<{ cnt: number }>(db, 'SELECT COUNT(*) as cnt FROM consumables')[0];
  const provinces = dbQuery<{ province: string; cnt: number }>(
    db,
    'SELECT province, COUNT(*) as cnt FROM consumables GROUP BY province ORDER BY cnt DESC',
  );
  return { total: Number(totalRow?.cnt ?? 0), provinces };
}

export function getProvinces(db: Database): string[] {
  return dbQuery<{ province: string }>(
    db,
    'SELECT DISTINCT province FROM consumables ORDER BY province',
  ).map(r => r.province);
}
