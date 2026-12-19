// Word map: pure graph logic, palette, local layout, and jsdom render tests of the panel,
// controls, the local graph and the map view (jsdom has no WebGL → the fallback path).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'preact';
import { configureData } from '../../lib/data.js';
import * as store from '../../lib/store.js';
import { createStorage } from '../../lib/storage.js';
import {
  parseGraph, statusGroup, isMine, headwordOf, levelCode, neighbours, connectionsOf, neighbourhood,
  makeVisibility, countVisible, countByStatus, defaultFilters, filtersActive, searchWords, runChunked, degreeOf,
} from './graph-data.js';
import { parseColor, mix, hsl, clusterColors, readPalette, toHex } from './palette.js';
import { layoutLocal, anchorFor } from './local-layout.js';
import { __resetGraphStore, loadParsedGraph } from './graph-store.js';
import { WordPanel, ConnectionGroups, canLearn } from './WordPanel.jsx';
import { MapFilters, MapLegend, ZoomControls } from './MapControls.jsx';
import LocalGraph, { viewBox, wordPath } from './LocalGraph.jsx';
import WordMap from './Map.jsx';
import { MapSearch } from './MapSearch.jsx';
import { webglAvailable } from './webgl.js';
import { pickOption } from '../../../test/select-utils.js';

vi.mock('../../lib/speech.js', async () => {
  const { signal } = await import('@preact/signals');
  return {
    play: vi.fn(async () => true),
    playSentence: vi.fn(async () => true),
    stop: vi.fn(),
    isPlaying: signal(false),
    playingKey: signal(null),
    deviceVoices: signal([]),
    speechAvailable: () => true,
    canHear: () => true,
    hasEnglishDeviceVoice: () => true,
    neuralVoiceOn: () => true,
    initVoices: () => {},
  };
});

const RAW = {
  nodes: [
    ['A1:happy', 10, 20, 5, 0, 0],
    ['A1:glad', 12, 18, 3, 0, 0],
    ['A1:sad', -10, 5, 4, 0, 1],
    ['A2:joy', 30, 2, 2, 1, 0],
    ['B1:cheerful', 40, 40, 1.5, 2, 1],
    ['A1:cat', -50, -50, 4, 0, 2],
    ['C2:zyzzyva', 0, 0, 1, 9, -1],
  ],
  edges: [
    [0, 1, 0], [0, 2, 1], [0, 3, 4], [1, 4, 0], [0, 0, 0], [0, 99, 1], [0, 1, 2],
  ],
  edgeTypes: ['synonym', 'antonym', 'family', 'hypernym', 'related'],
  clusters: ['Чувства', 'Состояния', 'Животные'],
};

const SEARCH = {
  fields: ['id', 'en', 'ru', 'level', 'pos', 'ix', 'lsrc'],
  rows: [
    ['A1:happy', 'happy', 'счастливый', 'A1', 'adj', 0, 'wordroom'],
    ['A1:glad', 'glad', 'довольный; радостный', 'A1', 'adj', 1, 'wordroom'],
    ['A1:sad', 'sad', 'грустный', 'A1', 'adj', 2, 'wordroom'],
    ['A2:joy', 'joy', 'радость', 'A2', 'noun', 0, 'cefrj'],
    ['B1:cheerful', 'cheerful', 'весёлый', 'B1', 'adj', 0, 'freq'],
    ['A1:cat', 'cat', 'кошка', 'A1', 'noun', 3, 'wordroom'],
    ['A1:happen', 'happen', 'случаться', 'A1', 'verb', 4, 'wordroom'],
  ],
};

const BASE = 'https://example.test/app/data/';
const FILES = {
  'manifest.json': {
    version: 't', levels: ['A1', 'A2', 'B1'], chunkSize: 200,
    files: { levels: { A1: 'levels/A1.json' }, details: {}, search: 'search.json', graph: 'graph.json' },
  },
  'graph.json': RAW,
  'search.json': SEARCH,
  'levels/A1.json': {
    level: 'A1',
    words: [
      { id: 'A1:happy', en: 'happy', pos: 'adj', ru: 'счастливый', ipa: 'ˈhæpi', rank: 300, lsrc: 'wordroom' },
      { id: 'A1:glad', en: 'glad', pos: 'adj', ru: 'довольный', ipa: 'ɡlæd', rank: 900, lsrc: 'wordroom' },
      { id: 'A1:sad', en: 'sad', pos: 'adj', ru: 'грустный', ipa: 'sæd', rank: 800, lsrc: 'wordroom' },
      { id: 'A1:cat', en: 'cat', pos: 'noun', ru: 'кошка', ipa: 'kæt', rank: 700, lsrc: 'wordroom' },
    ],
  },
};

