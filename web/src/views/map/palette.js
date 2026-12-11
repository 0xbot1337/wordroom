// Colours for the WebGL map. Canvas/WebGL cannot read CSS variables, so the palette is read
// from the design tokens on the map stage element (which is scoped with data-theme="dark",
// so the night canvas gets the dark-theme hues in both app themes).
// Cluster colours (38 WordNet topics) cannot come from a fixed token list: they are spread
// evenly around the hue circle at a lightness that reads on --night.

export const LEVEL_TOKENS = ['--level-a1', '--level-a2', '--level-b1', '--level-b2', '--level-c1', '--level-c2', '--level-x'];

export const STATUS_TOKENS = {
  known: '--good',
  review: '--accent',
  learning: '--warn-fill',
  new: '--level-a1',
  none: '--line-strong',
};

export const EDGE_TOKENS = {
  synonym: '--good',
  antonym: '--bad',
  family: '--accent',
  hypernym: '--warn-fill',
  related: '--line-strong',
};

// Fallbacks = the dark-theme token values (used when getComputedStyle returns nothing, e.g. tests).
const FALLBACK = {
  '--night': '#070d1b',
  '--night-ink': '#e8edf6',
  '--surface': '#131c2e',
  '--surface-2': '#1b2740',
  '--line': '#26334d',
  '--line-strong': '#5b6b88',
  '--ink': '#e8edf6',
  '--ink-2': '#a9b5cb',
  '--accent': '#7ea0ff',
  '--good': '#4cc38a',
  '--warn-fill': '#f0b941',
  '--bad': '#ff7a70',
  '--level-a1': '#4cc0b2',
  '--level-a2': '#5ca7dc',
  '--level-b1': '#6f93ff',
  '--level-b2': '#8aa2e8',
  '--level-c1': '#e08a62',
  '--level-c2': '#c98563',
  '--level-x': '#97a1b3',
};

/** Parses '#rgb', '#rrggbb', 'rgb(a)(…)' → [r, g, b] (0–255) or null. */
export function parseColor(value) {
  const s = String(value || '').trim().toLowerCase();
  let m = s.match(/^#([0-9a-f]{3})$/);
  if (m) return m[1].split('').map((c) => parseInt(c + c, 16));
  m = s.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/);
  if (m) return [0, 2, 4].map((o) => parseInt(m[1].slice(o, o + 2), 16));
  m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/);
  if (m) return [m[1], m[2], m[3]].map((v) => Math.max(0, Math.min(255, Math.round(Number(v)))));
  return null;
}

const hex2 = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
export const toHex = ([r, g, b]) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;

/** Linear mix of two colours: t = 0 → a, t = 1 → b. Returns '#rrggbb'. */
export function mix(a, b, t) {
  const ca = parseColor(a) || [128, 128, 128];
  const cb = parseColor(b) || [128, 128, 128];
  return toHex(ca.map((v, i) => v + (cb[i] - v) * t));
}

/** HSL (h 0–360, s/l 0–1) → '#rrggbb'. */
export function hsl(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return toHex([f(0) * 255, f(8) * 255, f(4) * 255]);
}

/** n distinct cluster colours (golden-angle hues, alternating lightness), stable per index. */
export function clusterColors(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const h = (i * 137.508 + 200) % 360;
    out.push(hsl(h, 0.62, i % 2 ? 0.6 : 0.7));
  }
  return out;
}

/** Reads every token the map needs from an element (or fallbacks). */
export function readPalette(el, clusterCount = 0) {
  const cs = el && typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
  const tok = (name) => {
    const v = cs?.getPropertyValue(name)?.trim();
    return parseColor(v) ? toHex(parseColor(v)) : FALLBACK[name];
  };
  const night = tok('--night');
  const palette = {
    night,
    ink: tok('--night-ink'),
    ink2: tok('--ink-2'),
    surface: tok('--surface'),
    line: tok('--line'),
    accent: tok('--accent'),
    levels: LEVEL_TOKENS.map(tok),
    status: Object.fromEntries(Object.entries(STATUS_TOKENS).map(([k, t]) => [k, tok(t)])),
    edges: Object.fromEntries(Object.entries(EDGE_TOKENS).map(([k, t]) => [k, tok(t)])),
    clusters: clusterColors(clusterCount),
  };
  // Words not started yet stay faint, so the learner's own words stand out like stars.
  palette.status.none = mix(palette.status.none, night, 0.4);
  // Dimmed variants (hover/selection focus): blend toward the night background.
  palette.dimNode = (c) => mix(c, night, 0.82);
  palette.edgeBase = (c) => mix(c, night, 0.86);
  // Soft halo around the focused word.
  palette.glow = mix(palette.accent, night, 0.6);
  return palette;
}
