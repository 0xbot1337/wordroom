// WebGL word map: graphology graph (built once per parsed graph, in idle-time chunks) + a sigma v4 renderer.
// Everything that changes after the first paint (colour mode, filters, hover, selection,
// learner statuses, label mode) goes through node/edge reducers and sigma.refresh() — the graph
// itself is never rebuilt, and Preact never re-renders on camera frames: the topic labels are a
// DOM overlay that this class moves directly.
// Imported dynamically by Map.jsx after webglAvailable() (sigma needs WebGL 2 at module load).
import Graph from 'graphology';
import Sigma from 'sigma';
import { coreNodes, runChunked, makeVisibility, defaultFilters, neighbours, headwordOf, levelCode, labelOf } from './graph-data.js';

// ---------------------------------------------------------------- graphology (cached)
let built = new WeakMap(); // parsed graph → graphology graph
/** Next macrotask: the build is ~100 ms of plain work, so it runs in a few big slices instead of idle callbacks (those add seconds of waiting). */
const soon = (fn) => setTimeout(() => fn(null), 0);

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
 * onProgress(fraction 0..1). Cached for the parsed graph instance (module level), so coming back
 * to the map or switching modes never rebuilds it.
 */
export async function buildGraphology(g, { onProgress, signal, schedule, edges = true } = {}) {
  const hit = built.get(g);
  if (hit) { onProgress?.(1); return hit; }
  // edges: false → nodes only (not cached): the first paint does not wait for the 50 000 edges,
  // MapRenderer.upgradeGraph() swaps the full graph in once the map is on screen.
  const graph = new Graph({ type: 'undirected', multi: false, allowSelfLoops: false });
  const total = g.n + (edges ? g.m : 0);
  await runChunked(g.n, (a, b) => {
    for (let i = a; i < b; i++) {
      graph.addNode(g.ids[i], { i, x: g.x[i], y: -g.y[i], size: nodeRadius(g.size[i]), label: g.labels?.[i] ?? headwordOf(g.ids[i]) });
    }
  }, { chunk: 21000, signal, schedule: schedule ?? soon, onProgress: (done) => onProgress?.(done / total) });
  if (!edges) return graph;
  await runChunked(g.m, (a, b) => {
    for (let k = a; k < b; k++) {
      const s = g.ids[g.edgeSrc[k]];
      const t = g.ids[g.edgeTgt[k]];
      try { graph.addUndirectedEdgeWithKey(k, s, t, { k, size: 0.6 }); } catch { /* duplicate pair */ }
    }
  }, { chunk: 27000, signal, schedule: schedule ?? soon, onProgress: (done) => onProgress?.((g.n + done) / total) });
  built.set(g, graph);
  return graph;
}

export function __resetBuilt() { built = new WeakMap(); }

export { webglAvailable } from './webgl.js';

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const duration = (ms) => (reducedMotion() ? 0 : ms);

const HOVER_IN_MS = 40; // hover intent: ignore a cursor that only passes over a node
const HOVER_OUT_MS = 90; // …and do not flicker when it moves between neighbours
const EDGES_BELOW_RATIO = 0.2; // base edges are drawn only when zoomed in (or around the focused word)