function mockFetch(files = FILES) {
  return vi.fn(async (url) => {
    const path = url.slice(BASE.length);
    if (!(path in files)) return { ok: false, status: 404, headers: { get: () => 'text/plain' }, json: async () => ({}) };
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => structuredClone(files[path]) };
  });
}

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return;
    await tick(10);
  }
  throw new Error(`condition not met: ${fn}`);
}
const byText = (root, sel, text) => [...root.querySelectorAll(sel)].find((el) => el.textContent.includes(text));
function screenWidth(width) {
  vi.stubGlobal('matchMedia', (q) => {
    const [, bound, pixels] = q.match(/(min|max)-width: (\d+)px/) || [];
    return {
      matches: bound === 'min' ? width >= Number(pixels) : bound === 'max' && width <= Number(pixels),
      addEventListener() {}, removeEventListener() {},
    };
  });
}
function key(el, key) {
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}
function type(input, text) {
  input.focus();
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
const syncSchedule = (fn) => fn(null);

// ------------------------------------------------------------------ pure logic
describe('parseGraph', () => {
  const g = parseGraph(RAW);
  it('keeps nodes and drops invalid edges (self loops, unknown indices)', () => {
    expect(g.n).toBe(7);
    expect(g.m).toBe(5);
    expect(g.index.get('A2:joy')).toBe(3);
    expect(g.x[0]).toBeCloseTo(10);
    expect(g.level[6]).toBe(9);
    expect(g.cluster[6]).toBe(-1);
  });
  it('builds symmetric adjacency', () => {
    expect([...neighbours(g, 0)].sort()).toEqual([1, 2, 3]);
    expect([...neighbours(g, 4)]).toEqual([1]);
    expect(neighbours(g, 5).size).toBe(0);
    expect(degreeOf(g, 0)).toBe(4); // happy–glad twice (synonym + family)
    expect([...neighbours(g, 0, new Set(['antonym']))]).toEqual([2]);
  });
  it('survives empty or broken input', () => {
    const e = parseGraph(null);
    expect(e.n).toBe(0);
    expect(e.edgeTypes).toContain('synonym');
  });
});

describe('statuses', () => {
  it('maps progress items to map status groups', () => {
    expect(statusGroup(null)).toBe('none');
    expect(statusGroup({ status: 'known' })).toBe('known');
    expect(statusGroup({ status: 'review', card: {} })).toBe('review');
    expect(statusGroup({ status: 'learning', card: {} })).toBe('learning');
    expect(statusGroup({ status: 'learning', card: null })).toBe('new');
    expect(statusGroup({ status: 'new', firstSeen: '2026-12-01' })).toBe('new');
    expect(statusGroup({ status: 'new' })).toBe('none');
    expect(statusGroup({ status: 'paused' })).toBe('none');
    expect(isMine('known') && isMine('review') && isMine('learning')).toBe(true);
    expect(isMine('new') || isMine('none')).toBe(false);
  });
  it('helpers', () => {
    expect(headwordOf('A1:you')).toBe('you');
    expect(headwordOf('C1:give up')).toBe('give up');
    expect(levelCode(2)).toBe('B1');
    expect(levelCode(9)).toBe('X');
  });
});

describe('connections and neighbourhood', () => {
  const g = parseGraph(RAW);
  it('groups connections by type in a fixed order', () => {
    const groups = connectionsOf(g, 0);
    expect(groups.map((x) => x.type)).toEqual(['synonym', 'antonym', 'family', 'related']);
    expect(groups[0].label).toBe('Синонимы');
    expect(groups[0].items.map((x) => x.en)).toEqual(['glad']);
    expect(connectionsOf(g, 5)).toEqual([]);
  });
  it('collects a two-step neighbourhood without duplicates', () => {
    const h1 = neighbourhood(g, 1, { depth: 1 });
    expect(h1.ring1.sort()).toEqual([0, 4]);
    expect(h1.ring2).toEqual([]);
    const h2 = neighbourhood(g, 1, { depth: 2 });
    expect(h2.ring2.sort()).toEqual([2, 3]);
    const keys = h2.edges.map((e) => [e.a, e.b].sort().join('-'));
    expect(new Set(keys).size).toBe(keys.length);
    expect(neighbourhood(g, -1).center).toBe(-1);
  });
});

describe('filters', () => {
  const g = parseGraph(RAW);
  it('filters by level, cluster, edge type and «мои слова»', () => {
    expect(filtersActive(defaultFilters())).toBe(false);
    const all = countVisible(g, makeVisibility(g, defaultFilters()));
    expect(all).toEqual({ nodes: 7, edges: 5 });
    const a1 = makeVisibility(g, { ...defaultFilters(), levels: new Set(['A1']) });
    expect(countVisible(g, a1)).toEqual({ nodes: 4, edges: 3 });
    const syn = makeVisibility(g, { ...defaultFilters(), edgeTypes: new Set(['synonym']) });
    expect(countVisible(g, syn).edges).toBe(2);
    const cl = makeVisibility(g, { ...defaultFilters(), cluster: 1 });
    expect(countVisible(g, cl).nodes).toBe(2);
    const statusOf = (i) => (i === 0 ? 'known' : i === 1 ? 'learning' : 'none');
    const mine = makeVisibility(g, { ...defaultFilters(), mine: true }, statusOf);
    expect(countVisible(g, mine)).toEqual({ nodes: 2, edges: 2 });
    expect(countByStatus(g, statusOf)).toMatchObject({ known: 1, learning: 1, none: 5 });
  });
});

describe('searchWords', () => {
  const s = { ...SEARCH, col: Object.fromEntries(SEARCH.fields.map((f, i) => [f, i])) };
  const g = parseGraph(RAW);
  const inGraph = (id) => g.index.has(id);
  it('ranks exact, then prefix, then Russian, and only returns words on the map', () => {
    expect(searchWords(s, 'happy', inGraph).map((r) => r.id)).toEqual(['A1:happy']);
    expect(searchWords(s, 'hap', () => true).map((r) => r.en)).toEqual(['happy', 'happen']);
    expect(searchWords(s, 'hap', inGraph).map((r) => r.en)).toEqual(['happy']);
    expect(searchWords(s, 'радостный', inGraph).map((r) => r.en)).toEqual(['glad']);
    expect(searchWords(s, 'Весёлый', inGraph)[0].lsrc).toBe('freq');
    expect(searchWords(s, '', inGraph)).toEqual([]);
    expect(searchWords(null, 'x')).toEqual([]);
  });
});

describe('runChunked', () => {
  it('covers the whole range and reports progress', async () => {
    const seen = [];
    const progress = [];
    await runChunked(10, (a, b) => { for (let i = a; i < b; i++) seen.push(i); }, {
      chunk: 3, schedule: (fn) => setTimeout(() => fn({ timeRemaining: () => 0 }), 0), onProgress: (d) => progress.push(d),
    });
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(progress.at(-1)).toBe(10);
    expect(progress.length).toBeGreaterThan(1);
  });
  it('stops when aborted', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(runChunked(10, () => {}, { signal: ctrl.signal, schedule: syncSchedule })).rejects.toMatchObject({ aborted: true });
  });
});

