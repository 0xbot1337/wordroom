// «Фразовые глаголы» map — pure logic: turns phrasal.json into a graph in the same shape as
// parseGraph() (so the same renderer, filters and panel machinery work), with precomputed positions.
// Layout: one island per particle (UP, OUT, OFF …) — the particle is the hub, its phrasal verbs sit
// around it in a tidy spiral (grouped by base verb); islands are packed on a sunflower, biggest in the
// middle. Base verbs (GET, TAKE …) are small nodes at the centre of their phrasal verbs, so hovering
// «take» lights up every «take …» across the islands.
import { parseGraph } from './graph-data.js';
import { LEVELS } from '../../lib/labels.js';

export const PHRASAL_EDGE_TYPES = ['family', 'hypernym']; // colours reused from the word map palette: particle link, verb link
export const PHRASAL_KINDS = { particle: 0, verb: 1, entry: 2 };

const GOLDEN = 2.399963;
const ENTRY_STEP = 9; // spiral spacing of the phrasal verbs of one island

/** Radius of an island of `n` phrasal verbs. */
const islandRadius = (n) => ENTRY_STEP * Math.sqrt(n + 1) + 18;

/**
 * Builds the phrasal graph. Returns null when the data has no entries.
 * → parseGraph result + kind[], labels[], entryOf: Map(index → entry)
 */
export function buildPhrasalGraph(data) {
  const entries = Array.isArray(data?.entries) ? data.entries : [];
  if (!entries.length) return null;
  const particleDefs = data.groups?.particles ?? {};
  const verbDefs = data.groups?.verbs ?? {};
  const particleIds = Object.keys(particleDefs);
  const pIndex = new Map(particleIds.map((id, k) => [id, k]));
  const gp = (e) => (e.groups || []).find((x) => pIndex.has(x));
  const gv = (e) => (e.groups || []).find((x) => String(x).startsWith('v:'));
  const other = particleIds.length; // «Без частицы»

  // entries per island, ordered by verb so the same verb stays together
  const islands = Array.from({ length: particleIds.length + 1 }, () => []);
  for (const e of entries) {
    const p = gp(e);
    islands[p ? pIndex.get(p) : other].push(e);
  }
  for (const list of islands) list.sort((a, b) => String(gv(a)).localeCompare(String(gv(b))) || a.en.localeCompare(b.en));

  // islands on a sunflower, the biggest first (= in the middle)
  const order = islands.map((list, k) => k).filter((k) => islands[k].length || k < particleIds.length).sort((a, b) => islands[b].length - islands[a].length || a - b);
  const maxR = islandRadius(islands[order[0]]?.length ?? 0);
  const spread = Math.max(1.25 * maxR, 60);
  const hub = new Array(islands.length).fill(null);
  order.forEach((k, rank) => {
    const a = rank * GOLDEN;
    const r = spread * Math.sqrt(rank + 0.35);
    hub[k] = [Math.cos(a) * r, Math.sin(a) * r];
  });

  // positions of the entries: phyllotaxis spiral around the hub
  const entryPos = new Map();
  islands.forEach((list, k) => {
    const [hx, hy] = hub[k] ?? [0, 0];
    list.forEach((e, m) => {
      const r = ENTRY_STEP * Math.sqrt(m + 1.2) * 1.0 + 8;
      const a = m * GOLDEN;
      entryPos.set(e.id, [hx + Math.cos(a) * r, hy + Math.sin(a) * r]);
    });
  });

  // base verbs: centre of their phrasal verbs
  const verbSum = new Map();
  for (const e of entries) {
    const v = gv(e);
    if (!v) continue;
    const [x, y] = entryPos.get(e.id);
    const s = verbSum.get(v) ?? { x: 0, y: 0, n: 0, k: new Map() };
    s.x += x; s.y += y; s.n++;
    const p = gp(e) ? pIndex.get(gp(e)) : other;
    s.k.set(p, (s.k.get(p) ?? 0) + 1);
    verbSum.set(v, s);
  }

  const nodes = [];
  const kind = [];
  const labels = [];
  const entryOf = new Map();
  const clusters = particleIds.map((id) => particleDefs[id][0]);
  clusters.push('Без частицы');
  const add = (id, x, y, size, level, cluster, k, label) => {
    nodes.push([id, x, y, size, level, cluster]);
    kind.push(k);
    labels.push(label);
    return nodes.length - 1;
  };
  particleIds.forEach((id, k) => {
    const [x, y] = hub[k];
    add(id, x, y, 9, 255, k, PHRASAL_KINDS.particle, particleDefs[id][0]);
  });
  for (const [id, s] of [...verbSum.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const dom = [...s.k.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    add(id, s.x / s.n, s.y / s.n, 5.5, 255, dom, PHRASAL_KINDS.verb, verbDefs[id]?.[0] ?? id.replace(/^v:/, ''));
  }

  const edges = [];
  const entryIdx = [];
  for (const e of entries) {
    const p = gp(e);
    const li = LEVELS.indexOf(e.level);
    const [x, y] = entryPos.get(e.id);
    const idx = add(e.id, x, y, 2.4, li >= 0 ? li : 255, p ? pIndex.get(p) : other, PHRASAL_KINDS.entry, e.en);
    entryOf.set(idx, e);
    entryIdx.push([idx, p, gv(e)]);
  }
  const indexOfId = new Map(nodes.map((nd, k) => [nd[0], k]));
  for (const [idx, p, v] of entryIdx) {
    if (p) edges.push([idx, indexOfId.get(p), 0]);
    if (v && indexOfId.has(v)) edges.push([idx, indexOfId.get(v), 1]);
  }
  const g = parseGraph({ nodes, edges, edgeTypes: PHRASAL_EDGE_TYPES, clusters });
  g.kind = kind;
  g.labels = labels;
  g.entryOf = entryOf;
  g.isPhrasal = true;
  return g;
}

/** Stable small hash of a string. */
export function hashCode(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Search over the phrasal entries: prefix of the phrase, any word of it, or Russian text. */
export function searchPhrasal(g, query, limit = 8) {
  const q = String(query || '').trim().toLowerCase();
  if (!q || !g?.entryOf) return [];
  const exact = [];
  const prefix = [];
  const other = [];
  for (const [i, e] of g.entryOf) {
    const en = e.en.toLowerCase();
    const row = { id: e.id, i, en: e.en, ru: e.ru, level: e.level };
    if (en === q) exact.push(row);
    else if (en.startsWith(q)) prefix.push(row);
    else if (en.includes(` ${q}`) || String(e.ru || '').toLowerCase().includes(q)) other.push(row);
  }
  prefix.sort((a, b) => a.en.length - b.en.length);
  return [...exact, ...prefix, ...other].slice(0, limit);
}
