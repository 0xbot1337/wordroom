// «Фразовые глаголы» map — pure logic: turns phrasal.json into a graph in the same shape as
// parseGraph() (so the same renderer, filters and panel machinery work), with precomputed positions:
// particles (UP, OUT, OFF …) sit on an inner ring, base verbs (GET, TAKE …) on an outer ring ordered by
// the direction of their particles, and every phrasal verb sits between its verb and its particle.
import { parseGraph } from './graph-data.js';
import { LEVELS } from '../../lib/labels.js';

export const PHRASAL_EDGE_TYPES = ['family', 'hypernym']; // colours reused from the word map palette: particle link, verb link
export const PHRASAL_KINDS = { particle: 0, verb: 1, entry: 2 };

const PARTICLE_R = 140;
const TAU = Math.PI * 2;
const GOLDEN = 2.399963;

const circMean = (angles) => {
  let sx = 0;
  let sy = 0;
  for (const a of angles) { sx += Math.cos(a); sy += Math.sin(a); }
  return Math.atan2(sy, sx);
};

/**
 * Builds the phrasal graph. Returns null when the data has no entries.
 * → { g (parseGraph result + kind[], labels[], entryOf: Map(index → entry), particleOf, groups), clusters }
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

  // verbs that have entries, with the particles of those entries
  const verbParticles = new Map();
  for (const e of entries) {
    const v = gv(e);
    if (!v) continue;
    if (!verbParticles.has(v)) verbParticles.set(v, []);
    const p = gp(e);
    if (p) verbParticles.get(v).push(pIndex.get(p) / Math.max(1, particleIds.length) * TAU);
  }
  const verbIds = [...verbParticles.keys()];
  const verbAngle = new Map(verbIds.map((v) => [v, verbParticles.get(v).length ? circMean(verbParticles.get(v)) : 0]));
  verbIds.sort((a, b) => ((verbAngle.get(a) + TAU) % TAU) - ((verbAngle.get(b) + TAU) % TAU) || a.localeCompare(b));
  const verbR = Math.max(300, (verbIds.length * 26) / TAU);

  const nodes = [];
  const kind = [];
  const labels = [];
  const entryOf = new Map();
  const pos = new Map(); // id → [x, y]
  const clusterOfParticle = (id) => pIndex.get(id) ?? particleIds.length;
  const clusters = particleIds.map((id) => particleDefs[id][0]);
  clusters.push('Без частицы');
  const add = (id, x, y, size, level, cluster, k, label) => {
    nodes.push([id, x, y, size, level, cluster]);
    kind.push(k);
    labels.push(label);
    pos.set(id, [x, y]);
    return nodes.length - 1;
  };
  particleIds.forEach((id, k) => {
    const a = (k / particleIds.length) * TAU - Math.PI / 2;
    add(id, Math.cos(a) * PARTICLE_R, Math.sin(a) * PARTICLE_R, 9, 255, k, PHRASAL_KINDS.particle, particleDefs[id][0]);
  });
  verbIds.forEach((id, k) => {
    const a = (k / verbIds.length) * TAU - Math.PI / 2;
    const dom = (verbParticles.get(id) || [])[0];
    const cl = dom != null ? Math.round((dom / TAU) * particleIds.length) % particleIds.length : particleIds.length;
    add(id, Math.cos(a) * verbR, Math.sin(a) * verbR, 5.5, 255, cl, PHRASAL_KINDS.verb, verbDefs[id]?.[0] ?? id.replace(/^v:/, ''));
  });

  const perVerb = new Map();
  const orphans = new Map();
  const edges = [];
  const edgeTypes = PHRASAL_EDGE_TYPES;
  const entryIdx = [];
  for (const e of entries) {
    const p = gp(e);
    const v = gv(e);
    const li = LEVELS.indexOf(e.level);
    const cluster = p ? clusterOfParticle(p) : particleIds.length;
    let x;
    let y;
    if (p && v && pos.has(v)) {
      const [vx, vy] = pos.get(v);
      const [px, py] = pos.get(p);
      const m = perVerb.get(v + p) ?? 0;
      perVerb.set(v + p, m + 1);
      // between the two, nudged sideways by how many neighbours share the pair
      const t = 0.5 + (m % 3) * 0.06;
      x = vx + (px - vx) * t;
      y = vy + (py - vy) * t;
      const len = Math.hypot(px - vx, py - vy) || 1;
      const side = ((hashCode(e.id) % 21) - 10) * 2.2;
      x += (-(py - vy) / len) * side;
      y += ((px - vx) / len) * side;
    } else {
      const [px, py] = p ? pos.get(p) : [0, 0];
      const k = (orphans.get(p || '') ?? 0) + 1;
      orphans.set(p || '', k);
      const r = 20 + 9 * Math.sqrt(k);
      const base = p ? Math.atan2(py, px) : 0;
      x = px + Math.cos(k * GOLDEN + base) * r;
      y = py + Math.sin(k * GOLDEN + base) * r;
    }
    const idx = add(e.id, x, y, 2.4, li >= 0 ? li : 255, cluster, PHRASAL_KINDS.entry, e.en);
    entryOf.set(idx, e);
    entryIdx.push([idx, p, v]);
  }
  const indexOfId = new Map(nodes.map((nd, k) => [nd[0], k]));
  for (const [idx, p, v] of entryIdx) {
    if (p) edges.push([idx, indexOfId.get(p), 0]);
    if (v && indexOfId.has(v)) edges.push([idx, indexOfId.get(v), 1]);
  }
  const g = parseGraph({ nodes, edges, edgeTypes, clusters });
  g.kind = kind;
  g.labels = labels;
  g.entryOf = entryOf;
  g.isPhrasal = true;
  return g;
}

/** Stable small hash of a string (layout jitter). */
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
