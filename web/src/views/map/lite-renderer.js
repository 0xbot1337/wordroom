// A single low-resolution backing store and no animation loop. Read the packed
// graph directly: the full Graphology graph and WebGL buffers are never needed.
import { coreNodes, headwordOf } from './graph-data.js';

const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const MAX_DOTS = 6500;
const LABEL_TILE = { w: 150, h: 64 }; // one word label per tile at most, so labels cover the whole canvas
/** How many labels fit a canvas: about one per tile, between 24 and 140. */
export const labelBudget = (w, h) => clamp(Math.round((w * h) / (LABEL_TILE.w * LABEL_TILE.h)), 24, 140);

/**
 * Order in which words get their labels: the most important word of every screen tile first, then the
 * second of every tile and so on. The grid is stored row by row, so labelling it in that order used to
 * spend all labels on the top rows. `cells`: [{ i, x, y, size }].
 */
export function labelOrder(cells) {
  const tiles = new Map();
  for (const c of cells) {
    const key = `${Math.floor(c.x / LABEL_TILE.w)}:${Math.floor(c.y / LABEL_TILE.h)}`;
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key).push(c);
  }
  const lists = [...tiles.values()];
  for (const l of lists) l.sort((a, b) => b.size - a.size);
  const out = [];
  for (let k = 0; k < 3; k++) for (const l of lists) if (l[k]) out.push({ ...l[k], round: k });
  return out.sort((a, b) => a.round - b.round || b.size - a.size);
}

function bounds(g, indices) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (let k = 0; k < (indices?.length ?? g.n); k++) {
    const i = indices ? indices[k] : k;
    left = Math.min(left, g.x[i]);
    right = Math.max(right, g.x[i]);
    top = Math.min(top, g.y[i]);
    bottom = Math.max(bottom, g.y[i]);
  }
  return { x: (left + right) / 2, y: (top + bottom) / 2, w: right - left, h: bottom - top };
}

