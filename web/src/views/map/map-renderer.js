// WebGL word map: graphology graph (built once, in idle-time chunks) + a sigma v4 renderer.
// Everything that changes after the first paint (colour mode, filters, hover, selection,
// learner statuses) goes through node/edge reducers and sigma.refresh() — the graph itself is
// never rebuilt.
// Imported dynamically by Map.jsx after webglAvailable() (sigma needs WebGL 2 at module load).
import Graph from 'graphology';
import Sigma from 'sigma';
import { runChunked, makeVisibility, defaultFilters, neighbours, headwordOf, levelCode } from './graph-data.js';

// ---------------------------------------------------------------- graphology (cached)
let built = null; // { g, graph }

/** Node size factor for the map's size: 20k points must not merge into one disc on a phone. */
export function sizeScaleFor(el) {
  const w = el?.clientWidth || 0;
  const h = el?.clientHeight || 0;
  const side = Math.min(w, h);
  if (!side) return 1;
  return Math.round(Math.min(1, Math.max(0.45, side / 900)) * 20) / 20;
}

/** Pixel radius of a node from the graph.json size (1 … ~6, frequency based). */
export const nodeRadius = (size) => 0.7 + size * 0.55;

/**
 * Builds the graphology graph from the parsed graph in idle-time chunks.
 * onProgress(fraction 0..1). Cached for the parsed graph instance.
 */
export async function buildGraphology(g, { onProgress, signal, schedule } = {}) {
  if (built && built.g === g) { onProgress?.(1); return built.graph; }
  const graph = new Graph({ type: 'undirected', multi: false, allowSelfLoops: false });
  const total = g.n + g.m;
  await runChunked(g.n, (a, b) => {
    for (let i = a; i < b; i++) {
      graph.addNode(g.ids[i], { i, x: g.x[i], y: -g.y[i], size: nodeRadius(g.size[i]), label: headwordOf(g.ids[i]) });
    }
  }, { chunk: 2500, signal, schedule, onProgress: (done) => onProgress?.(done / total) });
  await runChunked(g.m, (a, b) => {
    for (let k = a; k < b; k++) {
      const s = g.ids[g.edgeSrc[k]];
      const t = g.ids[g.edgeTgt[k]];
      if (!graph.hasEdge(s, t)) graph.addEdge(s, t, { k, size: 0.6 });
    }
  }, { chunk: 5000, signal, schedule, onProgress: (done) => onProgress?.((g.n + done) / total) });
  built = { g, graph };
  return graph;
}

export function __resetBuilt() { built = null; }

export { webglAvailable } from './webgl.js';

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const duration = (ms) => (reducedMotion() ? 0 : ms);

// ---------------------------------------------------------------- renderer
export class MapRenderer {
  /**
   * @param container element (sized by CSS)
   * @param graph graphology graph from buildGraphology
   * @param g parsed graph
   * @param palette readPalette() result
   * @param opts { font, levels, onClickNode(i), onClickStage(), onHover(i|-1), onContextLost(), onContextRestored() }
   */
  constructor(container, graph, g, palette, opts = {}) {
    this.g = g;
    this.graph = graph;
    this.palette = palette;
    this.opts = opts;
    this.levels = opts.levels;
    this.mode = 'status';
    this.statusOf = () => 'none';
    this.vis = makeVisibility(g, defaultFilters());
    this.edgeTypesAllowed = null;
    this.hovered = -1;
    this.selected = -1;
    this.focusSet = new Set();
    this.sizeScale = sizeScaleFor(container);
    this.colors = new Array(g.n);
    this.dimColors = new Array(g.n);
    this.edgeColors = {};
    this.edgeBase = {};
    for (const [t, c] of Object.entries(palette.edges)) {
      this.edgeColors[t] = c;
      this.edgeBase[t] = palette.edgeBase(c);
    }
    this.recolor();

    const font = opts.font || 'sans-serif';
    this.sigma = new Sigma(graph, container, {
      settings: {
        itemSizesReference: 'screen',
        autoRescale: 'once',
        stagePadding: 24,
        labelDensity: 0.6,
        labelGridCellSize: 80,
        labelRenderedSizeThreshold: 6.5,
        minCameraRatio: 0.03,
        maxCameraRatio: 2.5,
        zoomDuration: duration(200),
        inertiaDuration: reducedMotion() ? 0 : 300,
        enableEdgeEvents: false,
        enableNodeDrag: false,
        hideEdgesOnMove: false,
        hideLabelsOnMove: false,
        minEdgeThickness: 0.6,
        allowInvalidContainer: true,
      },
      nodeReducer: (key, data, attrs) => this.reduceNode(attrs.i, data, font),
      edgeReducer: (key, data, attrs) => this.reduceEdge(attrs.k),
    });
    const s = this.sigma;
    s.on('enterNode', ({ node }) => this.hover(graph.getNodeAttribute(node, 'i')));
    s.on('leaveNode', () => this.hover(-1));
    s.on('clickNode', ({ node }) => opts.onClickNode?.(graph.getNodeAttribute(node, 'i')));
    s.on('clickStage', () => opts.onClickStage?.());
    s.on('webglContextLost', () => opts.onContextLost?.());
    s.on('webglContextRestored', () => opts.onContextRestored?.());
    if (typeof ResizeObserver === 'function') {
      this.ro = new ResizeObserver(() => {
        try {
          const next = sizeScaleFor(container);
          if (next !== this.sizeScale) { this.sizeScale = next; s.refresh(); }
          s.resize();
          s.scheduleRender?.();
        } catch { /* killed */ }
      });
      this.ro.observe(container);
    }
  }

