// Semantic map (ego network) — pure logic: relation kinds, the ego graph from rel.json (or the
// fallback built from graph.json edges + word details) and a short force layout.
// rel.json contract (spec/v3-plan.md §1.4): { types: [...], adj: { id: [[typeIndex, id, weight 0..1], …] } }.
import { allSynonyms } from '../../study/senses.js';

export const REL_TYPES = ['hyper', 'hypo', 'part', 'whole', 'assoc', 'syn', 'ant', 'colloc', 'family'];

/** Legend kinds, in display order. `directed`: the arrow goes general → specific / whole → part. */
export const SEM_KINDS = [
  { kind: 'taxonomy', label: 'Общее → частное', hint: 'стрелка ведёт от общего понятия к частному', directed: true },
  { kind: 'part', label: 'Части', hint: 'стрелка ведёт от целого к его части', directed: true },
  { kind: 'assoc', label: 'Ассоциации', hint: 'слова, которые часто вспоминаются вместе', directed: false },
  { kind: 'syn', label: 'Синонимы', hint: 'близкие по смыслу слова', directed: false },
  { kind: 'ant', label: 'Антонимы', hint: 'слова с противоположным смыслом', directed: false },
  { kind: 'colloc', label: 'Коллокации', hint: 'слова, которые часто стоят рядом', directed: false },
  { kind: 'family', label: 'Однокоренные', hint: 'слова от одного корня', directed: false },
];
export const SEM_KIND_KEYS = SEM_KINDS.map((k) => k.kind);

/** relation type → { kind, dir } where dir = 1: arrow source → target, -1: target → source, 0: none. */
const TYPE_INFO = {
  hyper: { kind: 'taxonomy', dir: -1 }, // target is more general than the source
  hypo: { kind: 'taxonomy', dir: 1 },
  taxo: { kind: 'taxonomy', dir: 0 }, // fallback: graph.json «общее или частное», direction unknown
  part: { kind: 'part', dir: 1 }, // the source has the target as a part
  whole: { kind: 'part', dir: -1 },
  assoc: { kind: 'assoc', dir: 0 },
  syn: { kind: 'syn', dir: 0 },
  ant: { kind: 'ant', dir: 0 },
  colloc: { kind: 'colloc', dir: 0 },
  family: { kind: 'family', dir: 0 },
};

export const kindOfType = (type) => TYPE_INFO[type]?.kind ?? 'assoc';
export const kindLabel = (kind) => SEM_KINDS.find((k) => k.kind === kind)?.label ?? kind;

/** Edges of a word from rel.json: [{ to, type, w }] (unknown type indices are skipped). */
export function relEdgesOf(rel, id) {
  const list = rel?.adj?.[id];
  if (!Array.isArray(list)) return [];
  const types = rel.types || REL_TYPES;
  const out = [];
  for (const e of list) {
    const type = types[e?.[0]];
    if (!type || typeof e[1] !== 'string') continue;
    out.push({ to: e[1], type, w: Number(e[2]) || 0 });
  }
  return out;
}

/** graph.json edge type → relation type (fallback when rel.json is missing). */
const GRAPH_TYPE = { synonym: 'syn', antonym: 'ant', family: 'family', hypernym: 'taxo', related: 'assoc' };

/**
 * Fallback edges of a word without rel.json: graph.json neighbours (typed) plus the lists of the
 * word's details (synonyms / antonyms / family as lemmas, collocations as phrases).
 * `lemmaToId(lemma)` → word id or null; `details` may be null.
 */
export function fallbackEdges(g, id, { details = null, lemmaToId = () => null } = {}) {
  const out = [];
  const i = g?.index?.get(id);
  if (i != null) {
    for (let p = g.adjStart[i]; p < g.adjStart[i + 1]; p++) {
      const type = GRAPH_TYPE[g.edgeTypes[g.edgeType[g.adjEdge[p]]]] ?? 'assoc';
      // frequent words first: weight from node size
      out.push({ to: g.ids[g.adjNode[p]], type, w: Math.min(1, 0.3 + g.size[g.adjNode[p]] / 12) });
    }
  }
  const add = (list, type, w) => {
    for (const lemma of list || []) {
      const to = lemmaToId(lemma);
      if (to && to !== id) out.push({ to, type, w });
    }
  };
  if (details) {
    add(allSynonyms(details), 'syn', 0.7);
    add(details.antonyms, 'ant', 0.7);
    add(details.family, 'family', 0.5);
    const colls = Array.isArray(details.coll) && details.coll.length ? details.coll : (details.collocations || []).map((en) => ({ en }));
    for (const c of colls.slice(0, 8)) {
      if (!c?.en) continue;
      out.push({ to: c.id || `colloc:${c.en}`, type: 'colloc', w: 0.4, phrase: c.en, ru: c.ru });
    }
  }
  // the same neighbour through the same kind once; keep the strongest
  const seen = new Map();
  for (const e of out) {
    const key = `${e.to}|${e.type}`;
    const prev = seen.get(key);
    if (!prev || prev.w < e.w) seen.set(key, e);
  }
  return [...seen.values()];
}

