// Looks of the site: every style × colour × mode keeps its text readable (WCAG AA), broken settings fall back to the
// default look, and the choice is mirrored for theme-boot.js.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { COLORS, DEFAULT_LOOK, LAYOUTS, PRESETS, STYLES, isDefaultLook, lookName, lookOf, modeOf, ownMode, presetOn, withPreset } from '../src/lib/looks.js';
import { applyLook, resolvedTheme, setThemeAround } from '../src/lib/theme.js';
import { needsV2 } from '../src/say/state.js';

const file = (path) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', path), 'utf8');
const css = (name) => file(`src/styles/${name}`).replace(/\/\*[\s\S]*?\*\//g, '');

/** Rules that only set tokens on the element with the look: [{ attrs: { style, color, theme }, vars }]. */
const rules = [...`${css('tokens.css')}\n${css('looks.css')}`.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, selectors, body]) => {
  const vars = Object.fromEntries([...body.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map(([, k, v]) => [k, v.trim()]));
  return selectors.split(',').map((s) => s.trim()).filter((s) => /^(:root|\[data-(style|color|theme)[^\]]*\])+$/.test(s)).map((s) => ({
    attrs: Object.fromEntries([...s.matchAll(/\[data-(\w+)='([^']+)'\]/g)].map(([, k, v]) => [k, v])),
    weight: (s.match(/\[|:root/g) ?? []).length,
    vars,
  }));
});
function tokens(look) {
  const out = {};
  rules.filter((r) => Object.entries(r.attrs).every(([k, v]) => look[k] === v)).map((r, i) => [r, i])
    .sort(([a, i], [b, j]) => a.weight - b.weight || i - j).forEach(([r]) => Object.assign(out, r.vars));
  return out;
}

const parse = (value, all) => {
  const link = /^var\((--[\w-]+)\)$/.exec(value);
  if (link) return parse(all[link[1]], all);
  if (/^#[0-9a-f]{6}$/i.test(value)) return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)).concat(1);
  const rgba = /^rgba?\(([^)]+)\)$/.exec(value);
  if (rgba) { const [r, g, b, a = 1] = rgba[1].split(',').map(Number); return [r, g, b, a]; }
  throw new Error(`cannot read the colour ${value}`);
};
const over = (top, base) => [0, 1, 2].map((i) => top[i] * top[3] + base[i] * (1 - top[3])).concat(1);
const light = ([r, g, b]) => [r, g, b].map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
function contrast(a, b) {
  const [x, y] = [light(a), light(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

const PAIRS = [
  ...['--ink', '--ink-2'].flatMap((ink) => ['--bg', '--surface', '--surface-2'].map((bg) => [ink, bg, 4.5])),
  ...['--bg', '--surface', '--accent-soft'].map((bg) => ['--accent', bg, 4.5]),
  ['--accent-ink', '--accent', 4.5],
  ['--ink', '--accent-soft', 4.5],
  ...['--good', '--warn', '--bad'].flatMap((c) => ['--surface', `${c}-soft`].map((bg) => [c, bg, 4.5])),
  ['--line-strong', '--surface', 3],
];

describe('contrast of every look', () => {
  for (const style of Object.keys(STYLES)) {
    it(`«${STYLES[style].label}» in every colour, light and dark`, () => {
      const poor = [];
      for (const color of Object.keys(COLORS)) for (const theme of ['light', 'dark']) {
        const t = tokens({ style, color, theme });
        for (const [ink, bg, need] of PAIRS) {
          const surface = parse(t['--surface'], t);
          const back = over(parse(t[bg], t), surface);
          const ratio = contrast(over(parse(t[ink], t), back), back);
          if (ratio < need) poor.push(`${color}/${theme}: ${ink} on ${bg} ${ratio.toFixed(2)} < ${need}`);
        }
        // «Стекло», «Wordroom 2.0»: text also stands on the haze, the page mixed with the accent
        const hazes = [[t['--accent'], '--haze'], ['#ff9ecb', '--haze-2'], ['#7fe3ff', '--haze-2']].filter(([, share]) => t[share]);
        for (const [tint, share] of hazes) for (const ink of ['--ink', '--ink-2', '--accent']) {
          const haze = over([...parse(tint, t).slice(0, 3), parseFloat(t[share]) / 100], parse(t['--bg'], t));
          const ratio = contrast(parse(t[ink], t), haze);
          if (ratio < 4.5) poor.push(`${color}/${theme}: ${ink} on the haze ${ratio.toFixed(2)}`);
        }
      }
      expect(poor).toEqual([]);
    });
  }

  it('a preview takes nothing from the look around it', () => {
    const own = [css('tokens.css').match(/:root,\s*\[data-theme='light'\]\s*\{([^}]*)\}/)[1], ...[...css('looks.css').matchAll(/(?::root,\s*\[data-style\]|:where\(\[data-style\]:not\(:root\)\))\s*\{([^}]*)\}/g)].map((m) => m[1])].join('');
    const reset = new Set([...own.matchAll(/(--[\w-]+):/g)].map((m) => m[1]));
    const used = new Set(rules.filter((r) => r.attrs.style).flatMap((r) => Object.keys(r.vars)));
    expect([...used].filter((name) => !reset.has(name) && !['--grid', '--haze', '--haze-2'].includes(name))).toEqual([]); // these only feed --page-image
  });

  it('has a rule for every style and colour of the settings', () => {
    const named = (key) => new Set(rules.map((r) => r.attrs[key]).filter(Boolean));
    expect([...Object.keys(COLORS)].filter((c) => !named('color').has(c))).toEqual([]);
    expect(Object.keys(STYLES).filter((s) => s !== 'classic' && !named('style').has(s))).toEqual([]);
  });
});

describe('choice of the look', () => {
  afterEach(() => localStorage.clear());

  it('fills what is missing or broken with the default look', () => {
    expect(lookOf(undefined)).toEqual(DEFAULT_LOOK);
    expect(lookOf({ look: 'x' })).toEqual(DEFAULT_LOOK);
    expect(lookOf({ look: { style: 'glass', color: 'constructor', layout: 7, size: null } })).toEqual({ ...DEFAULT_LOOK, style: 'glass' });
    expect([isDefaultLook(DEFAULT_LOOK), isDefaultLook({ ...DEFAULT_LOOK, color: 'rose' })]).toEqual([true, false]);
    expect(lookName(DEFAULT_LOOK)).toBe('Кабинет, синий');
  });

  it('keeps the bright themes of the earlier version as a colour and a mode', () => {
    expect([modeOf({ theme: 'dark-pop' }), lookOf({ theme: 'dark-pop' }).color]).toEqual(['dark', 'aurora']);
    expect([modeOf({ theme: 'light-pop' }), lookOf({ theme: 'light-pop' }).color]).toEqual(['light', 'lilac']);
    expect(lookOf({ theme: 'light-pop', look: { color: 'rose' } }).color).toBe('rose');
    expect([modeOf({}), modeOf({ theme: 'x' }), modeOf({ theme: 'light' })]).toEqual(['system', 'system', 'light']);
  });

  it('offers ready-made looks that exist, each of its own kind', () => {
    for (const p of PRESETS) {
      expect([STYLES[p.style], COLORS[p.color], LAYOUTS[p.layout]].every(Boolean)).toBe(true);
      expect(PRESETS.filter((x) => presetOn(p, x))).toHaveLength(1);
    }
  });

  it('has «Wordroom 2.0» right after «Кабинет», in the mode of the learner', () => {
    expect(PRESETS[1]).toEqual({ id: 'v2', label: 'Wordroom 2.0', style: 'v2', color: 'sky', layout: 'v2' });
    const on = withPreset({ theme: 'dark', look: { size: 'l' } }, PRESETS[1]);
    expect([on.theme, lookOf(on), isDefaultLook(lookOf(on))]).toEqual(['dark', { ...DEFAULT_LOOK, size: 'l', style: 'v2', color: 'sky', layout: 'v2' }, false]);
    expect(lookOf({ look: { style: 'v3', layout: 'v22', color: 'rose' } })).toEqual({ ...DEFAULT_LOOK, color: 'rose' });
    expect([needsV2(lookOf(on)), needsV2(DEFAULT_LOOK), needsV2({ ...DEFAULT_LOOK, layout: 'v2' }), needsV2({ ...DEFAULT_LOOK, style: 'v2' })]).toEqual([true, false, true, true]);
  });

  it('the styles of «Wordroom 2.0» touch nothing while another look is on', () => {
    // They stay on the page after the learner switches away: every selector names the look or a class of its own.
    for (const name of ['tokens', 'dashboard', 'glass', 'site', 'home', 'subscription']) {
      const text = file(`src/say/${name}.css`).replace(/\/\*[\s\S]*?\*\//g, '').replace(/@font-face\{[^}]*\}/g, '');
      const selectors = [...text.matchAll(/([^{};]+)\{/g)].map((m) => m[1].trim()).filter((s) => !s.startsWith('@'));
      expect(selectors.length).toBeGreaterThan(0);
      expect(selectors.filter((s) => !/data-(style|layout)=['"]?v2|\.s[bdp]-/.test(s))).toEqual([]);
    }
  });

  it('gives the learner their own mode back after a look with a mode of its own', () => {
    const board = PRESETS.find((p) => p.id === 'board');
    const cabinet = PRESETS.find((p) => p.id === 'cabinet');
    const start = { theme: 'system', look: { size: 'l' } };
    const dark = withPreset(start, board);
    expect([dark.theme, dark.look.size, ownMode(dark)]).toEqual(['dark', 'l', 'system']);
    expect(ownMode(withPreset(dark, PRESETS.find((p) => p.id === 'poster')))).toBe('system');
    const back = withPreset(dark, cabinet);
    expect([back.theme, 'ownTheme' in back.look, lookOf(back)]).toEqual(['system', false, { ...DEFAULT_LOOK, size: 'l' }]);
  });

  it('«Авто» follows the app around the site, when there is one', () => {
    applyLook({ look: { style: 'glass' } });
    setThemeAround('dark');
    expect([document.documentElement.dataset.theme, resolvedTheme('system'), resolvedTheme('light')]).toEqual(['dark', 'dark', 'light']);
    applyLook({ theme: 'light' });
    setThemeAround('dark');
    expect(document.documentElement.dataset.theme).toBe('light');
    setThemeAround(null);
  });

  it('reads the key of the earlier version until the new one is written', () => {
    localStorage.setItem('wr-theme', 'dark-pop');
    new Function(file('public/theme-boot.js'))();
    expect(document.documentElement.dataset).toMatchObject({ theme: 'dark', color: 'aurora' });
    applyLook({});
    expect(localStorage.getItem('wr-theme')).toBe(null);
  });

  it('writes the look to the page and mirrors it for the first paint', () => {
    applyLook({ theme: 'dark', look: { style: 'poster', color: 'amber', layout: 'top' } });
    expect({ ...document.documentElement.dataset }).toMatchObject({ style: 'poster', color: 'amber', layout: 'top', size: 'm', width: 'normal', motion: 'on', theme: 'dark' });
    expect(JSON.parse(localStorage.getItem('wr-look'))).toMatchObject({ style: 'poster', theme: 'dark' });
    for (const key of Object.keys(document.documentElement.dataset)) delete document.documentElement.dataset[key];
    new Function(file('public/theme-boot.js'))(); // the same look before the scripts load
    expect({ ...document.documentElement.dataset }).toMatchObject({ style: 'poster', color: 'amber', layout: 'top', theme: 'dark' });
    applyLook({});
    expect(document.documentElement.dataset).toMatchObject({ style: 'classic', color: 'blue', theme: 'light' });
  });
});
