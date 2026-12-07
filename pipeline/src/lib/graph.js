// Word map: nodes = entries, edges = relations between entries, precomputed ForceAtlas2 layout.
import Graph from 'graphology';
import forceAtlas2 from 'graphology-layout-forceatlas2';
import { LEVELS, rng, round1 } from './util.js';

export const EDGE_TYPES = ['synonym', 'antonym', 'family', 'hypernym', 'related'];
const PRIORITY = { antonym: 0, synonym: 1, family: 2, hypernym: 3, related: 4 };

// nodesIn: entries ordered as they should appear (each with id, level, zipf, cluster label)
// edgesIn: [idA, idB, type]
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

  const settings = forceAtlas2.inferSettings(g);
  Object.assign(settings, {
    barnesHutOptimize: n > 1500, barnesHutTheta: 0.8, gravity: 1.2, scalingRatio: n > 5000 ? 12 : 6,
    strongGravityMode: true, linLogMode: false, slowDown: 2, edgeWeightInfluence: 1,
  });
  const iters = iterations ?? (n > 15000 ? 350 : n > 5000 ? 500 : 800);
  const t = Date.now();
  forceAtlas2.assign(g, { iterations: iters, settings, getEdgeWeight: 'weight' });
  log(`  ForceAtlas2: ${n} nodes, ${edges.length} edges, ${iters} iterations in ${((Date.now() - t) / 1000).toFixed(1)} s`);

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
