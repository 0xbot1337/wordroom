// Word map: nodes = entries, edges = relations between entries, precomputed ForceAtlas2 layout.
import Graph from 'graphology';
import forceAtlas2 from 'graphology-layout-forceatlas2';
import louvain from 'graphology-communities-louvain';
import { LEVELS, rng, round1 } from './util.js';

export const EDGE_TYPES = ['synonym', 'antonym', 'family', 'hypernym', 'related'];
const PRIORITY = { antonym: 0, synonym: 1, family: 2, hypernym: 3, related: 4 };

/**
 * Spreads points over a disc evenly, in place. The force layout leaves an uneven hole in the middle and a far thin
 * ring, and on the map both look like a broken picture when one zooms in. Every point keeps its place in the order of
 * directions, and the order of distances among the points of about the same direction, so neighbours stay together.
 */
export function fillDisc(points, window = 300) {
  const n = points.length;
  if (n < 3) return points;
  const order = points.map((p) => ({ p, r: Math.hypot(p.x, p.y), a: Math.atan2(p.y, p.x) })).sort((a, b) => a.a - b.a);
  const R = order.reduce((m, o) => Math.max(m, o.r), 1);
  const w = Math.min(window, Math.floor((n - 1) / 2));
  const r = order.map((o, k) => {
    let closer = 0;
    for (let d = -w; d <= w; d++) if (order[(k + d + n) % n].r < o.r) closer++;
    return R * Math.sqrt((closer + 0.5) / (2 * w + 1));
  });
  order.forEach(({ p }, k) => {
    const a = -Math.PI + (2 * Math.PI * (k + 0.5)) / n;
    p.x = Math.cos(a) * r[k];
    p.y = Math.sin(a) * r[k];
  });
  return points;
}

