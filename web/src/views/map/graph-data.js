// Pure logic of the word map: parse graph.json (ARCHITECTURE §2.7) into compact typed arrays,
// adjacency, status groups, filters, search and neighbourhoods. No DOM, no sigma.
import { normalize } from '../../lib/normalize.js';
import { LEVELS } from '../../lib/labels.js';

export const EDGE_TYPE_LABELS = {
  synonym: { one: 'синоним', group: 'Синонимы' },
  antonym: { one: 'антоним', group: 'Антонимы' },
  family: { one: 'однокоренное', group: 'Однокоренные' },
  hypernym: { one: 'общее или частное понятие', group: 'Общее и частное' },
  related: { one: 'связанное слово', group: 'Связанные' },
};

/** Order of connection groups in the panel and legend. */
export const EDGE_TYPE_ORDER = ['synonym', 'antonym', 'family', 'hypernym', 'related'];

export const edgeTypeLabel = (type) => EDGE_TYPE_LABELS[type]?.group ?? type;

/** Learner status groups shown on the map (colour mode «Статус»). */
export const STATUS_GROUPS = [
  { key: 'known', label: 'Знаю' },
  { key: 'review', label: 'Повторяю' },
  { key: 'learning', label: 'Учу' },
  { key: 'new', label: 'Новое' },
  { key: 'none', label: 'Не начато' },
];
export const STATUS_KEYS = STATUS_GROUPS.map((g) => g.key);

/**
 * Status group of a progress item:
 * known → «Знаю», review → «Повторяю», learning with an FSRS card → «Учу»,
 * introduced but unscheduled (or status new with firstSeen) → «Новое», nothing / paused → «Не начато».
 */
export function statusGroup(item) {
  if (!item) return 'none';
  switch (item.status) {
    case 'known': return 'known';
    case 'review': return item.card ? 'review' : 'new';
    case 'learning': return item.card ? 'learning' : 'new';
    case 'new': return item.firstSeen ? 'new' : 'none';
    default: return 'none';
  }
}

/** «Мои слова» = learning, review or known. */
export const isMine = (group) => group === 'known' || group === 'review' || group === 'learning';

/** Headword of a word id: 'A1:you' → 'you'. */
export function headwordOf(id) {
  const s = String(id ?? '');
  const i = s.indexOf(':');
  return i >= 0 ? s.slice(i + 1) : s;
}

/** Level code of a level index from graph.json (index into A1..C2; anything else → 'X'). */
export const levelCode = (ix, levels = LEVELS) => levels[ix] ?? 'X';

/**
 * Parses raw graph.json into typed arrays + CSR adjacency. Invalid edges (unknown index,
 * self loops) are dropped. Keeps every edge (also parallel ones of different types).
 */
/**
 * Indices of the dense part of the map: words within the 96th percentile of the distance to the middle.
 * A thin ring of words with no links lies far outside and would shrink everything else to a small disc.
 */
export function coreNodes(g, share = 0.96) {
  if (g.n < 200) return Array.from({ length: g.n }, (_, i) => i);
  const mid = (a) => Float64Array.from(a.subarray ? a.subarray(0, g.n) : a.slice(0, g.n)).sort()[g.n >> 1];
  const cx = mid(g.x), cy = mid(g.y);
  const dist = Float64Array.from({ length: g.n }, (_, i) => Math.hypot(g.x[i] - cx, g.y[i] - cy));
  const limit = dist.slice().sort()[Math.floor((g.n - 1) * share)];
  const out = [];
  for (let i = 0; i < g.n; i++) if (dist[i] <= limit) out.push(i);
  return out;
}