describe('palette', () => {
  it('parses and mixes colours', () => {
    expect(parseColor('#fff')).toEqual([255, 255, 255]);
    expect(parseColor('#0d1830')).toEqual([13, 24, 48]);
    expect(parseColor('rgb(1, 2, 3)')).toEqual([1, 2, 3]);
    expect(parseColor('nonsense')).toBeNull();
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(toHex([255, 0, 0])).toBe('#ff0000');
    expect(hsl(0, 1, 0.5)).toBe('#ff0000');
  });
  it('gives distinct cluster colours and falls back to dark tokens', () => {
    const c = clusterColors(38);
    expect(new Set(c).size).toBe(38);
    const p = readPalette(null, 3);
    expect(p.night).toBe('#070d1b');
    expect(p.levels).toHaveLength(7);
    expect(p.clusters).toHaveLength(3);
    expect(p.dimNode('#ffffff')).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('local layout', () => {
  const g = parseGraph(RAW);
  it('places the word in the centre and neighbours inside the box', () => {
    for (const box of [{ w: 640, h: 400 }, { w: 320, h: 304 }]) {
      for (const depth of [1, 2]) {
        const l = layoutLocal(g, 1, { depth, ...box });
        expect(l.nodes[0]).toMatchObject({ i: 1, ring: 0, x: box.w / 2, y: box.h / 2 });
        for (const n of l.nodes) {
          expect(Number.isFinite(n.x) && Number.isFinite(n.y)).toBe(true);
          expect(n.x).toBeGreaterThan(0);
          expect(n.x).toBeLessThan(box.w);
          expect(n.y).toBeGreaterThan(0);
          expect(n.y).toBeLessThan(box.h);
        }
        expect(l.nodes.filter((n) => n.ring === 2).length).toBe(depth === 2 ? 2 : 0);
        expect(l.edges.every((e) => Number.isFinite(e.x1 + e.y1 + e.x2 + e.y2))).toBe(true);
      }
    }
    expect(layoutLocal(g, 1).ring1Total).toBe(2);
    expect(layoutLocal(g, -1).nodes).toEqual([]);
  });
  it('anchors labels outward', () => {
    expect(anchorFor(0)).toBe('start');
    expect(anchorFor(Math.PI)).toBe('end');
    expect(anchorFor(Math.PI / 2)).toBe('middle');
  });
  it('sizes the SVG box to the container', () => {
    expect(viewBox(0)).toEqual({ w: 640, h: 371 });
    expect(viewBox(320).w).toBe(320);
    expect(viewBox(320).h).toBeGreaterThan(280);
    expect(viewBox(2000).w).toBe(800);
    expect(wordPath('A1:you')).toBe('/word/A1%3Ayou');
  });
});

describe('canLearn', () => {
  it('offers «Учить» unless the word is already scheduled', () => {
    expect(canLearn(null)).toBe(true);
    expect(canLearn({ status: 'known' })).toBe(true);
    expect(canLearn({ status: 'learning', card: null })).toBe(true);
    expect(canLearn({ status: 'review', card: { due: 'x' } })).toBe(false);
  });
});

// ------------------------------------------------------------------ render tests
describe('render', () => {
  let root;
  beforeEach(async () => {
    configureData({ base: BASE, fetch: mockFetch() });
    __resetGraphStore();
    store.__resetStore({ storage: createStorage({ memory: true }) });
    await store.load();
    root = document.createElement('div');
    document.body.appendChild(root);
  });
  afterEach(() => {
    render(null, root);
    root.remove();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('jsdom has no WebGL 2', () => {
    expect(webglAvailable()).toBe(false);
  });

  it('WordPanel shows the word, level, status, actions and grouped connections', async () => {
    const g = await loadParsedGraph();
    const onSelect = vi.fn();
    const onLearn = vi.fn();
    render(<WordPanel g={g} i={0} item={null} statusKey="none" levels={['A1', 'A2', 'B1', 'B2', 'C1', 'C2']} onSelect={onSelect} onClose={() => {}} onLearn={onLearn} titleId="t" />, root);
    expect(root.querySelector('h2#t').textContent).toBe('happy');
    await until(() => root.textContent.includes('счастливый'));
    expect(root.textContent).toContain('ˈhæpi');
    expect(root.textContent).toContain('Не начато');
    expect(root.querySelector('a[href="#/word/A1%3Ahappy"]').textContent).toContain('Открыть');
    byText(root, 'button', 'Учить').click();
    expect(onLearn).toHaveBeenCalled();
    const titles = [...root.querySelectorAll('.map-conn__title')].map((h) => h.textContent);
    expect(titles[0]).toContain('Синонимы');
    expect(titles.some((t) => t.includes('Антонимы'))).toBe(true);
    byText(root, '.map-conn__word', 'sad').click();
    expect(onSelect).toHaveBeenCalledWith(2);
  });

  it('WordPanel hides «Учить» for a scheduled word', async () => {
    const g = await loadParsedGraph();
    render(<WordPanel g={g} i={1} item={{ status: 'review', card: { due: '2027-01-01' } }} statusKey="review" levels={['A1']} onSelect={() => {}} onClose={() => {}} onLearn={() => {}} />, root);
    expect(byText(root, 'button', 'Учить')).toBeUndefined();
    expect(root.textContent).toContain('В повторении');
    expect(root.textContent).toContain('Повторяю');
  });

  it('ConnectionGroups renders links on the word page and an empty note', async () => {
    const g = await loadParsedGraph();
    render(<ConnectionGroups g={g} i={0} linkFor={(it) => `#${wordPath(it.id)}`} />, root);
    expect(root.querySelector('a[href="#/word/A1%3Aglad"]')).toBeTruthy();
    render(<ConnectionGroups g={g} i={5} onSelect={() => {}} />, root);
    expect(root.textContent).toContain('нет связей');
  });

  it('MapFilters toggles levels, edge types, «только мои слова» and resets', async () => {
    let f = defaultFilters();
    const onChange = vi.fn((next) => { f = next; });
    const draw = () => render(<MapFilters filters={f} onChange={onChange} clusters={RAW.clusters} edgeTypes={RAW.edgeTypes} />, root);
    draw();
    byText(root, 'button.chip', 'B1').click();
    expect([...f.levels]).toEqual(['B1']);
    draw();
    expect(byText(root, 'button.chip', 'B1').getAttribute('aria-pressed')).toBe('true');
    byText(root, 'button.chip', 'Антонимы').click();
    expect([...f.edgeTypes]).toEqual(['antonym']);
    draw();
    root.querySelector('[role="switch"]').click();
    expect(f.mine).toBe(true);
    draw();
    await pickOption(root.querySelector('.select__control'), '2');
    expect(f.cluster).toBe(2);
    draw();
    byText(root, 'button', 'Сбросить фильтры').click();
    expect(f).toEqual(defaultFilters());
  });

  it('MapLegend lists the colour mode with counts and collapses', async () => {
    const p = readPalette(null, 3);
    render(<MapLegend mode="status" palette={p} statusCounts={{ known: 3, review: 1, learning: 2, new: 0, none: 10 }} />, root);
    expect(root.textContent).toContain('Знаю');
    expect(root.textContent).toContain('Не начато');
    expect(root.textContent).toContain('Синонимы');
    const toggle = root.querySelector('.map-legend__toggle');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    await tick();
    expect(root.querySelector('.map-legend__body')).toBeNull();
    render(<MapLegend key="cluster" mode="cluster" palette={p} clusters={RAW.clusters} clusterCounts={[3, 0, 1]} />, root);
    await tick();
    const labels = [...root.querySelectorAll('.map-legend__list:not(.map-legend__list--edges) .map-legend__label')].map((x) => x.textContent);
    expect(labels).toEqual(['Чувства', 'Животные']);
  });

  it('ZoomControls are labelled buttons', () => {
    const onIn = vi.fn();
    render(<ZoomControls onIn={onIn} onOut={() => {}} onReset={() => {}} />, root);
    const labels = [...root.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
    expect(labels).toEqual(['Приблизить', 'Отдалить', 'В центр — Показать всю карту']);
    root.querySelector('button').click();
    expect(onIn).toHaveBeenCalled();
  });

  it('LocalGraph draws the neighbourhood, navigates on click and lists connections', async () => {
    const onNavigate = vi.fn();
    render(<LocalGraph id="A1:glad" onNavigate={onNavigate} />, root);
    // graph.json is loaded only on request
    await until(() => byText(root, 'button', 'Показать связи'));
    byText(root, 'button', 'Показать связи').click();
    await until(() => root.querySelector('.local-graph__svg'));
    const svg = root.querySelector('.local-graph__svg');
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toContain('2 связи');
    const labels = [...svg.querySelectorAll('text')].map((t) => t.textContent);
    expect(labels).toEqual(['glad', 'happy', 'cheerful']);
    byText(svg, 'g.local-graph__node', 'happy').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onNavigate).toHaveBeenCalledWith('A1:happy');
    expect(root.querySelector('a[href="#/word/A1%3Ahappy"]')).toBeTruthy();
    expect(root.querySelector('a[href="#/map/A1%3Aglad"]').textContent).toContain('На карте');
    // two steps
    byText(root, '[role="radio"]', 'Два шага').click();
    await until(() => root.querySelectorAll('.local-graph__svg text').length === 5);
  });

  it('LocalGraph says so when a word has no connections', async () => {
    render(<LocalGraph id="A1:cat" auto />, root);
    await until(() => root.textContent.includes('пока нет связей'));
    expect(root.querySelector('.local-graph__svg')).toBeNull();
    render(<LocalGraph id="B2:unknown" auto />, root);
    await until(() => root.textContent.includes('«unknown»'));
  });

  it('LocalGraph shows a retry when graph.json is missing', async () => {
    configureData({ base: BASE, fetch: mockFetch({ 'manifest.json': { ...FILES['manifest.json'], files: { search: 'search.json' } } }) });
    __resetGraphStore();
    render(<LocalGraph id="A1:glad" auto />, root);
    await until(() => root.textContent.includes('Связи не загрузились'));
    expect(byText(root, 'button', 'Попробовать ещё раз')).toBeTruthy();
  });

  it('search keeps the active option in sync and submits it from the keyboard', async () => {
    const pick = vi.fn();
    render(<MapSearch inGraph={() => true} onPick={pick} />, root);
    const input = root.querySelector('[role="combobox"]');
    type(input, 'hap');
    await until(() => root.querySelectorAll('[role="option"]').length === 2);
    key(input, 'ArrowDown');
    await until(() => root.querySelector('[aria-selected="true"]')?.textContent.includes('happen'));
    expect(input.getAttribute('aria-activedescendant')).toBe(root.querySelector('[aria-selected="true"]').id);
    root.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(pick).toHaveBeenCalledWith('A1:happen');
    await until(() => input.getAttribute('aria-expanded') === 'false');
  });

  it('without graphics, deep links, search by a second translation and filters work in the list', async () => {
    render(<WordMap params={{ id: 'A1:happy' }} />, root);
    await until(() => root.textContent.includes('Карта не открылась'));
    expect(root.textContent).toContain('WebGL');
    expect(root.textContent).toMatch(/7 слов и 5 связей/);
    expect(root.querySelector('[data-value="list"]').getAttribute('aria-checked')).toBe('true');
    expect(root.querySelector('.map-stage').hidden).toBe(true);
    await until(() => document.querySelector('.map-sheet .sheet__title')?.textContent === 'happy');
    document.querySelector('.map-sheet [data-modal-close]').click();
    await until(() => !document.querySelector('.map-sheet'));
    const input = root.querySelector('input[type="search"]');
    type(input, 'радостн');
    await until(() => root.querySelectorAll('.map-list__row').length === 1);
    const row = root.querySelector('.map-list__row');
    expect(row.textContent).toContain('glad');
    expect(row.textContent).toContain('радостный');
    root.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(row);
    row.click();
    await until(() => document.activeElement?.hasAttribute('data-modal-close'));
    expect(document.querySelector('.map-sheet .sheet__title').textContent).toBe('glad');
    key(document.activeElement, 'Escape');
    await until(() => document.activeElement === row);
    root.querySelector('button[aria-label="Фильтры"]').click();
    await until(() => byText(document.body, '.sheet__title', 'Фильтры'));
    byText(document.body, 'button.chip', 'A2').click();
    await until(() => /1 слово и 0 связей по фильтрам/.test(root.textContent));
    expect(root.querySelector('.map-list [role="status"]').textContent).toContain('Ничего не найдено');
    document.querySelector('[data-modal-close]').click();
    await until(() => !document.querySelector('.sheet'));
    byText(root, 'button', 'Показать всё').click();
    await until(() => root.querySelectorAll('.map-list__row').length === 7);
    expect(document.activeElement).toBe(input);
  });

  it('on a phone the list opens first, supports paging and does not probe for graphics', async () => {
    screenWidth(360);
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    try {
      __resetGraphStore(parseGraph({
        nodes: Array.from({ length: 28 }, (_, i) => [`A1:word${String(i).padStart(2, '0')}`, i, 0, 1, 0, 0]),
        edges: [],
      }));
      render(<WordMap />, root);
      await until(() => root.querySelectorAll('.map-list__row').length === 24);
      expect(getContext).not.toHaveBeenCalled();
      expect(root.textContent).not.toContain('Карта не открылась');
      const rows = root.querySelectorAll('.map-list__row');
      rows[0].focus();
      key(rows[0], 'ArrowDown');
      expect(document.activeElement).toBe(rows[1]);
      key(rows[1], 'End');
      expect(document.activeElement).toBe(rows[23]);
      key(rows[23], 'Home');
      expect(document.activeElement).toBe(rows[0]);
      byText(root, '.map-list__nav button', 'Дальше').click();
      await until(() => root.querySelectorAll('.map-list__row').length === 4);
      expect(document.activeElement).toBe(root.querySelector('.map-list__rows'));
      expect(root.querySelector('.map-list__nav').textContent).toContain('25–28 из 28');
      type(root.querySelector('input'), 'word02');
      await until(() => root.querySelector('.map-list__row')?.textContent.includes('word02'));
    } finally { getContext.mockRestore(); }
  });

  it('keeps focus on a new desktop card and returns to the original row on Escape', async () => {
    screenWidth(1366);
    render(<WordMap />, root);
    await until(() => byText(root, '.map-list__row', 'счастливый'));
    const opener = byText(root, '.map-list__row', 'happy');
    opener.focus();
    opener.click();
    await until(() => document.activeElement?.textContent === 'happy');
    expect(root.querySelector('.map-workspace.has-panel > .map-panel--aside')).toBeTruthy();
    expect(opener.getAttribute('aria-current')).toBe('true');
    const next = byText(root, '.map-conn__word', 'sad');
    next.focus();
    next.click();
    await until(() => document.activeElement?.textContent === 'sad');
    key(document.activeElement, 'Escape');
    await until(() => document.activeElement === opener);
    expect(root.querySelector('.map-panel')).toBeNull();
  });

  it('opens phrasal entries and particle connections through the phone list', async () => {
    screenWidth(360);
    configureData({ base: BASE, fetch: mockFetch({
      'manifest.json': { ...FILES['manifest.json'], files: { phrasal: 'phrasal.json' } },
      'phrasal.json': {
        groups: { particles: { 'p:up': ['up'] }, verbs: { 'v:give': ['give'] } },
        entries: [{ id: 'pv-give-up', en: 'give up', ru: 'сдаваться', level: 'B1', groups: ['p:up', 'v:give'] }],
      },
    }) });
    render(<WordMap query={{ mode: 'phrasal' }} />, root);
    await until(() => root.querySelectorAll('.map-list__row').length === 3);
    const opener = byText(root, '.map-list__row', 'сдаваться');
    opener.focus();
    opener.click();
    await until(() => document.activeElement?.hasAttribute('data-modal-close'));
    const particle = byText(document, '.map-sheet .map-conn__word', 'up');
    particle.focus();
    particle.click();
    await until(() => document.activeElement?.textContent === 'up');
    expect(document.querySelector('.map-sheet .map-conn__translation').textContent).toBe('сдаваться');
    key(document.activeElement, 'Escape');
    await until(() => document.activeElement === opener);
  });

  it.each([360, 768, 1366, 1920])('semantic map at %i px keeps controls outside the drawing and provides two steps in the list', async (width) => {
    screenWidth(width);
    render(<WordMap query={{ mode: 'semantic', w: 'A1:happy' }} />, root);
    await until(() => root.querySelector('.map-panel--sem .map-conn__word'));
    const list = root.querySelector('[data-value="list"]');
    expect(list.getAttribute('aria-checked')).toBe(String(width === 360));
    if (width === 360) {
      expect(root.querySelector('.sem-svg')).toBeNull();
      root.querySelector('[data-value="graph"]').click();
    }
    await until(() => root.querySelector('.sem-svg'));
    const stage = root.querySelector('.map-stage');
    for (const selector of ['.map-top', '.map-zoom', '.map-panel', '.map-legend']) {
      expect(root.querySelector(selector)).toBeTruthy();
      expect(stage.querySelector(selector)).toBeNull();
    }
    const group = root.querySelector('.sem-svg > g');
    root.querySelector('button[aria-label="Приблизить"]').click();
    expect(group.getAttribute('transform')).toContain('scale(1.4)');
    root.querySelector('.map-center').click();
    expect(group.getAttribute('transform')).toBe('translate(0 0) scale(1)');
    byText(root, '[role="radio"]', '2 шага').click();
    await until(() => root.querySelector('.map-conn').textContent.includes('cheerful'));
    expect(root.querySelectorAll('.map-conn__group').length).toBeGreaterThan(3);
    list.click();
    await until(() => !root.querySelector('.sem-svg'));
    expect(root.querySelector('.map-conn').textContent).toContain('Связи на втором шаге');
    const link = byText(root, '.map-conn__word', 'cheerful');
    link.focus();
    link.click();
    await until(() => document.activeElement?.textContent === 'cheerful');
    byText(root, '.map-crumbs__item', 'happy').click();
    await until(() => document.activeElement?.textContent === 'happy');
  });
});
