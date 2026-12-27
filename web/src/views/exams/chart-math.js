// Numbers behind ExamChart.jsx: axis ticks, labels, arcs. No DOM.

/** Round axis values from 0 to at least `top`: 4–6 steps of 1, 2, 2.5 or 5 × 10ⁿ. `max` fixes the end of the axis. */
export function niceTicks(top, max = null) {
  const goal = max ?? (top > 0 ? top : 1);
  const raw = goal / 5;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw * 0.999);
  const out = [];
  const last = max ?? Math.ceil(goal / step - 1e-9) * step;
  for (let i = 0; i * step <= last + step * 1e-6; i += 1) out.push(Number((i * step).toPrecision(12)));
  if (out.at(-1) < last) out.push(last);
  return out;
}

/** 0.5 · 40 · 1,200 · 25K · 3.4M */
export function formatTick(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  const short = (v, s) => `${Number(v.toFixed(1))}${s}`;
  if (Math.abs(n) >= 1e9) return short(n / 1e9, 'B');
  if (Math.abs(n) >= 1e6) return short(n / 1e6, 'M');
  if (Math.abs(n) >= 1e4) return short(n / 1e3, 'K');
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

/** Splits a label into rows of about `size` characters; words are never cut. */
export function wrapLabel(text, size) {
  const rows = [''];
  for (const w of String(text).split(' ')) {
    if (rows.at(-1) && `${rows.at(-1)} ${w}`.length > size) rows.push(w); else rows[rows.length - 1] = `${rows.at(-1)} ${w}`.trim();
  }
  return rows;
}

/** Heights of the names above the line ends, or null when two of them would touch (then the legend is enough). */
export function lastLabels(values, max, height) {
  const ys = values.map((v) => 12 + height * (1 - Number(v) / max) - 12);
  const sorted = ys.slice().sort((a, b) => a - b);
  return sorted.every((v, i) => !i || v - sorted[i - 1] >= 18) ? ys : null;
}

/** Sector from share `a` to share `b` (0…1), clockwise from the top. */
export function pieArc(x, y, r, a, b) {
  if (b - a >= 0.9999) return `M${x - r},${y}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0Z`;
  const p = (t) => { const f = t * 2 * Math.PI - Math.PI / 2; return `${(x + r * Math.cos(f)).toFixed(2)},${(y + r * Math.sin(f)).toFixed(2)}`; };
  return `M${x},${y}L${p(a)}A${r},${r} 0 ${b - a > 0.5 ? 1 : 0},1 ${p(b)}Z`;
}

const meet = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Where the names of a plan stand, in pixels: [{ x, y, text, key }] for each shape, null for a nameless one.
 * A label keeps off the shapes drawn over its own (a road across a river). A name with no room for it
 * becomes a number, `key` is its mark in the list under the plan. When the plan has numbered places of its own
 * (Listening: spots 1–8), the marks are letters.
 */
export function planLabels(shapes, k) {
  let keys = 0;
  const mark = shapes.some((s) => /^\d+$/.test(s.name ?? '')) ? (n) => 'abcdefghijklmnop'[n - 1] : String;
  const taken = [];
  return shapes.map((s, i) => {
    if (!s.name) return null;
    const box = { x: s.x * k, y: s.y * k, w: s.w * k, h: s.h * k };
    const over = shapes.slice(i + 1).map((o) => ({ x: o.x * k, y: o.y * k, w: o.w * k, h: o.h * k }));
    const place = (w, h) => {
      if (box.w < w || box.h < h) return null;
      // From the middle outwards, along the shape and across it.
      for (const fy of [0.5, 0.25, 0.75, 0.1, 0.9]) for (const fx of [0.5, 0.25, 0.75, 0.1, 0.9]) {
        const at = { x: box.x + (box.w - w) * fx, y: box.y + (box.h - h) * fy, w, h };
        if (![...over, ...taken].some((o) => meet(at, o))) return at;
      }
      return null;
    };
    const named = place(s.name.length * 6.6 + 8, 18);
    const at = named ?? place(18, 16) ?? { x: box.x + box.w / 2 - 9, y: box.y + box.h / 2 - 8, w: 18, h: 16 };
    taken.push(at);
    const key = named ? null : mark(++keys);
    return { x: at.x + at.w / 2, y: at.y + at.h / 2 + 4.5, text: named ? s.name : key, key };
  });
}

/** Where a shape lies on its plan, in words: «north-west», «centre». For those who cannot see the drawing. */
export function placeOf(s, plan) {
  const third = (from, size, all) => Math.min(2, Math.floor(((from + size / 2) / all) * 3));
  const ns = ['north', '', 'south'][third(s.y, s.h, plan.h)];
  const we = ['west', '', 'east'][third(s.x, s.w, plan.w)];
  return [ns, we].filter(Boolean).join('-') || 'centre';
}