export function buildGraph(nodesIn, edgesIn, { seed = 7, iterations, maxEdges = Infinity, log = console.log } = {}) {
  const index = new Map(nodesIn.map((e, i) => [e.id, i]));
  const clusters = [];
  const clusterIx = new Map();
  const cix = (label) => {
    if (!clusterIx.has(label)) { clusterIx.set(label, clusters.length); clusters.push(label); }
    return clusterIx.get(label);
  };

  // dedupe undirected pairs, keep the strongest type
  const pairs = new Map();
  for (const [a, b, type] of edgesIn) {
    const ia = index.get(a), ib = index.get(b);
    if (ia == null || ib == null || ia === ib) continue;
    const key = ia < ib ? `${ia}|${ib}` : `${ib}|${ia}`;
    const prev = pairs.get(key);
    if (!prev || PRIORITY[type] < PRIORITY[prev[2]]) pairs.set(key, [Math.min(ia, ib), Math.max(ia, ib), type]);
  }
  let edges = [...pairs.values()];
  if (edges.length > maxEdges) {
    // keep stronger edge types and edges between frequent words first
    const z = (i) => nodesIn[i].zipf || 0;
    edges.sort((x, y) => PRIORITY[x[2]] - PRIORITY[y[2]] || (z(y[0]) + z(y[1])) - (z(x[0]) + z(x[1])));
    edges = edges.slice(0, maxEdges);
  }
  edges.sort((x, y) => x[0] - y[0] || x[1] - y[1]);

  const g = new Graph({ type: 'undirected', multi: false });
  const rand = rng(seed);
  const n = nodesIn.length;
  const R = Math.sqrt(n) * 10;
  nodesIn.forEach((e, i) => {
    // seed clusters in separate sectors so the layout converges into readable regions
    const c = cix(e.cluster || 'Разное');
    const ang = (c * 2.399963) % (2 * Math.PI) + (rand() - 0.5) * 0.9;
    const rad = R * (0.25 + 0.75 * Math.sqrt(rand()));
    g.addNode(i, { x: Math.cos(ang) * rad, y: Math.sin(ang) * rad, size: 1 });
  });
  for (const [a, b, t] of edges) g.addEdge(a, b, { weight: t === 'family' ? 1.5 : t === 'antonym' ? 0.6 : 1 });

  // Obsidian-like layout: isolated words float on an outer ring; connected words are split into
  // communities (Louvain), each community is laid out as its own island, and the islands are
  // placed by a ForceAtlas2 run on the community graph. One big FA2 run on ~20k nodes only yields
  // an even disc, so this two-level layout is what makes the clusters visible.
  const orphans = [];
  g.forEachNode((node) => { if (g.degree(node) === 0) orphans.push(node); });
  const core = g.copy();
  for (const node of orphans) core.dropNode(node);
  const t = Date.now();
  const comm = louvain(core, { resolution: 1.4, getEdgeWeight: 'weight', rng: rand });
  const members = new Map();
  core.forEachNode((node) => { const c = comm[node]; if (!members.has(c)) members.set(c, []); members.get(c).push(node); });
  // community graph
  const cg = new Graph({ type: 'undirected' });
  for (const [c, list] of members) cg.addNode(c, { x: (rand() - 0.5) * 100, y: (rand() - 0.5) * 100, size: Math.sqrt(list.length) * 6 * 1.45 });
  core.forEachEdge((e, attr, s1, s2) => {
    const a1 = comm[s1], a2 = comm[s2];
    if (a1 === a2) return;
    if (cg.hasEdge(a1, a2)) cg.updateEdgeAttribute(a1, a2, 'weight', (w) => w + 1);
    else cg.addEdge(a1, a2, { weight: 1 });
  });
  const cs = forceAtlas2.inferSettings(cg);
  Object.assign(cs, { gravity: 0.6, scalingRatio: 120, adjustSizes: true, linLogMode: true, barnesHutOptimize: false, slowDown: 5 });
  forceAtlas2.assign(cg, { iterations: 1500, settings: cs, getEdgeWeight: 'weight' });
  // lay out each island locally, then place it at its community position
  for (const [c, list] of members) {
    const centre = cg.getNodeAttributes(c);
    const radius = Math.sqrt(list.length) * 6;
    if (list.length === 1) { g.mergeNodeAttributes(list[0], { x: centre.x, y: centre.y }); continue; }
    const sub = new Graph({ type: 'undirected' });
    for (const node of list) sub.addNode(node, { x: (rand() - 0.5) * 10, y: (rand() - 0.5) * 10 });
    for (const node of list) core.forEachNeighbor(node, (nb) => {
      if (comm[nb] === c && node < nb && !sub.hasEdge(node, nb)) sub.addEdge(node, nb, { weight: core.getEdgeAttribute(node, nb, 'weight') });
    });
    const ss = forceAtlas2.inferSettings(sub);
    Object.assign(ss, { gravity: 1, scalingRatio: 2, barnesHutOptimize: list.length > 800, strongGravityMode: true, slowDown: 2 });
    forceAtlas2.assign(sub, { iterations: list.length > 2000 ? 300 : 500, settings: ss, getEdgeWeight: 'weight' });
    let mx = 0, my = 0;
    sub.forEachNode((_, p) => { mx += p.x; my += p.y; });
    mx /= list.length; my /= list.length;
    let far = 1e-9;
    sub.forEachNode((_, p) => { far = Math.max(far, Math.hypot(p.x - mx, p.y - my)); });
    sub.forEachNode((node, p) => {
      g.mergeNodeAttributes(node, { x: centre.x + ((p.x - mx) / far) * radius, y: centre.y + ((p.y - my) / far) * radius });
    });
  }
  log(`  layout: ${core.order} connected nodes in ${members.size} communities, ${edges.length} edges, ${orphans.length} isolated, ${((Date.now() - t) / 1000).toFixed(1)} s`);

  // centre the body and find its radius
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  core.forEachNode((node) => { const p = g.getNodeAttributes(node); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); });
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  let body = 1;
  core.forEachNode((node) => { const p = g.getNodeAttributes(node); body = Math.max(body, Math.hypot(p.x - mx, p.y - my)); });
  core.forEachNode((node) => { const p = g.getNodeAttributes(node); g.mergeNodeAttributes(node, { x: p.x - mx, y: p.y - my }); });
  // orphans: a ring band outside the body, each topic in its own sector
  const byCluster = new Map();
  for (const node of orphans) {
    const c = cix(nodesIn[node].cluster || 'Разное');
    if (!byCluster.has(c)) byCluster.set(c, []);
    byCluster.get(c).push(node);
  }
  const total = orphans.length || 1;
  let start = 0;
  for (const [, list] of [...byCluster.entries()].sort((p, q) => p[0] - q[0])) {
    const span = (list.length / total) * 2 * Math.PI;
    list.forEach((node) => {
      const ang = start + rand() * span;
      const rad = body * (1.04 + 0.14 * Math.sqrt(rand()));
      g.mergeNodeAttributes(node, { x: Math.cos(ang) * rad, y: Math.sin(ang) * rad });
    });
    start += span;
  }

  fillDisc(nodesIn.map((_, i) => g.getNodeAttributes(i)));
  let maxAbs = 1;
  g.forEachNode((_, a) => { maxAbs = Math.max(maxAbs, Math.abs(a.x), Math.abs(a.y)); });
  const k = 1000 / maxAbs;
  const nodes = nodesIn.map((e, i) => {
    const a = g.getNodeAttributes(i);
    const size = round1(1 + Math.max(0, (e.zipf || 0) - 2) * 0.8);
    return [e.id, round1(a.x * k), round1(a.y * k), size, LEVELS.indexOf(e.level), cix(e.cluster || 'Разное')];
  });
  return {
    nodes,
    edges: edges.map(([a, b, t]) => [a, b, EDGE_TYPES.indexOf(t)]),
    edgeTypes: EDGE_TYPES,
    clusters,
  };
}