export function parseGraph(raw) {
  const nodesIn = Array.isArray(raw?.nodes) ? raw.nodes : [];
  const edgesIn = Array.isArray(raw?.edges) ? raw.edges : [];
  const n = nodesIn.length;
  const ids = new Array(n);
  const index = new Map();
  const x = new Float32Array(n);
  const y = new Float32Array(n);
  const size = new Float32Array(n);
  const level = new Uint8Array(n);
  const cluster = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const row = nodesIn[i] || [];
    ids[i] = String(row[0]);
    index.set(ids[i], i);
    x[i] = Number(row[1]) || 0;
    y[i] = Number(row[2]) || 0;
    size[i] = Number(row[3]) || 1;
    level[i] = Number.isInteger(row[4]) && row[4] >= 0 && row[4] < 255 ? row[4] : 255;
    cluster[i] = Number.isInteger(row[5]) ? row[5] : -1;
  }
  // Allocate compact edge storage directly rather than retaining three temporary JS arrays.
  const src = new Int32Array(edgesIn.length);
  const tgt = new Int32Array(edgesIn.length);
  const typ = new Uint8Array(edgesIn.length);
  let m = 0;
  for (const e of edgesIn) {
    const s = e?.[0];
    const t = e?.[1];
    if (!Number.isInteger(s) || !Number.isInteger(t) || s === t || s < 0 || t < 0 || s >= n || t >= n) continue;
    src[m] = s;
    tgt[m] = t;
    typ[m++] = Number.isInteger(e[2]) ? e[2] : 0;
  }
  const edgeSrc = src.subarray(0, m);
  const edgeTgt = tgt.subarray(0, m);
  const edgeType = typ.subarray(0, m);
  // CSR adjacency (both directions).
  const degree = new Int32Array(n + 1);
  for (let k = 0; k < m; k++) { degree[edgeSrc[k] + 1]++; degree[edgeTgt[k] + 1]++; }
  for (let i = 0; i < n; i++) degree[i + 1] += degree[i];
  const adjStart = degree;
  const fill = adjStart.slice(0, n);
  const adjNode = new Int32Array(2 * m);
  const adjEdge = new Int32Array(2 * m);
  for (let k = 0; k < m; k++) {
    const a = edgeSrc[k];
    const b = edgeTgt[k];
    adjNode[fill[a]] = b; adjEdge[fill[a]++] = k;
    adjNode[fill[b]] = a; adjEdge[fill[b]++] = k;
  }
  const edgeTypes = Array.isArray(raw?.edgeTypes) && raw.edgeTypes.length ? raw.edgeTypes.map(String) : [...EDGE_TYPE_ORDER];
  const clusters = Array.isArray(raw?.clusters) ? raw.clusters.map(String) : [];
  return { n, m, ids, index, x, y, size, level, cluster, edgeSrc, edgeTgt, edgeType, adjStart, adjNode, adjEdge, edgeTypes, clusters };
}

/** Degree of node i. */
export const degreeOf = (g, i) => g.adjStart[i + 1] - g.adjStart[i];

/** Set of neighbour indices of node i (optionally only through allowed edge types). */
export function neighbours(g, i, allowedTypes = null) {
  const out = new Set();
  if (i == null || i < 0) return out;
  for (let p = g.adjStart[i]; p < g.adjStart[i + 1]; p++) {
    if (allowedTypes && !allowedTypes.has(g.edgeTypes[g.edgeType[g.adjEdge[p]]])) continue;
    out.add(g.adjNode[p]);
  }
  return out;
}

/**
 * Connections of node i grouped by edge type, in EDGE_TYPE_ORDER (unknown types last).
 * Each group: { type, label, items: [{ i, id, en }] } sorted by node size (frequency) desc.
 * A neighbour appears once per type.
 */
export function connectionsOf(g, i) {
  if (i == null || i < 0) return [];
  const byType = new Map();
  for (let p = g.adjStart[i]; p < g.adjStart[i + 1]; p++) {
    const type = g.edgeTypes[g.edgeType[g.adjEdge[p]]] ?? 'related';
    const j = g.adjNode[p];
    if (!byType.has(type)) byType.set(type, new Map());
    byType.get(type).set(j, { i: j, id: g.ids[j], en: headwordOf(g.ids[j]) });
  }
  const order = [...EDGE_TYPE_ORDER, ...[...byType.keys()].filter((t) => !EDGE_TYPE_ORDER.includes(t))];
  return order
    .filter((t) => byType.has(t))
    .map((type) => ({
      type,
      label: edgeTypeLabel(type),
      items: [...byType.get(type).values()].sort((a, b) => g.size[b.i] - g.size[a.i] || a.en.localeCompare(b.en)),
    }));
}