export class MapRenderer {
  constructor(container, unused, g, palette, opts) {
    this.g = g;
    this.opts = opts;
    this.palette = palette;
    this.selected = -1;
    this.statusOf = () => 'none';
    this.mode = 'status';
    this.pointers = new Map();
    this.abort = new AbortController();
    this.area = bounds(g, coreNodes(g));
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'width:100%;height:100%;display:block';
    this.ctx = this.canvas.getContext('2d', {alpha:false});
    if (!this.ctx) throw new Error('В браузере недоступна графика Canvas.');
    container.appendChild(this.canvas);
    this.resize = () => {
      this.w = container.clientWidth || 1;
      this.h = container.clientHeight || 1;
      // Cap the bitmap even on large high-DPI screens.
      const res = Math.min(1, Math.sqrt(1600000 / (this.w * this.h)));
      this.canvas.width = Math.ceil(this.w * res);
      this.canvas.height = Math.ceil(this.h * res);
      this.ctx.setTransform(res, 0, 0, res, 0, 0);
      this.cell = Math.max(3, Math.ceil(Math.sqrt(this.w * this.h / MAX_DOTS)));
      this.cols = Math.ceil(this.w / this.cell);
      this.grid = new Int32Array(this.cols * Math.ceil(this.h / this.cell));
      this.unit = this.fit(this.area);
      this.schedule();
    };
    this.resize();
    this.reset();
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(this.resize);
      this.observer.observe(container);
    } else window.addEventListener('resize', this.resize, {signal:this.abort.signal});
    this.bindInput();
  }

  fit(box) { return 0.88 * Math.min(this.w / (box.w || 1), this.h / (box.h || 1)); }
  get scale() { return this.unit * this.zoom; }
  px(x) { return (x - this.cx) * this.scale + this.w / 2; }
  py(y) { return (y - this.cy) * this.scale + this.h / 2; }
  setColorMode(mode) { this.mode = mode; this.schedule(); }
  setLabelMode(ru) { this.ru = ru; this.schedule(); }
  setVisibility(vis) { this.vis = vis; this.schedule(); }
  setStatusResolver(fn) { this.statusOf = fn; this.schedule(); }
  select(i) { this.selected = i; this.schedule(); }
  reset() {
    this.cx = this.area.x;
    this.cy = this.area.y;
    this.zoom = 1;
    this.schedule();
  }
  fitNodes(indices, {offsetX = 0} = {}) {
    if (!indices.length) return;
    if (indices.length === 1) return this.focusNode(indices[0], {offsetX});
    const box = bounds(this.g, indices);
    this.zoom = clamp(this.fit(box) / this.unit, 1, 100);
    this.cx = box.x + offsetX / this.scale;
    this.cy = box.y;
    this.schedule();
  }
  focusNode(i, {ratio = 0.12, offsetX = 0} = {}) {
    this.zoom = clamp(1 / ratio, 1, 100);
    this.cx = this.g.x[i] + offsetX / this.scale;
    this.cy = this.g.y[i];
    this.schedule();
  }
  zoomAt(factor, x = this.w / 2, y = this.h / 2) {
    const before = this.scale;
    this.zoom = clamp(this.zoom * factor, 0.6, 100);
    this.cx += (x - this.w / 2) * (1 / before - 1 / this.scale);
    this.cy += (y - this.h / 2) * (1 / before - 1 / this.scale);
    this.schedule();
  }
  zoomIn() { this.zoomAt(1.6); }
  zoomOut() { this.zoomAt(1 / 1.6); }
  pan(dx, dy) {
    this.cx += this.w * dx / (6 * this.scale);
    this.cy += this.h * dy / (6 * this.scale);
    this.schedule();
  }
  schedule() {
    if (this.frame || this.abort.signal.aborted) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.opts.onHover(-1);
      this.draw();
    });
  }

  color(i) {
    const p = this.palette;
    if (this.mode === 'level') return p.levels[this.g.level[i]] ?? p.levels[6];
    if (this.mode === 'cluster') return p.clusters[this.g.cluster[i]] ?? p.ink;
    return p.status[this.statusOf(i)] ?? p.status.none;
  }
  label(i) {
    const en = this.g.labels?.[i] ?? headwordOf(this.g.ids[i]);
    const ru = this.ru && (this.g.meta?.ru?.[i] || this.g.entryOf?.get(i)?.ru);
    return ru ? en + ' · ' + ru.split(';')[0] : en;
  }
  draw() {
    const {ctx, g, grid, w, h, palette, selected, vis} = this;
    ctx.fillStyle = palette.night;
    ctx.fillRect(0, 0, w, h);
    grid.fill(-1);
    // One representative per screen cell. Zooming reveals the remaining nodes.
    const z = this.scale, lx = w / 2 - this.cx * z, ly = h / 2 - this.cy * z;
    for (let i = 0; i < g.n; i++) {
      if (vis && !vis.nodeMask[i]) continue;
      const x = g.x[i] * z + lx, y = g.y[i] * z + ly;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const k = Math.floor(y / this.cell) * this.cols + Math.floor(x / this.cell);
      const old = grid[k];
      if (old < 0 || i === selected || (old !== selected && g.size[i] > g.size[old])) grid[k] = i;
    }
    const labels = [];
    const maxLabels = labelBudget(w, h);
    const wanted = [];
    const named = new Set();
    ctx.font = '600 13px ' + this.opts.font;
    ctx.textBaseline = 'middle';
    const label = (text, x, y, color) => {
      if (labels.length >= maxLabels || x < 0 || y < 10 || x >= w || y > h - 10) return;
      const width = Math.min(w - 12, ctx.measureText(text).width + 12);
      x = clamp(x - width / 2, 4, w - width - 4);
      if (labels.some(l => Math.abs(l.y - y) < 23 && x < l.x + l.width && l.x < x + width)) return;
      labels.push({text, x, y, width, color});
    };
    const focus = selected >= 0 && (!vis || vis.nodeMask[selected]);
    const neighbours = [];
    if (focus) {
      const x = this.px(g.x[selected]), y = this.py(g.y[selected]);
      label(this.label(selected), x, y + 18, palette.ink);
      for (let j = g.adjStart[selected]; j < g.adjStart[selected + 1]; j++) {
        const k = g.adjEdge[j], i = g.adjNode[j];
        if (vis && !vis.edgeMask[k]) continue;
        const u = this.px(g.x[i]), v = this.py(g.y[i]);
        ctx.strokeStyle = palette.edges[g.edgeTypes[g.edgeType[k]]] || palette.ink2;
        ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(u,v); ctx.stroke();
        neighbours.push(i);
        label(this.label(i), u, v + 15, palette.ink);
      }
    }
    const dot = (i, radius, color) => {
      const x = this.px(g.x[i]), y = this.py(g.y[i]);
      ctx.fillStyle = color;
      if (radius <= 1.5) ctx.fillRect(Math.round(x)-1, Math.round(y)-1, 2, 2);
      else {
        ctx.beginPath();
        ctx.arc(x,y,radius,0,Math.PI*2);
        ctx.fill();
      }
    };
    ctx.globalAlpha = focus ? 0.26 : 1;
    for (let k = 0; k < grid.length; k++) {
      const i = grid[k];
      if (i < 0) continue;
      const hub = g.kind?.[i] === 0;
      const radius = hub ? 6 : Math.min(4, Math.sqrt(this.zoom) * (g.kind ? 1.7 : 1));
      dot(i, radius, this.color(i));
      if (!focus && !g.kind && this.zoom < 2 && this.mode === 'cluster' && !named.has(g.cluster[i])) {
        const name = g.clusters[g.cluster[i]];
        if (name) label(name, this.px(g.x[i]), this.py(g.y[i]), this.color(i));
        named.add(g.cluster[i]);
      }
      if (!focus && (hub || this.zoom >= 2)) wanted.push({ i, x: this.px(g.x[i]), y: this.py(g.y[i]), size: hub ? 1e6 : g.size[i] });
    }
    for (const c of labelOrder(wanted)) {
      if (labels.length >= maxLabels) break;
      label(this.label(c.i), c.x, c.y + 15, palette.ink);
    }
    ctx.globalAlpha = 1;
    if (focus) {
      for (const i of neighbours) {
        const x = this.px(g.x[i]), y = this.py(g.y[i]);
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const k = Math.floor(y / this.cell) * this.cols + Math.floor(x / this.cell);
        if (grid[k] !== selected) grid[k] = i;
        dot(i, 3.5, this.color(i));
      }
      dot(selected, 6, palette.accent);
    }
    for (const l of labels) {
      ctx.fillStyle = palette.night;
      ctx.fillRect(l.x, l.y-9, l.width, 18);
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, l.x+6, l.y, Math.max(1, l.width-12));
    }
  }
  // Hit-test only the neighbourhood of the pointer, never the entire dictionary.
  nearest({x,y}, radius) {
    let found = -1, best = radius * radius;
    const minX = Math.max(0, Math.floor((x-radius)/this.cell));
    const maxX = Math.min(this.cols-1, Math.floor((x+radius)/this.cell));
    const minY = Math.max(0, Math.floor((y-radius)/this.cell));
    const maxY = Math.min(this.grid.length/this.cols-1, Math.floor((y+radius)/this.cell));
    for (let r = minY; r <= maxY; r++) for (let c = minX; c <= maxX; c++) {
      const i = this.grid[r*this.cols+c];
      if (i < 0) continue;
      const d = (this.px(this.g.x[i])-x)**2 + (this.py(this.g.y[i])-y)**2;
      if (d < best) { found = i; best = d; }
    }
    return found;
  }
  bindInput() {
    const {canvas, pointers, opts} = this;
    const on = (name, fn) => canvas.addEventListener(name, fn, {signal:this.abort.signal});
    const point = e => ({x:e.offsetX, y:e.offsetY});
    const span = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);
    on('wheel', e => {
      e.preventDefault();
      this.zoomAt(Math.exp(clamp(-e.deltaY * (e.deltaMode ? 0.1 : 0.002), -0.5, 0.5)), e.offsetX, e.offsetY);
    });
    on('pointerdown', e => {
      if (e.button !== 0 || pointers.size >= 2) return;
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, point(e));
      this.tap = pointers.size === 1 ? point(e) : null;
      opts.onHover(-1);
    });
    on('pointermove', e => {
      const prev = pointers.get(e.pointerId);
      const pos = point(e);
      if (!prev) {
        if (pointers.size || e.pointerType === 'touch') return;
        const i = this.nearest(pos, 7);
        canvas.style.cursor = i < 0 ? 'grab' : 'pointer';
        opts.onHover(i, i < 0 ? null : {x:this.px(this.g.x[i]), y:this.py(this.g.y[i])});
        return;
      }
      if (this.tap && span(this.tap,pos) < 5) return;
      this.tap = null;
      if (pointers.size === 2) {
        const other = [...pointers.values()].find(p => p !== prev);
        const before = span(prev,other);
        if (before > 5) this.zoomAt(span(pos,other)/before, other.x, other.y);
      } else {
        this.cx -= (pos.x-prev.x)/this.scale;
        this.cy -= (pos.y-prev.y)/this.scale;
        this.schedule();
      }
      pointers.set(e.pointerId,pos);
    });
    on('pointerup', e => {
      if (!pointers.delete(e.pointerId) || !this.tap) return;
      this.tap = null;
      const i = this.nearest(point(e), e.pointerType === 'touch' ? 16 : 8);
      if (i < 0) opts.onClickStage();
      else opts.onClickNode(i);
    });
    on('lostpointercapture', e => { if (pointers.delete(e.pointerId)) this.tap = null; });
    on('pointercancel', e => { pointers.delete(e.pointerId); this.tap = null; });
    on('pointerleave', () => opts.onHover(-1));
  }
  kill() {
    this.abort.abort();
    this.observer?.disconnect();
    cancelAnimationFrame(this.frame);
    this.canvas.remove();
  }
}