  // ---- colours
  recolor() {
    const { g, palette } = this;
    for (let i = 0; i < g.n; i++) {
      let c;
      if (this.mode === 'level') {
        const code = levelCode(g.level[i], this.levels);
        const li = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].indexOf(code);
        c = palette.levels[li >= 0 ? li : 6];
      } else if (this.mode === 'cluster') {
        c = palette.clusters[g.cluster[i]] ?? palette.levels[6];
      } else {
        c = palette.status[this.statusOf(i)] ?? palette.status.none;
      }
      this.colors[i] = c;
      this.dimColors[i] = palette.dimNode(c);
    }
  }

  reduceNode(i, data, font) {
    if (!this.vis.nodeVisible(i)) return { visibility: 'hidden', labelVisibility: 'hidden' };
    const { palette } = this;
    const res = { color: this.colors[i], size: (data.size ?? 1) * this.sizeScale, labelColor: palette.ink, labelFont: font, labelSize: 13 };
    const focus = this.hovered >= 0 ? this.hovered : this.selected;
    if (focus >= 0) {
      if (i === focus || i === this.selected) {
        Object.assign(res, {
          size: (data.size ?? 1) * 1.35 * Math.max(this.sizeScale, 0.8),
          labelVisibility: 'visible',
          labelSize: 15,
          depth: 'topNodes',
          zIndex: 2,
          // No label backdrop: sigma 4 draws it above the label text, which hid the word.
          color: i === this.selected ? palette.accent : this.colors[i],
        });
      } else if (this.focusSet.has(i)) {
        Object.assign(res, { labelVisibility: 'visible', depth: 'topNodes', zIndex: 1 });
      } else {
        res.color = this.dimColors[i];
        res.labelVisibility = 'hidden';
      }
    }
    return res;
  }

  reduceEdge(k) {
    const { g } = this;
    if (!this.vis.edgeVisible(k)) return { visibility: 'hidden' };
    const type = g.edgeTypes[g.edgeType[k]] ?? 'related';
    const focus = this.hovered >= 0 ? this.hovered : this.selected;
    if (focus >= 0) {
      const a = g.edgeSrc[k];
      const b = g.edgeTgt[k];
      if (a === focus || b === focus) return { color: this.edgeColors[type] ?? this.palette.line, size: 1.6, depth: 'topEdges', zIndex: 1 };
      return { visibility: 'hidden' };
    }
    return { color: this.edgeBase[type] ?? this.palette.line, size: 0.6 };
  }

  updateFocusSet() {
    const focus = this.hovered >= 0 ? this.hovered : this.selected;
    this.focusSet = focus >= 0 ? neighbours(this.g, focus, this.edgeTypesAllowed) : new Set();
  }

  refresh(full = false) {
    if (!this.sigma) return;
    try { this.sigma.refresh(full ? undefined : { skipIndexation: true }); } catch { /* context lost or killed */ }
  }

  // ---- public API
  setColorMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.recolor();
    this.refresh();
  }

  /** statusOf(i) → status group key. Recolours when the mode is «status». */
  setStatusResolver(fn) {
    this.statusOf = fn;
    if (this.mode === 'status') { this.recolor(); this.refresh(); }
  }

  setVisibility(vis, edgeTypesAllowed = null) {
    this.vis = vis;
    this.edgeTypesAllowed = edgeTypesAllowed && edgeTypesAllowed.size ? edgeTypesAllowed : null;
    this.updateFocusSet();
    this.refresh(true);
  }

  hover(i) {
    if (i === this.hovered) return;
    this.hovered = i;
    this.updateFocusSet();
    this.refresh();
    this.opts.onHover?.(i);
  }

  select(i) {
    this.selected = i ?? -1;
    this.updateFocusSet();
    this.refresh();
  }

  /** Moves the camera to a node (framed coordinates) and zooms in. */
  focusNode(i, { ratio = 0.12, offsetX = 0 } = {}) {
    if (!this.sigma || i < 0) return Promise.resolve();
    const id = this.g.ids[i];
    let pos = this.sigma.getNodeDisplayData(id);
    if (!pos) {
      const a = this.graph.getNodeAttributes(id);
      pos = this.sigma.graphToFramedGraph({ x: a.x, y: a.y });
    }
    const cam = this.sigma.getCamera();
    const r = Math.min(cam.ratio, ratio);
    let { x, y } = pos;
    if (offsetX) {
      // Keep the word in the middle of the part of the map the side panel leaves visible.
      try {
        const dims = this.sigma.getDimensions();
        const state = { ...cam.getState(), x, y, ratio: r };
        const a = this.sigma.viewportToFramedGraph({ x: dims.width / 2, y: dims.height / 2 }, { cameraState: state });
        const b = this.sigma.viewportToFramedGraph({ x: dims.width / 2 + offsetX, y: dims.height / 2 }, { cameraState: state });
        x += b.x - a.x;
        y += b.y - a.y;
      } catch { /* keep the plain centre */ }
    }
    return cam.animate({ x, y, ratio: r }, { duration: duration(450) });
  }

  zoomIn() { return this.sigma?.getCamera().zoomIn({ duration: duration(200) }); }

  zoomOut() { return this.sigma?.getCamera().zoomOut({ duration: duration(200) }); }

  reset() { return this.sigma?.getCamera().animate({ x: 0.5, y: 0.5, ratio: 1, angle: 0 }, { duration: duration(300) }); }

  /** Pans by a fraction of the viewport (keyboard arrows). */
  pan(dx, dy) {
    if (!this.sigma) return;
    const cam = this.sigma.getCamera();
    cam.animate({ x: cam.x + dx * 0.15 * cam.ratio, y: cam.y + dy * 0.15 * cam.ratio }, { duration: duration(150) });
  }

  kill() {
    this.ro?.disconnect();
    this.ro = null;
    try { this.sigma?.kill(); } catch { /* already gone */ }
    this.sigma = null;
  }
}