/**
 * Neighbourhood of node i up to `depth` (1 or 2) for the local graph.
 * Second ring is capped by `maxSecond` (most frequent first) so the picture stays readable.
 * Returns { center, ring1: [i…], ring2: [i…], edges: [{ a, b, type }] } (edges only among kept nodes).
 */
export function neighbourhood(g, i, { depth = 1, maxFirst = 24, maxSecond = 24, allowedTypes = null } = {}) {
  if (i == null || i < 0 || i >= g.n) return { center: -1, ring1: [], ring2: [], edges: [] };
  const bySize = (a, b) => g.size[b] - g.size[a];
  const ring1 = [...neighbours(g, i, allowedTypes)].sort(bySize).slice(0, maxFirst);
  const kept = new Set([i, ...ring1]);
  let ring2 = [];
  if (depth >= 2) {
    const cand = new Map();
    for (const j of ring1) {
      for (const k of neighbours(g, j, allowedTypes)) {
        if (!kept.has(k)) cand.set(k, (cand.get(k) || 0) + 1);
      }
    }
    ring2 = [...cand.keys()].sort((a, b) => cand.get(b) - cand.get(a) || bySize(a, b)).slice(0, maxSecond);
    ring2.forEach((k) => kept.add(k));
  }
  const edges = [];
  const seen = new Set();
  for (const a of kept) {
    for (let p = g.adjStart[a]; p < g.adjStart[a + 1]; p++) {
      const b = g.adjNode[p];
      if (!kept.has(b)) continue;
      const type = g.edgeTypes[g.edgeType[g.adjEdge[p]]] ?? 'related';
      if (allowedTypes && !allowedTypes.has(type)) continue;
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ a, b, type });
    }
  }
  return { center: i, ring1, ring2, edges };
}

// ---------------------------------------------------------------- filters
/**
 * Default filter state. Set-valued fields: null = all. cluster: -1 = all.
 * levels (A1…C2), fine (A1+ …), pos (noun, verb …), edgeTypes, status (new | learning | known | fav).
 */
export const defaultFilters = () => ({ levels: null, fine: null, pos: null, edgeTypes: null, status: null, mine: false, cluster: -1 });

const setOn = (s) => Boolean(s && s.size);

export function filtersActive(f) {
  return Boolean(setOn(f.levels) || setOn(f.fine) || setOn(f.pos) || setOn(f.edgeTypes) || setOn(f.status) || f.mine || f.cluster >= 0);
}

/** Filter keys of «мой статус»: новые / учу / знаю / избранное. */
export const STATUS_FILTERS = [
  { key: 'new', label: 'Новые' },
  { key: 'learning', label: 'Учу' },
  { key: 'known', label: 'Знаю' },
  { key: 'fav', label: 'Избранное' },
];

const statusMatches = (key, group, fav) => {
  if (key === 'new') return group === 'none' || group === 'new';
  if (key === 'learning') return group === 'learning' || group === 'review';
  if (key === 'known') return group === 'known';
  return key === 'fav' && fav;
};

/**
 * Attaches search.json-derived metadata (Russian gloss, part of speech, fine level) to the parsed
 * graph: g.meta = { ru[], translations[], estimated Uint8Array, pos Uint8Array, posList[], fine Uint8Array, fineList[] } (255 = unknown).
 * Safe when the index has no fine / pos column.
 */
