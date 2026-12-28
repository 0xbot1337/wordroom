// Pure radial layout for the local (neighbourhood) graph on the word page: the word in the
// centre, its direct connections on an inner ellipse, second-step words on an outer ellipse
// next to the neighbour that leads to them. No DOM.
import { headwordOf, neighbourhood, neighbours } from './graph-data.js';

export const VIEW = { w: 640, h: 400 };

const TAU = Math.PI * 2;

/** Text anchor for a label placed outward from the centre at `angle`. */
export function anchorFor(angle) {
  const c = Math.cos(angle);
  if (c > 0.3) return 'start';
  if (c < -0.3) return 'end';
  return 'middle';
}

const LETTER = 8; // about the width of a letter of a label

/**
 * Lays out the neighbourhood of node i in a w × h box (CSS pixels of the SVG, so labels keep their size).
 * Returns { nodes: [{ i, id, en, ring, x, y, r, angle, anchor, lx, ly }], edges: [{ a, b, type, x1, y1, x2, y2 }],
 *           center, ring1Total, ring2Total } — positions in VIEW coordinates.
 */
export function layoutLocal(g, i, { depth = 1, w = VIEW.w, h = VIEW.h, maxFirst, maxSecond } = {}) {
  const narrow = w < 520;
  const hood = neighbourhood(g, i, { depth, maxFirst: maxFirst ?? (narrow ? 10 : 14), maxSecond: maxSecond ?? (narrow ? 10 : 18) });
  if (hood.center < 0) return { nodes: [], edges: [], center: -1, ring1Total: 0, ring2Total: 0, w, h };
  const cx = w / 2;
  const cy = h / 2;
  const two = depth >= 2 && hood.ring2.length > 0;
  // Horizontal room is kept for labels that run outward from the dots.
  const outer = { x: Math.max(60, w / 2 - (narrow ? 78 : 104)), y: Math.max(50, h / 2 - 34) };
  const r1 = two ? { x: outer.x * 0.52, y: outer.y * 0.55 } : { x: Math.min(outer.x, w * 0.33), y: outer.y * 0.85 };
  const r2 = outer;
  const pos = new Map();
  const nodes = [];
  const place = (j, ring, angle, rx, ry, radius) => {
    const x = cx + Math.cos(angle) * rx;
    const y = cy + Math.sin(angle) * ry;
    let anchor = ring === 0 ? 'middle' : anchorFor(angle);
    const off = radius + 5;
    const en = headwordOf(g.ids[j]);
    let lx = ring === 0 ? x : x + (anchor === 'start' ? off : anchor === 'end' ? -off : 0);
    let ly = ring === 0 ? y + radius + 18 : y + (anchor === 'middle' ? (Math.sin(angle) > 0 ? off + 10 : -off) : 4);
    // A long phrase that would run out of the picture goes under its dot.
    const width = en.length * LETTER;
    if ((anchor === 'start' && lx + width > w - 4) || (anchor === 'end' && lx - width < 4)) {
      anchor = 'middle';
      lx = Math.min(Math.max(x, width / 2 + 4), w - width / 2 - 4);
      ly = y + off + 12;
    }
    const node = { i: j, id: g.ids[j], en, ring, x, y, r: radius, angle, anchor, lx, ly };
    pos.set(j, node);
    nodes.push(node);
  };
  place(i, 0, 0, 0, 0, 11);
  // Start at the top so a single neighbour does not sit on the centre's label line.
  const n1 = hood.ring1.length;
  hood.ring1.forEach((j, k) => place(j, 1, -Math.PI / 2 + (k / Math.max(1, n1)) * TAU + (n1 === 2 ? Math.PI / 2 : 0), r1.x, r1.y, 6));
  if (two) {
    // Angle of each second-step word = mean angle of the neighbours leading to it, then spread
    // evenly in that order so labels do not pile up.
    const want = hood.ring2.map((k) => {
      let sx = 0;
      let sy = 0;
      for (const j of hood.ring1) {
        const p = pos.get(j);
        if (!p) continue;
        for (let q = g.adjStart[j]; q < g.adjStart[j + 1]; q++) {
          if (g.adjNode[q] === k) { sx += Math.cos(p.angle); sy += Math.sin(p.angle); break; }
        }
      }
      const a = Math.atan2(sy, sx);
      return { k, a: (a + TAU + Math.PI / 2) % TAU };
    }).sort((p, q) => p.a - q.a);
    const n2 = want.length;
    const shift = n2 ? want[0].a : 0;
    want.forEach(({ k }, m) => place(k, 2, -Math.PI / 2 + shift + (m / n2) * TAU + Math.PI / n2 / 2, r2.x, r2.y, 4));
  }
  const edges = hood.edges
    .filter((e) => pos.has(e.a) && pos.has(e.b))
    .map((e) => ({ ...e, x1: pos.get(e.a).x, y1: pos.get(e.a).y, x2: pos.get(e.b).x, y2: pos.get(e.b).y }));
  return {
    nodes,
    edges,
    center: i,
    ring1Total: neighbours(g, i).size,
    ring2Total: hood.ring2.length,
    w,
    h,
  };
}