/**
 * Ego graph of `center`.
 *   getEdges(id) → [{ to, type, w, phrase? }]
 *   opts: depth 1|2, maxFirst, maxSecond, perKind (cap of one kind in the first ring), kinds (Set of kinds | null = all)
 * → { center, nodes: [{ id, ring: 0|1|2, kind?: 'colloc' phrase flag }], edges: [{ a, b, type, kind, from, w }] }
 * `from` is the id the arrow starts at, or null for undirected relations.
 */
export function buildEgo(center, getEdges, { depth = 1, maxFirst = 24, maxSecond = 24, perKind = 7, kinds = null } = {}) {
  const allowed = (e) => !kinds || kinds.has(kindOfType(e.type));
  const byWeight = (a, b) => b.w - a.w || String(a.to).localeCompare(String(b.to));
  const first = new Map(); // id → best edge
  const direct = getEdges(center).filter(allowed).sort(byWeight);
  for (const e of direct) if (!first.has(e.to) && e.to !== center) first.set(e.to, e);
  // balanced pick: at most perKind per kind, then fill up with the rest by weight
  const picked = [];
  const perCount = {};
  for (const e of first.values()) {
    const k = kindOfType(e.type);
    if ((perCount[k] || 0) >= perKind || picked.length >= maxFirst) continue;
    perCount[k] = (perCount[k] || 0) + 1;
    picked.push(e);
  }
  for (const e of first.values()) {
    if (picked.length >= maxFirst) break;
    if (!picked.includes(e)) picked.push(e);
  }
  const nodes = new Map([[center, { id: center, ring: 0 }]]);
  const meta = (e) => ({ phrase: e.phrase, ru: e.ru });
  for (const e of picked) nodes.set(e.to, { id: e.to, ring: 1, ...meta(e) });

  const edgeList = [];
  const seenEdge = new Set();
  const pushEdge = (a, b, e) => {
    if (a === b) return;
    const info = TYPE_INFO[e.type] ?? { kind: 'assoc', dir: 0 };
    const from = info.dir === 1 ? a : info.dir === -1 ? b : null;
    const key = [a < b ? a : b, a < b ? b : a, info.kind, from].join('\u0001');
    if (seenEdge.has(key)) return;
    seenEdge.add(key);
    edgeList.push({ a, b, type: e.type, kind: info.kind, from, w: e.w });
  };
  // A pair can have several meanings (e.g. synonym and association). Cap
  // nodes, not the number of named relations shown for a retained pair.
  for (const e of direct) if (e.to !== center && nodes.has(e.to)) pushEdge(center, e.to, e);

  if (depth >= 2) {
    const cand = new Map(); // id → { score, edge, via }
    for (const e1 of picked) {
      if (String(e1.to).startsWith('colloc:') || String(e1.to).startsWith('c:')) continue;
      for (const e2 of getEdges(e1.to).filter(allowed)) {
        if (e2.to === center || nodes.has(e2.to)) {
          // edges between nodes that are already on the map
          if (nodes.has(e2.to) && e2.to !== center) pushEdge(e1.to, e2.to, e2);
          continue;
        }
        const prev = cand.get(e2.to);
        const score = (prev?.score || 0) + e2.w + 0.2;
        if (!prev || e2.w > prev.edge.w) cand.set(e2.to, { score, edge: e2, via: e1.to });
        else prev.score = score;
      }
    }
    const second = [...cand.entries()].sort((a, b) => b[1].score - a[1].score).slice(0, maxSecond);
    for (const [id, c] of second) {
      nodes.set(id, { id, ring: 2, via: c.via, ...meta(c.edge) });
      pushEdge(c.via, id, c.edge);
    }
    // links among the second ring and to the first ring
    for (const [id] of second) {
      for (const e of getEdges(id).filter(allowed)) if (nodes.has(e.to) && e.to !== center) pushEdge(id, e.to, e);
    }
  }
  return { center, nodes: [...nodes.values()], edges: edgeList };
}