export function attachMeta(g, search) {
  if (!search?.rows || !g) return null;
  const col = search.col ?? Object.fromEntries((search.fields || []).map((f, k) => [f, k]));
  const posList = [];
  const fineList = [];
  const ru = new Array(g.n).fill('');
  const translations = new Array(g.n);
  const estimated = new Uint8Array(g.n);
  const pos = new Uint8Array(g.n).fill(255);
  const fine = new Uint8Array(g.n).fill(255);
  const byId = search.byId ?? new Map(search.rows.map((r) => [r[col.id], r]));
  for (let i = 0; i < g.n; i++) {
    const row = byId.get(g.ids[i]);
    if (!row) continue;
    const r = col.ru != null ? String(row[col.ru] ?? '') : '';
    translations[i] = r;
    estimated[i] = row[col.lsrc] === 'freq';
    ru[i] = r.split(/[;,]/)[0].trim();
    if (col.pos != null && row[col.pos]) {
      let p = posList.indexOf(row[col.pos]);
      if (p < 0) { p = posList.length; posList.push(row[col.pos]); }
      pos[i] = p;
    }
    if (col.fine != null && row[col.fine]) {
      let p = fineList.indexOf(row[col.fine]);
      if (p < 0) { p = fineList.length; fineList.push(row[col.fine]); }
      fine[i] = p;
    }
  }
  g.meta = { ru, translations, estimated, pos, posList, fine, fineList };
  return g.meta;
}

/** Label of node i for the map: «en» or «en · ru». */
export function labelOf(g, i, withRu = false) {
  const en = g.labels?.[i] ?? headwordOf(g.ids[i]);
  const ru = withRu ? g.meta?.ru?.[i] ?? g.entryOf?.get(i)?.ru : '';
  return ru ? `${en} · ${ru}` : en;
}

/**
 * Pure predicate builder: returns { nodeVisible(i), edgeVisible(k), nodeMask, edgeMask } for the
 * filters. The masks are computed once (O(n + m)), so reducers only read a byte per item.
 * statusOf(i) → status group key, favOf(i) → boolean (both only used by the learner filters).
 */
export function makeVisibility(g, f, statusOf = () => 'none', levels = LEVELS, favOf = () => false) {
  const lv = setOn(f.levels) ? f.levels : null;
  const fn = setOn(f.fine) ? f.fine : null;
  const ps = setOn(f.pos) ? f.pos : null;
  const et = setOn(f.edgeTypes) ? f.edgeTypes : null;
  const st = setOn(f.status) ? [...f.status] : null;
  const cl = Number.isInteger(f.cluster) && f.cluster >= 0 ? f.cluster : -1;
  const meta = g.meta;
  const nodeMask = new Uint8Array(g.n);
  for (let i = 0; i < g.n; i++) {
    let ok = true;
    if (lv && !lv.has(levelCode(g.level[i], levels))) ok = false;
    else if (cl >= 0 && g.cluster[i] !== cl) ok = false;
    else if (fn && !(meta && meta.fine[i] !== 255 && fn.has(meta.fineList[meta.fine[i]]))) ok = false;
    else if (ps && !(meta && meta.pos[i] !== 255 && ps.has(meta.posList[meta.pos[i]]))) ok = false;
    else if (f.mine || st) {
      const group = statusOf(i);
      if (f.mine && !isMine(group)) ok = false;
      else if (st) {
        const fav = favOf(i);
        ok = st.some((key) => statusMatches(key, group, fav));
      }
    }
    nodeMask[i] = ok ? 1 : 0;
  }
  const edgeMask = new Uint8Array(g.m);
  for (let k = 0; k < g.m; k++) {
    edgeMask[k] = nodeMask[g.edgeSrc[k]] && nodeMask[g.edgeTgt[k]] && (!et || et.has(g.edgeTypes[g.edgeType[k]])) ? 1 : 0;
  }
  return { nodeVisible: (i) => nodeMask[i] === 1, edgeVisible: (k) => edgeMask[k] === 1, nodeMask, edgeMask };
}

/** Counts visible nodes and edges for the current filters. */
export function countVisible(g, vis) {
  let nodes = 0;
  let edges = 0;
  for (let i = 0; i < g.n; i++) if (vis.nodeVisible(i)) nodes++;
  for (let k = 0; k < g.m; k++) if (vis.edgeVisible(k)) edges++;
  return { nodes, edges };
}

