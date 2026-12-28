// Library search model (pure, no DOM): one flat entry shape for dictionary words, phrasal verbs,
// picture materials and the learner's own words, a precomputed normalized index, ranked lookup
// (exact > prefix > substring on en and ru) and the filters/sorts of the Library page.
// Budget: ≤ 50 ms per keystroke over ~20k entries (ARCHITECTURE §9). Everything that can be
// precomputed (normalized strings, Russian alternatives, sort keys) is done once in buildIndex().
import { normalize } from '../../lib/normalize.js';
import { LEVELS, FINE_LEVELS } from '../../lib/labels.js';

export const PAGE_SIZE = 50;
export const LISTED = new Set(['wordroom', 'cefrj', 'octanove']);
export const SORTS = ['freq', 'az', 'level', 'recent', 'shuffle'];
export const MODES = ['random', 'feed'];

/** Pure: deterministic pseudo-random number in [0, 1) for (seed, n) — the shuffle order is stable per seed. */
export function hashUnit(seed, n) {
  let h = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((n | 0) + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** A fresh shuffle seed (positive 31-bit integer). */
export const newSeed = () => 1 + Math.floor(Math.random() * 2147483646);
export const COLLECTION_FILTERS = ['words', 'phrasal', 'images', 'custom'];
export const STATUS_FILTERS = ['new', 'learning', 'review', 'known', 'paused'];

// normalize() for the common plain cases (lowercase Latin or Cyrillic words), full rule otherwise.
const PLAIN_LAT = /^[a-z0-9' -]*$/;
const PLAIN_CYR = /^[а-яё0-9' -]*$/;
export function fastNormalize(value) {
  const s = String(value ?? '');
  const lower = s.toLowerCase();
  if ((PLAIN_LAT.test(lower) || PLAIN_CYR.test(lower)) && !/^[ ,]|[ ]$|  /.test(lower)) return lower.replace(/ё/g, 'е');
  return normalize(s);
}

const LEVEL_INDEX = Object.fromEntries(LEVELS.map((l, i) => [l, i]));
const stripParens = (s) => String(s ?? '').replace(/\s*[([][^)\]]*[)\]]\s*/g, ' ');
const collator = typeof Intl !== 'undefined' ? new Intl.Collator('en', { sensitivity: 'base', numeric: true }) : null;

/**
 * Entry: { key, c, id, en, ru, level, pos, lsrc, ix, rank, ipa, audio, tag,
 *          _en, _ru, _ruParts, _lvl, _order }
 * _en/_ru are normalized; _ruParts are the normalized `;`/`,` alternatives of ru (parenthesised
 * comments removed); _order is the frequency order (rank when the data has it, else level order).
 */
export function makeEntry(e, order = 0) {
  const ru = String(e.ru ?? '');
  const ruClean = stripParens(ru);
  return {
    key: `${e.c}:${e.id}`,
    c: e.c,
    id: e.id,
    en: String(e.en ?? ''),
    ru,
    level: e.level ?? null,
    pos: e.pos ?? '',
    lsrc: e.lsrc ?? null,
    fine: e.fine ?? null,
    ix: Number.isInteger(e.ix) ? e.ix : null,
    rank: Number.isFinite(e.rank) ? e.rank : null,
    ipa: e.ipa ?? '',
    audio: e.audio ?? null,
    tag: e.tag ?? null,
    _en: fastNormalize(e.en),
    _ru: fastNormalize(ruClean.trim()),
    _ruParts: ruClean.split(/[;,]/).map((p) => fastNormalize(p.trim())).filter(Boolean),
    _lvl: e.level && e.level in LEVEL_INDEX ? LEVEL_INDEX[e.level] : 9,
    _order: order,
  };
}

/**
 * Entries from search.json ({fields, rows}). Optional fields (ipa, rank, audio) are used when the
 * data has them. Frequency order: rank when present, otherwise level, then position in the level
 * (level files are ordered listed-by-frequency, then estimated-by-frequency — §2.3).
 */
export function entriesFromSearch(search) {
  const fields = search?.fields ?? ['id', 'en', 'ru', 'level', 'pos', 'ix', 'lsrc'];
  const col = Object.fromEntries(fields.map((f, i) => [f, i]));
  const rows = search?.rows ?? [];
  const out = new Array(rows.length);
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    const level = r[col.level];
    const ix = r[col.ix];
    const rank = col.rank != null ? r[col.rank] : null;
    const lvl = level in LEVEL_INDEX ? LEVEL_INDEX[level] : 9;
    const order = Number.isFinite(rank) ? rank : 1e7 + lvl * 1e6 + (Number.isInteger(ix) ? ix : i);
    out[i] = makeEntry({
      c: 'words', id: r[col.id], en: r[col.en], ru: r[col.ru], level, pos: r[col.pos], ix, lsrc: r[col.lsrc], fine: col.fine != null ? r[col.fine] : null,
      rank, ipa: col.ipa != null ? r[col.ipa] : '', audio: col.audio != null ? r[col.audio] : null,
    }, order);
  }
  return out;
}

/** Entries from StudyItems (study/adapters.js: phrasal, images, custom). */
export function entriesFromItems(items = [], startOrder = 2e7) {
  return items.map((it, i) => makeEntry({
    c: it.collection, id: it.id, en: it.en, ru: it.ru, level: it.level, pos: it.pos, lsrc: it.lsrc, fine: it.fine,
    ipa: it.ipa, audio: it.audio, tag: it.tag,
  }, startOrder + i));
}

/** Entry for a custom progress item (p:custom:<uuid>). */
export function entryFromCustom(p, order = 3e7) {
  return makeEntry({ c: 'custom', id: p.id, en: p.en, ru: p.ru, level: /^[ABC][12]$/.test(p.level ?? '') ? p.level : null, pos: p.kind === 'phrasal' ? 'phrasal' : p.pos, tag: 'Моё слово' }, order);
}

/** Match tier of an entry for a normalized query: 0 exact, 1 prefix, 2 substring, -1 none. */
export function matchTier(e, q, { latin = true, cyrillic = true } = {}) {
  let best = -1;
  if (latin && e._en) {
    if (e._en === q) return 0;
    if (e._en.startsWith(q)) best = 1;
    else if (e._en.includes(q)) best = 2;
  }
  if (cyrillic && e._ru) {
    const parts = e._ruParts;
    for (let i = 0; i < parts.length; i += 1) {
      if (parts[i] === q) return 0;
    }
    if (best !== 1) {
      for (let i = 0; i < parts.length; i += 1) {
        if (parts[i].startsWith(q)) { best = 1; break; }
      }
    }
    if (best < 0 && e._ru.includes(q)) best = 2;
  }
  return best;
}

const HAS_CYR = /[а-яё]/i;
const HAS_LAT = /[a-z]/i;

/** Which sides a query can match: a Cyrillic query never matches en and vice versa. */
export function scriptsOf(q) {
  const cyr = HAS_CYR.test(q);
  const lat = HAS_LAT.test(q);
  if (!cyr && !lat) return { latin: true, cyrillic: true };
  return { latin: lat || !cyr, cyrillic: cyr || !lat };
}

/**
 * Filter object: { levels: Set|[] , pos, status, lsrc: ''|'listed'|'estimated', list: ''|'favorites'|'difficult' }
 * ctx: { statusOf(key) → status, progressOf(key) → item|null }
 */
export function passesFilters(e, f, ctx) {
  if (f.levels?.length && !f.levels.includes(e.level)) return false;
  if (f.fine?.length && !f.fine.includes(e.fine)) return false;
  if (f.pos && e.pos !== f.pos) return false;
  if (f.lsrc === 'listed' && !LISTED.has(e.lsrc)) return false;
  if (f.lsrc === 'estimated' && e.lsrc !== 'freq') return false;
  if (f.status && ctx.statusOf(e.key) !== f.status) return false;
  if (f.list === 'favorites' && !ctx.progressOf(e.key)?.fav) return false;
  if (f.list === 'difficult' && !ctx.progressOf(e.key)?.hard) return false;
  return true;
}

const byOrder = (a, b) => a._order - b._order;
const STATIC_SORTS = new Set(['freq', 'az', 'level']);
const orderedCache = new WeakMap(); // entries array → { sort → sorted copy }

/** Entries sorted by a static sort (freq | az | level), computed once per array and sort. */
export function ordered(entries, sort = 'freq') {
  let per = orderedCache.get(entries);
  if (!per) { per = {}; orderedCache.set(entries, per); }
  if (!per[sort]) per[sort] = entries.slice().sort(compareBy(sort, {}));
  return per[sort];
}

let last = { entries: null, sig: '', ctx: null, q: '', single: false, matched: null };

function compareBy(sort, ctx) {
  // Normalized headwords compare by code unit (fast); ties fall back to the collator, then frequency.
  const az = (a, b) => (a._en < b._en ? -1 : a._en > b._en ? 1 : 0) || (collator ? collator.compare(a.en, b.en) : 0) || a._order - b._order;
  switch (sort) {
    case 'az': return az;
    case 'level': return (a, b) => a._lvl - b._lvl || a._order - b._order;
    case 'shuffle': {
      const seed = ctx.seed ?? 1;
      return (a, b) => hashUnit(seed, a._order) - hashUnit(seed, b._order) || a._order - b._order;
    }
    case 'recent': {
      const t = ctx.lastStudied ?? (() => 0);
      return (a, b) => (t(b.key) || 0) - (t(a.key) || 0) || a._order - b._order;
    }
    default: return byOrder;
  }
}

/**
 * Runs a search. Returns { results: Entry[], total, ms }.
 *   entries — Entry[] (already restricted to the chosen collection or list)
 *   query   — raw text; ranked exact > prefix > substring, then by `sort`
 *   filters — see passesFilters
 *   sort    — 'freq' | 'az' | 'level' | 'recent'
 *   ctx     — { statusOf, progressOf, lastStudied(key) → ms }
 *   forms   — forms.json when it is loaded: «went» and «neighbour» lead to the headwords go and neighbor
 * `form` in the result is the headword found this way.
 */
export function runSearch(entries, { query = '', filters = {}, sort = 'freq', ctx = {}, forms = null } = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const q = normalize(query);
  const c = { statusOf: () => 'new', progressOf: () => null, ...ctx };
  const cmp = compareBy(sort, c);
  const needsFilter = Boolean(filters.levels?.length || filters.fine?.length || filters.pos || filters.lsrc || filters.status || filters.list);
  // Static orders are precomputed: walk a pre-sorted copy, and tiers come out already sorted.
  const presorted = STATIC_SORTS.has(sort || 'freq');
  const list = presorted ? ordered(entries, sort || 'freq') : entries;
  let results;
  let form = null;
  if (!q) {
    results = needsFilter ? list.filter((e) => passesFilters(e, filters, c)) : list.slice();
    if (!presorted) results.sort(cmp);
  } else {
    const scripts = scriptsOf(q);
    const single = q.length === 1; // one letter: exact and prefix only (substring would match everything)
    // Typing forward narrows: every match of «hap» also matches «ha», so only the previous
    // matches are scanned (same entries, filters, sort and store context).
    const sig = `${sort}|${c.seed ?? ''}|${JSON.stringify(filters)}`;
    const prev = last.entries === entries && last.sig === sig && last.ctx === ctx && last.q && q.startsWith(last.q) && !last.single
      ? last.matched : null;
    const scan = prev ?? list;
    const tiers = [[], [], []];
    const matched = [];
    for (let i = 0; i < scan.length; i += 1) {
      const e = scan[i];
      if (!prev && needsFilter && !passesFilters(e, filters, c)) continue;
      const tier = matchTier(e, q, scripts);
      if (tier < 0 || (single && tier === 2)) continue;
      tiers[tier].push(e);
      matched.push(e);
    }
    if (!presorted) for (const t of tiers) t.sort(cmp);
    results = tiers[0].concat(tiers[1], tiers[2]);
    const formId = forms && Object.hasOwn(forms, q) ? forms[q] : null;
    if (formId && !tiers[0].length) {
      form = entries.find((e) => e.c === 'words' && e.id === formId && (!needsFilter || passesFilters(e, filters, c))) ?? null;
      if (form) results = [form, ...results.filter((e) => e !== form)];
    }
    // matched keeps the scan order (the sort order when presorted), so narrowing stays sorted.
    last = { entries, sig, ctx, q, single, matched };
  }
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { results, total: results.length, form, ms: t1 - t0 };
}

/** Map key → last review time (ms) from the reviews log ({k, t}). */
export function lastStudiedMap(reviews = []) {
  const m = new Map();
  for (const r of reviews) {
    if (!r?.k) continue;
    const prev = m.get(r.k);
    if (!prev || r.t > prev) m.set(r.k, r.t);
  }
  return m;
}

// ---------------------------------------------------------------- URL state
/** Query string object → filter state. Unknown values are ignored. */
export function stateFromQuery(query = {}, list = '') {
  const levels = String(query.lv ?? '').split(',').filter((l) => LEVELS.includes(l));
  return {
    q: String(query.q ?? ''),
    levels,
    fine: String(query.fn ?? '').split(',').filter((l) => FINE_LEVELS.includes(l)),
    mode: MODES.includes(query.mode) ? query.mode : '',
    seed: Number.parseInt(query.seed, 10) > 0 ? Number.parseInt(query.seed, 10) : 0,
    pos: String(query.pos ?? ''),
    status: STATUS_FILTERS.includes(query.st) ? query.st : '',
    lsrc: query.src === 'listed' || query.src === 'estimated' ? query.src : '',
    c: list === 'mine' ? 'custom' : COLLECTION_FILTERS.includes(query.c) ? query.c : 'words',
    sort: SORTS.includes(query.sort) ? query.sort : 'freq',
  };
}

/** Filter state → compact query object (defaults omitted). */
export function queryFromState(s) {
  const q = {};
  if (s.q) q.q = s.q;
  if (s.levels?.length) q.lv = LEVELS.filter((l) => s.levels.includes(l)).join(',');
  if (s.fine?.length) q.fn = FINE_LEVELS.filter((l) => s.fine.includes(l)).join(',');
  if (s.mode) q.mode = s.mode;
  if (s.seed && (s.mode || s.sort === 'shuffle')) q.seed = String(s.seed);
  if (s.pos) q.pos = s.pos;
  if (s.status) q.st = s.status;
  if (s.lsrc) q.src = s.lsrc;
  if (s.c && s.c !== 'words') q.c = s.c;
  if (s.sort && s.sort !== 'freq') q.sort = s.sort;
  return q;
}

/** Number of active filters (for the «Фильтры» button). */
export const activeFilterCount = (s) => (s.levels?.length ? 1 : 0) + (s.fine?.length ? 1 : 0) + (s.pos ? 1 : 0) + (s.status ? 1 : 0) + (s.lsrc ? 1 : 0);