// ---------------------------------------------------------------- renderer
export class MapRenderer {
  /**
   * @param container element (sized by CSS)
   * @param graph graphology graph from buildGraphology
   * @param g parsed graph
   * @param palette readPalette() result
   * @param opts { font, levels, labels (overlay element), labelThreshold, onClickNode(i), onClickStage(), onHover(i, {x, y}|null),
   *               onContextLost(), onContextRestored() }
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
    this.labelRu = false;
    this.edgesOn = true;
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
        stagePadding: opts.anchorsAlways ? 54 : 28,
        // Labels: few, big and only while the camera rests (hideLabelsOnMove), so panning stays at 60 fps.
        labelDensity: 1,
        labelGridCellSize: 120,
        labelRenderedSizeThreshold: opts.labelThreshold ?? 6.5,
        minCameraRatio: 0.03,
        maxCameraRatio: 2.5,
        zoomDuration: duration(220),
        inertiaDuration: reducedMotion() ? 0 : 350,
        enableEdgeEvents: false,
        enableNodeDrag: false,
        hideEdgesOnMove: true,
        hideLabelsOnMove: true,
        minEdgeThickness: 0.6,
        antialiasEdges: false,
        allowInvalidContainer: true,
      },
      nodeReducer: (key, data, attrs) => this.reduceNode(attrs.i, data, font),
      edgeReducer: (key, data, attrs) => this.reduceEdge(attrs.k),
    });
    const s = this.sigma;
    s.on('enterNode', ({ node }) => this.hover(this.graph.getNodeAttribute(node, 'i')));
    s.on('leaveNode', () => this.hover(-1));
    s.on('clickNode', ({ node }) => { this.hover(-1, true); opts.onClickNode?.(this.graph.getNodeAttribute(node, 'i')); });
    s.on('clickStage', () => opts.onClickStage?.());
    s.on('webglContextLost', () => opts.onContextLost?.());
    s.on('webglContextRestored', () => opts.onContextRestored?.());
    // Camera frames only touch the overlay (direct DOM) and flip the «edges» flag at a zoom threshold.
    this.home = { x: 0.5, y: 0.5, ratio: opts.anchorsAlways ? 1.32 : 1 };
    if (!opts.anchorsAlways) Object.assign(this.home, this.boxOf(coreNodes(g), { pad: 1.12 }));
    s.getCamera().setState?.(this.home);
    this.edgesOn = s.getCamera().ratio < EDGES_BELOW_RATIO;
    this.cameraHandler = () => this.onCamera();
    s.getCamera().on('updated', this.cameraHandler);
    if (typeof ResizeObserver === 'function') {
      this.ro = new ResizeObserver(() => {
        try {
          const next = sizeScaleFor(container);
          if (next !== this.sizeScale) { this.sizeScale = next; s.refresh(); }
          s.resize();
          s.scheduleRender?.();
          this.scheduleOverlay();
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
    if (this.labelRu) res.label = labelOf(this.g, i, true);
    const focus = this.hovered >= 0 ? this.hovered : this.selected;
    // Keep only particle names in the overview. Base verbs are crowded at
    // the centre and become useful when zooming or focusing a connection.
    if (this.opts.anchorsAlways && focus < 0 && this.g.kind?.[i] === 1 && !this.edgesOn) res.labelVisibility = 'hidden';
    if (focus >= 0) {
      if (i === focus || i === this.selected) {
        Object.assign(res, {
          size: (data.size ?? 1) * 1.35 * Math.max(this.sizeScale, 0.8),
          labelVisibility: 'visible',
          labelSize: 15,
          depth: 'topNodes',
          zIndex: 2,
          color: i === this.selected ? palette.accent : this.colors[i],
          backdropVisibility: 'visible',
          backdropArea: 'node',
          backdropColor: palette.glow,
          backdropPadding: 4,
        });
      } else if (this.focusSet.has(i)) {
        Object.assign(res, { ...(this.focusSet.size <= 14 ? { labelVisibility: 'visible' } : {}), depth: 'topNodes', zIndex: 1 });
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
    if (!this.opts.anchorsAlways && this.edgesOn === false) return { visibility: 'hidden' };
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
  /** Swaps in the graph with edges (same nodes) after a nodes-only first paint; the camera stays. */
  upgradeGraph(full) {
    if (!this.sigma || full === this.graph) return;
    this.graph = full;
    try { this.sigma.setGraph(full); } catch { /* killed meanwhile */ }
  }

  setColorMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.recolor();
    this.refresh();
    this.scheduleOverlay();
  }

  /** statusOf(i) → status group key. Recolours when the mode is «status». */
  setStatusResolver(fn) {
    this.statusOf = fn;
    if (this.mode === 'status') { this.recolor(); this.refresh(); }
  }

  /** Labels with the Russian translation («English + русский»). */
  setLabelMode(ru) {
    if (Boolean(ru) === this.labelRu) return;
    this.labelRu = Boolean(ru);
    this.refresh();
  }

  setVisibility(vis, edgeTypesAllowed = null) {
    this.vis = vis;
    this.edgeTypesAllowed = edgeTypesAllowed && edgeTypesAllowed.size ? edgeTypesAllowed : null;
    this.updateFocusSet();
    this.refresh(true);
    this.scheduleOverlay(true);
  }

  /** Hover with intent delay; `now` applies at once (click). The card gets the node's viewport position. */
  hover(i, now = false) {
    clearTimeout(this.hoverTimer);
    const apply = () => {
      if (i === this.hovered || !this.sigma) return;
      this.hovered = i;
      this.updateFocusSet();
      this.refresh();
      this.opts.onHover?.(i, i >= 0 ? this.viewportOf(i) : null);
    };
    if (now) apply();
    else this.hoverTimer = setTimeout(apply, i >= 0 ? HOVER_IN_MS : HOVER_OUT_MS);
  }

  select(i) {
    this.selected = i ?? -1;
    this.updateFocusSet();
    this.refresh();
  }

  /** Viewport (container) position of node i in CSS px, or null. */
  viewportOf(i) {
    try {
      const a = this.graph.getNodeAttributes(this.g.ids[i]);
      const p = this.sigma.graphToViewport({ x: a.x, y: a.y });
      return { x: p.x, y: p.y, r: (a.size ?? 2) * this.sizeScale };
    } catch { return null; }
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
    return cam.animate({ x, y, ratio: r }, { duration: duration(550), easing: 'cubicInOut' });
  }

  /** Flies to the box around the given node indices (the visible nodes of a cluster / filter). */
  fitNodes(indices, { pad = 1.25, maxRatio = 1, offsetX = 0 } = {}) {
    if (!this.sigma || !indices.length) return Promise.resolve();
    return this.sigma.getCamera().animate(this.boxOf(indices, { pad, maxRatio }), { duration: duration(600), easing: 'cubicInOut' });
  }

  /** Camera state { x, y, ratio } that shows the given nodes. */
  boxOf(indices, { pad = 1.25, maxRatio = 1 } = {}) {
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    for (const i of indices) {
      const a = this.graph.getNodeAttributes(this.g.ids[i]);
      if (a.x < x0) x0 = a.x;
      if (a.x > x1) x1 = a.x;
      if (a.y < y0) y0 = a.y;
      if (a.y > y1) y1 = a.y;
    }
    const p0 = this.sigma.graphToFramedGraph({ x: x0, y: y0 });
    const p1 = this.sigma.graphToFramedGraph({ x: x1, y: y1 });
    const span = Math.max(Math.abs(p1.x - p0.x), Math.abs(p1.y - p0.y), 0.02);
    const ratio = Math.min(maxRatio, Math.max(0.03, span * pad));
    return { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2, ratio };
  }

  zoomIn() { return this.sigma?.getCamera().zoomIn({ duration: duration(200) }); }

  zoomOut() { return this.sigma?.getCamera().zoomOut({ duration: duration(200) }); }

  reset() { return this.sigma?.getCamera().animate({ ...this.home, angle: 0 }, { duration: duration(350), easing: 'cubicInOut' }); }

  /** Pans by a fraction of the viewport (keyboard arrows). */
  pan(dx, dy) {
    if (!this.sigma) return;
    const cam = this.sigma.getCamera();
    cam.animate({ x: cam.x + dx * 0.15 * cam.ratio, y: cam.y + dy * 0.15 * cam.ratio }, { duration: duration(150) });
  }

  // ---- camera + topic labels (DOM overlay, moved without Preact)
  onCamera() {
    const on = this.sigma.getCamera().ratio < EDGES_BELOW_RATIO;
    if (on !== this.edgesOn) {
      this.edgesOn = on;
      // only matters while nothing is focused (focus draws its own edges)
      if (this.hovered < 0 && this.selected < 0) this.refresh();
    }
    this.scheduleOverlay();
  }

  /**
   * Topic labels: anchors [{ k, label, n, x, y }] (graph.json coordinates) drawn as text over the
   * map while the camera is zoomed out; `color(k)` gives the text colour. Empty list removes them.
   */
  setAnchors(anchors, color = () => this.palette.ink2) {
    this.anchors = anchors || [];
    this.anchorColor = color;
    const host = this.opts.labels;
    if (!host) return;
    host.textContent = '';
    this.anchorEls = this.anchors.map((a) => {
      const el = document.createElement('span');
      el.className = 'map-topic';
      el.textContent = a.label;
      host.appendChild(el);
      return el;
    });
    this.scheduleOverlay(true);
  }

  scheduleOverlay(recount = false) {
    if (recount) this.anchorCounts = null;
    if (this.overlayRaf || !this.anchors?.length) return;
    this.overlayRaf = requestAnimationFrame(() => { this.overlayRaf = 0; this.updateOverlay(); });
  }

  updateOverlay() {
    if (!this.sigma || !this.anchors?.length) return;
    const { g } = this;
    if (!this.anchorCounts) {
      // visible nodes per cluster (filters): a topic with nothing visible loses its label
      this.anchorCounts = new Int32Array(g.clusters.length);
      for (let i = 0; i < g.n; i++) if (this.vis.nodeVisible(i) && g.cluster[i] >= 0) this.anchorCounts[g.cluster[i]]++;
    }
    const ratio = this.sigma.getCamera().ratio;
    const alpha = this.opts.anchorsAlways || ratio > 0.5 ? 1 : Math.max(0, (ratio - 0.32) / 0.18);
    const { width, height } = this.sigma.getDimensions();
    const taken = [];
    const order = this.anchors.map((a, k) => k).sort((p, q) => this.anchors[q].n - this.anchors[p].n);
    for (const k of order) {
      const a = this.anchors[k];
      const el = this.anchorEls[k];
      if (!el) continue;
      let show = alpha > 0.02 && this.anchorCounts[a.k] > 0;
      let p = null;
      if (show) {
        p = this.sigma.graphToViewport({ x: a.x, y: -a.y });
        const w = a.label.length * 7.2 + 14;
        const box = [p.x - w / 2, p.y - 11, p.x + w / 2, p.y + 11];
        if (box[2] < 0 || box[0] > width || box[3] < 0 || box[1] > height) show = false;
        else if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) show = false;
        else taken.push(box);
      }
      if (show) {
        el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%)`;
        el.style.opacity = String(alpha);
        el.style.color = this.anchorColor(a.k);
        el.hidden = false;
      } else if (!el.hidden) {
        el.hidden = true;
      }
    }
  }

  kill() {
    clearTimeout(this.hoverTimer);
    if (this.overlayRaf) cancelAnimationFrame(this.overlayRaf);
    this.ro?.disconnect();
    this.ro = null;
    try { this.sigma?.getCamera().off?.('updated', this.cameraHandler); } catch { /* gone */ }
    try { this.sigma?.kill(); } catch { /* already gone */ }
    this.sigma = null;
    if (this.opts.labels) this.opts.labels.textContent = '';
  }
}