/**
 * Anchor of every cluster for the topic labels: the median position of its nodes (graph.json
 * coordinates, y not flipped) and the node count. Clusters with fewer than `min` nodes are skipped.
 */
export function clusterAnchors(g, min = 8) {
  const xs = g.clusters.map(() => []);
  const ys = g.clusters.map(() => []);
  for (let i = 0; i < g.n; i++) {
    const c = g.cluster[i];
    if (c < 0 || c >= xs.length) continue;
    xs[c].push(g.x[i]);
    ys[c].push(g.y[i]);
  }
  const med = (a) => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
  const out = [];
  for (let c = 0; c < xs.length; c++) {
    if (xs[c].length < min) continue;
    out.push({ k: c, label: g.clusters[c], n: xs[c].length, x: med(xs[c]), y: med(ys[c]) });
  }
  return out;
}

/** Counts nodes per status group (for the legend). */
export function countByStatus(g, statusOf) {
  const out = Object.fromEntries(STATUS_KEYS.map((k) => [k, 0]));
  for (let i = 0; i < g.n; i++) out[statusOf(i)] = (out[statusOf(i)] || 0) + 1;
  return out;
}

// ---------------------------------------------------------------- search
/**
 * Searches search.json rows for the map. Only ids present in the graph are returned.
 * Order: exact English match, English prefix (shorter first), Russian word prefix.
 * Returns up to `limit` row objects { id, en, ru, level, lsrc }.
 */
export function searchWords(searchIndex, query, inGraph = () => true, limit = 8) {
  const q = normalize(query || '');
  if (!q || !searchIndex?.rows) return [];
  const { col, rows } = searchIndex;
  const exact = [];
  const prefix = [];
  const ru = [];
  for (const row of rows) {
    const en = normalize(row[col.en]);
    if (en === q) exact.push(row);
    else if (en.startsWith(q)) { if (prefix.length < 200) prefix.push(row); }
    else if (ru.length < 50) {
      const r = normalize(row[col.ru]);
      if (r.startsWith(q) || r.includes(` ${q}`) || r.includes(`;${q}`)) ru.push(row);
    }
  }
  prefix.sort((a, b) => String(a[col.en]).length - String(b[col.en]).length);
  const out = [];
  const seen = new Set();
  for (const row of [...exact, ...prefix, ...ru]) {
    const id = row[col.id];
    if (seen.has(id) || !inGraph(id)) continue;
    seen.add(id);
    out.push({ id, en: row[col.en], ru: row[col.ru], level: row[col.level], lsrc: col.lsrc != null ? row[col.lsrc] : undefined });
    if (out.length >= limit) break;
  }
  return out;
}

// ---------------------------------------------------------------- chunked work
/**
 * Runs `work(start, end)` over [0, total) in chunks during idle time so the main thread stays
 * responsive. `onProgress(done, total)` after each chunk. Resolves when done; rejects with
 * { aborted: true } when signal.aborted.
 */
export function runChunked(total, work, { chunk = 2000, onProgress, signal, schedule = scheduleIdle } = {}) {
  return new Promise((resolve, reject) => {
    let pos = 0;
    const step = (deadline) => {
      if (signal?.aborted) { reject(Object.assign(new Error('aborted'), { aborted: true })); return; }
      const started = Date.now();
      do {
        const end = Math.min(total, pos + chunk);
        work(pos, end);
        pos = end;
      } while (pos < total && (deadline?.timeRemaining ? deadline.timeRemaining() > 4 : Date.now() - started < 8));
      onProgress?.(pos, total);
      if (pos >= total) resolve();
      else schedule(step);
    };
    if (total <= 0) { onProgress?.(0, 0); resolve(); return; }
    schedule(step);
  });
}

/** requestIdleCallback with a timeout, falling back to setTimeout. */
export function scheduleIdle(fn) {
  if (typeof requestIdleCallback === 'function') return requestIdleCallback(fn, { timeout: 60 });
  return setTimeout(() => fn(null), 0);
}