/** Kinds present in an ego graph with their counts, in legend order. */
export function kindsIn(ego) {
  const counts = {};
  for (const e of ego.edges) counts[e.kind] = (counts[e.kind] || 0) + 1;
  return SEM_KINDS.filter((k) => counts[k.kind]).map((k) => ({ ...k, count: counts[k.kind] }));
}

/**
 * Short force layout for an ego graph (≤ ~100 nodes): starts from rings grouped by relation kind,
 * then relaxes springs + repulsion. Deterministic. Returns Map(id → { x, y }) in a box about
 * [-1.2, 1.2]² (ring 1 near radius 0.55, ring 2 near 1).
 */
export function layoutEgo(ego, { iterations = 160, ring1 = 0.55, ring2 = 1 } = {}) {
  const ids = ego.nodes.map((n) => n.id);
  const idx = new Map(ids.map((id, k) => [id, k]));
  const n = ids.length;
  const px = new Float64Array(n);
  const py = new Float64Array(n);
  const kindOrder = (id) => {
    const e = ego.edges.find((x) => x.a === ego.center && x.b === id) || ego.edges.find((x) => x.b === id || x.a === id);
    return e ? SEM_KIND_KEYS.indexOf(e.kind) : 99;
  };
  const first = ego.nodes.filter((x) => x.ring === 1).sort((a, b) => kindOrder(a.id) - kindOrder(b.id));
  const angleOf = new Map();
  first.forEach((nd, k) => angleOf.set(nd.id, (k / Math.max(1, first.length)) * Math.PI * 2 - Math.PI / 2));
  const second = ego.nodes.filter((x) => x.ring === 2);
  const slot = new Map();
  for (const nd of second) {
    const a = angleOf.get(nd.via) ?? 0;
    const c = slot.get(nd.via) || 0;
    slot.set(nd.via, c + 1);
    angleOf.set(nd.id, a + (c % 2 ? 1 : -1) * Math.ceil(c / 2) * 0.16);
  }
  ego.nodes.forEach((nd, k) => {
    if (nd.ring === 0) return;
    const a = angleOf.get(nd.id) ?? 0;
    const r = nd.ring === 1 ? ring1 : ring2;
    px[k] = Math.cos(a) * r;
    py[k] = Math.sin(a) * r;
  });
  const links = ego.edges.map((e) => [idx.get(e.a), idx.get(e.b), e.a === ego.center || e.b === ego.center ? ring1 : 0.4]);
  const c0 = idx.get(ego.center);
  const dx = new Float64Array(n);
  const dy = new Float64Array(n);
  for (let it = 0; it < iterations; it++) {
    const cool = 1 - it / iterations;
    dx.fill(0); dy.fill(0);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let ex = px[i] - px[j];
        let ey = py[i] - py[j];
        let d2 = ex * ex + ey * ey;
        if (d2 < 1e-6) { ex = 0.001 * (i - j); ey = 0.001; d2 = ex * ex + ey * ey; }
        if (d2 > 0.9) continue;
        const f = 0.0065 / d2;
        const inv = 1 / Math.sqrt(d2);
        dx[i] += ex * inv * f; dy[i] += ey * inv * f;
        dx[j] -= ex * inv * f; dy[j] -= ey * inv * f;
      }
    }
    for (const [a, b, rest] of links) {
      const ex = px[b] - px[a];
      const ey = py[b] - py[a];
      const d = Math.hypot(ex, ey) || 1e-6;
      const f = (d - rest) * 0.04;
      dx[a] += (ex / d) * f; dy[a] += (ey / d) * f;
      dx[b] -= (ex / d) * f; dy[b] -= (ey / d) * f;
    }
    for (let i = 0; i < n; i++) {
      if (i === c0) continue;
      const step = 0.6 * cool + 0.1;
      px[i] += Math.max(-0.08, Math.min(0.08, dx[i])) * step * 4;
      py[i] += Math.max(-0.08, Math.min(0.08, dy[i])) * step * 4;
    }
  }
  const out = new Map();
  ids.forEach((id, k) => out.set(id, { x: k === c0 ? 0 : px[k], y: k === c0 ? 0 : py[k] }));
  return out;
}
