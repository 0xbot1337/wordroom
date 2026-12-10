// «Коллокации»: pure helpers of the page (filters, head-word grouping, study links). Unit-tested in
// model.test.js. Rows are colloc.json rows as objects (study/adapters.js collocRows).
import { LEVELS } from '../../lib/labels.js';
import { normalize } from '../../lib/normalize.js';

/**
 * The route group is a level ('B1') or a pattern ('adj+noun'); the other filter comes in the query
 * (?level= / ?pattern=). Returns { level, pattern, unknown } — `unknown` for a group that is neither.
 */
export function parseFilters(group, query = {}, patterns = {}) {
  const g = group ? decodeURIComponent(String(group)) : '';
  let level = LEVELS.includes(String(query.level ?? '').toUpperCase()) ? String(query.level).toUpperCase() : null;
  let pattern = query.pattern && patterns[query.pattern] ? String(query.pattern) : null;
  let unknown = false;
  if (g && g !== 'all') {
    if (LEVELS.includes(g.toUpperCase())) level = g.toUpperCase();
    else if (patterns[g]) pattern = g;
    else unknown = true;
  }
  return { level, pattern, unknown };
}

/** Path + query of a filter state (level goes into the path, the pattern into the query unless alone). */
export function filterPath({ level = null, pattern = null } = {}) {
  if (level) return `/collocations/${level}${pattern ? `?pattern=${encodeURIComponent(pattern)}` : ''}`;
  if (pattern) return `/collocations/${encodeURIComponent(pattern)}`;
  return '/collocations';
}

/** Scope string of the learn / review / practice links: 'B1', 'adj+noun' or 'B1~adj+noun'. */
export function scopeOf({ level = null, pattern = null } = {}) {
  return [level, pattern].filter(Boolean).join('~') || null;
}

/** Rows that pass the level, pattern and search filters (a null filter is skipped; `skip` leaves one out for counts). */
export function filterRows(rows, { level = null, pattern = null, q = '' } = {}) {
  const needle = normalize(q);
  return rows.filter((r) => {
    if (level && r.level !== level) return false;
    if (pattern && r.pattern !== pattern) return false;
    if (!needle) return true;
    return normalize(`${r.en} ${r.ru ?? ''} ${r.ex ?? ''}`).includes(needle);
  });
}

/** Counts by level and by pattern over rows already filtered by everything except that dimension. */
export function facetCounts(rows, { level = null, pattern = null, q = '' } = {}) {
  const byLevel = Object.fromEntries(LEVELS.map((l) => [l, 0]));
  for (const r of filterRows(rows, { pattern, q })) if (r.level in byLevel) byLevel[r.level] += 1;
  const byPattern = {};
  for (const r of filterRows(rows, { level, q })) if (r.pattern) byPattern[r.pattern] = (byPattern[r.pattern] ?? 0) + 1;
  return { byLevel, byPattern, all: filterRows(rows, { level, pattern, q }).length };
}

/** Head word label from an id when the search index is not loaded: 'B1:make' → 'make', 'A2:ice-cream' → 'ice cream'. */
export function headLabel(id) {
  const slug = String(id ?? '').split(':').slice(1).join(':') || String(id ?? '');
  return slug.replace(/[-_]+/g, ' ');
}

/**
 * Groups rows by head word: [{ head, rows }]; groups with the most frequent collocations first, rows inside a
 * group by corpus count. Rows without a head share one «other» group at the end.
 */
export function groupByHead(rows) {
  const by = new Map();
  for (const r of rows) {
    const k = r.head || '';
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(r);
  }
  const score = (list) => list.reduce((m, r) => Math.max(m, r.n ?? 0), 0);
  const groups = [...by].map(([head, list]) => ({ head, rows: list.slice().sort((a, b) => (b.n ?? 0) - (a.n ?? 0) || (a.en < b.en ? -1 : 1)) }));
  groups.sort((a, b) => (a.head === '') - (b.head === '') || score(b.rows) - score(a.rows) || (a.head < b.head ? -1 : 1));
  return groups;
}
