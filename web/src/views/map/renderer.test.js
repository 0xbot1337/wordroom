// Map renderer without WebGL: the graphology build (chunked) and the node/edge reducers that
// implement colour modes, filters and hover/selection highlighting. sigma itself is not started.
import { describe, it, expect, vi } from 'vitest';

vi.hoisted(() => {
  // sigma reads WebGL2RenderingContext constants when its module is evaluated.
  if (typeof globalThis.WebGL2RenderingContext === 'undefined') globalThis.WebGL2RenderingContext = class {};
});

const { parseGraph, makeVisibility, defaultFilters } = await import('./graph-data.js');
const { readPalette } = await import('./palette.js');
const { buildGraphology, MapRenderer, nodeRadius, __resetBuilt } = await import('./map-renderer.js');

const RAW = {
  nodes: [['A1:happy', 10, 20, 5, 0, 0], ['A1:glad', 12, 18, 3, 0, 1], ['B1:sad', -10, 5, 4, 2, 1], ['C1:cat', -50, -50, 4, 4, 0]],
  edges: [[0, 1, 0], [0, 2, 1], [0, 1, 2]],
  edgeTypes: ['synonym', 'antonym', 'family', 'hypernym', 'related'],
  clusters: ['Чувства', 'Состояния'],
};
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/** A MapRenderer with everything but sigma. */
function bare(g) {
  const r = Object.create(MapRenderer.prototype);
  const palette = readPalette(null, g.clusters.length);
  Object.assign(r, {
    g, palette, levels: LEVELS, mode: 'status', statusOf: () => 'none', vis: makeVisibility(g, defaultFilters()),
    edgeTypesAllowed: null, hovered: -1, selected: -1, focusSet: new Set(), colors: new Array(g.n), dimColors: new Array(g.n),
    edgeColors: { ...palette.edges }, edgeBase: Object.fromEntries(Object.entries(palette.edges).map(([k, c]) => [k, palette.edgeBase(c)])),
    sigma: null, opts: {}, sizeScale: 1,
  });
  r.recolor();
  return r;
}

describe('buildGraphology', () => {
  it('adds every node with its coordinates and merges parallel edges', async () => {
    __resetBuilt();
    const g = parseGraph(RAW);
    const progress = [];
    const graph = await buildGraphology(g, { schedule: (fn) => fn(null), onProgress: (p) => progress.push(p) });
    expect(graph.order).toBe(4);
    expect(graph.size).toBe(2);
    expect(graph.getNodeAttributes('A1:happy')).toMatchObject({ i: 0, x: 10, y: -20, label: 'happy' });
    expect(graph.getNodeAttribute('A1:happy', 'size')).toBe(nodeRadius(5));
    expect(progress.at(-1)).toBe(1);
    // cached for the same parsed graph
    expect(await buildGraphology(g)).toBe(graph);
  });
});

describe('reducers', () => {
  const g = parseGraph(RAW);
  it('colours by status, level and cluster', () => {
    const r = bare(g);
    r.statusOf = (i) => (i === 0 ? 'known' : 'none');
    r.recolor();
    expect(r.reduceNode(0, { size: 5 }).color).toBe(r.palette.status.known);
    expect(r.reduceNode(1, { size: 5 }).color).toBe(r.palette.status.none);
    r.mode = 'level';
    r.recolor();
    expect(r.reduceNode(2, { size: 5 }).color).toBe(r.palette.levels[2]);
    r.mode = 'cluster';
    r.recolor();
    expect(r.reduceNode(1, { size: 5 }).color).toBe(r.palette.clusters[1]);
  });

  it('hides filtered nodes and edges', () => {
    const r = bare(g);
    r.vis = makeVisibility(g, { ...defaultFilters(), levels: new Set(['A1']) });
    expect(r.reduceNode(2, { size: 4 }).visibility).toBe('hidden');
    expect(r.reduceNode(0, { size: 4 }).visibility).toBeUndefined();
    expect(r.reduceEdge(1).visibility).toBe('hidden'); // happy–sad: sad is B1
    expect(r.reduceEdge(0).visibility).toBeUndefined();
  });

  it('hover highlights the word and its neighbours and dims the rest', () => {
    const r = bare(g);
    r.hovered = 1;
    r.updateFocusSet();
    const hov = r.reduceNode(1, { size: 3 });
    expect(hov.labelVisibility).toBe('visible');
    expect(hov.size).toBeGreaterThan(3);
    expect(r.reduceNode(0, { size: 5 }).labelVisibility).toBe('visible');
    const far = r.reduceNode(3, { size: 4 });
    expect(far.color).toBe(r.dimColors[3]);
    expect(far.labelVisibility).toBe('hidden');
    expect(r.reduceEdge(0).color).toBe(r.palette.edges.synonym);
    expect(r.reduceEdge(1).visibility).toBe('hidden');
  });

  it('selection shows the label in the accent colour', () => {
    const r = bare(g);
    r.selected = 0;
    r.updateFocusSet();
    const sel = r.reduceNode(0, { size: 5 });
    expect(sel.labelVisibility).toBe('visible');
    expect(sel.color).toBe(r.palette.accent);
    expect(r.focusSet.has(1) && r.focusSet.has(2)).toBe(true);
  });
});
