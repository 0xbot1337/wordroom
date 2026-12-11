// «Коллокации»: filters, head-word grouping and the page itself (jsdom, fake data files).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import * as store from '../../lib/store.js';
import { createStorage } from '../../lib/storage.js';
import { configureData, clearDataCache } from '../../lib/data.js';
import Collocations from './Collocations.jsx';
import { parseFilters, filterPath, scopeOf, filterRows, facetCounts, groupByHead, headLabel } from './model.js';

const PATTERNS = { 'verb+noun': 'глагол + существительное', 'adj+noun': 'прилагательное + существительное' };
const R = (id, en, head, level, pattern, n, extra = {}) => ({ id: `c:${id}`, en, ru: `рус ${id}`, head, level, fine: level, pattern, ex: `Example ${en}.`, exRu: `Пример ${id}.`, n, ...extra });
const ROWS = [
  R('make-a-decision', 'make a decision', 'A2:decision', 'B1', 'verb+noun', 90),
  R('hard-decision', 'hard decision', 'A2:decision', 'B1', 'adj+noun', 40),
  R('heavy-rain', 'heavy rain', 'A1:rain', 'A2', 'adj+noun', 70),
  R('take-a-break', 'take a break', 'A2:break', 'A2', 'verb+noun', 50),
];

describe('model', () => {
  it('reads the filters from the group and the query', () => {
    expect(parseFilters('B1', {}, PATTERNS)).toEqual({ level: 'B1', pattern: null, unknown: false });
    expect(parseFilters('adj%2Bnoun', {}, PATTERNS)).toEqual({ level: null, pattern: 'adj+noun', unknown: false });
    expect(parseFilters('B1', { pattern: 'verb+noun' }, PATTERNS)).toEqual({ level: 'B1', pattern: 'verb+noun', unknown: false });
    expect(parseFilters('nonsense', {}, PATTERNS).unknown).toBe(true);
    expect(parseFilters(undefined, { level: 'zz' }, PATTERNS)).toEqual({ level: null, pattern: null, unknown: false });
  });

  it('builds paths and scopes', () => {
    expect(filterPath({})).toBe('/collocations');
    expect(filterPath({ level: 'B1' })).toBe('/collocations/B1');
    expect(filterPath({ pattern: 'adj+noun' })).toBe('/collocations/adj%2Bnoun');
    expect(filterPath({ level: 'B1', pattern: 'adj+noun' })).toBe('/collocations/B1?pattern=adj%2Bnoun');
    expect(scopeOf({})).toBeNull();
    expect(scopeOf({ level: 'B1', pattern: 'adj+noun' })).toBe('B1~adj+noun');
  });

  it('filters, counts facets and groups by head word (most frequent first)', () => {
    expect(filterRows(ROWS, { level: 'A2' }).map((r) => r.id)).toEqual(['c:heavy-rain', 'c:take-a-break']);
    expect(filterRows(ROWS, { q: 'DECISION' })).toHaveLength(2);
    expect(filterRows(ROWS, { q: 'рус heavy' })).toHaveLength(1);
    const f = facetCounts(ROWS, { level: 'A2' });
    expect(f.byLevel).toMatchObject({ A1: 0, A2: 2, B1: 2 }); // level counts ignore the level filter itself
    expect(f.byPattern).toEqual({ 'adj+noun': 1, 'verb+noun': 1 });
    expect(f.all).toBe(2);
    const g = groupByHead(ROWS);
    expect(g.map((x) => x.head)).toEqual(['A2:decision', 'A1:rain', 'A2:break']);
    expect(g[0].rows.map((r) => r.id)).toEqual(['c:make-a-decision', 'c:hard-decision']);
    expect(groupByHead([R('x', 'x y', '', 'A1', 'phrase', 1), ...ROWS]).at(-1).head).toBe('');
    expect(headLabel('A2:ice-cream')).toBe('ice cream');
  });
});

describe('page', () => {
  const FILES = {
    'manifest.json': { version: 't', levels: ['A1'], chunkSize: 200, counts: {}, files: { levels: { A1: 'levels/A1.json' }, details: {}, colloc: 'colloc.json' } },
    'colloc.json': { fields: ['id', 'en', 'ru', 'head', 'level', 'fine', 'pattern', 'ex', 'exRu', 'n'], rows: ROWS.map((r) => Object.values(r)), patterns: PATTERNS },
  };
  const fakeFetch = (files) => (url) => {
    const body = files[url.replace('http://test.local/data/', '')];
    return Promise.resolve(body
      ? { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => body }
      : { ok: false, status: 404, headers: { get: () => 'text/plain' }, json: async () => ({}) });
  };
  const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, timeout = 2000) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { if (fn()) return; await tick(10); }
    throw new Error(`condition not met: ${fn}`);
  }
  let root;
  beforeEach(async () => {
    store.__resetStore({ storage: createStorage({ memory: true }) });
    await store.load();
    clearDataCache();
    configureData({ base: 'http://test.local/data/', fetch: fakeFetch(FILES) });
    root = document.createElement('div');
    document.body.appendChild(root);
  });
  afterEach(() => { render(null, root); root.remove(); });
  const text = () => root.textContent.replace(/\s+/g, ' ');
  const show = (props = {}) => act(() => { render(<Collocations {...props} />, root); });

  it('lists collocations grouped by head word, with level tabs, pattern chips and a start button', async () => {
    await show();
    await until(() => text().includes('make a decision'));
    expect(root.querySelector('h1').textContent).toBe('Коллокации');
    const tabs = [...root.querySelectorAll('[role="tab"]')].map((t) => t.textContent);
    expect(tabs[0]).toContain('Все');
    expect(tabs.some((t) => t.startsWith('B1') && t.includes('2'))).toBe(true);
    expect(root.querySelectorAll('.colloc-head')).toHaveLength(3);
    expect(root.querySelector('.colloc-head a').getAttribute('href')).toContain('/word/A2%3Adecision');
    // translations are hidden behind a reveal button
    expect(text()).not.toContain('рус make-a-decision');
    expect(root.querySelector('.tr__reveal')).toBeTruthy();
    expect(root.querySelector('a[href="#/learn?collection=colloc"]').textContent).toContain('Учить эту подборку');
    expect([...root.querySelectorAll('.colloc__patterns button')].map((b) => b.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('глагол + существительное')]),
    );
  });

  it('a level group starts /learn for that level; search narrows the list', async () => {
    await show({ params: { group: 'A2' } });
    await until(() => text().includes('heavy rain'));
    expect(root.querySelectorAll('.colloc-row')).toHaveLength(2);
    expect(root.querySelector('a[href="#/learn?collection=colloc&scope=A2"]')).toBeTruthy();
    const input = root.querySelector('input[type="search"], input');
    await act(() => { input.value = 'break'; input.dispatchEvent(new Event('input', { bubbles: true })); });
    await until(() => root.querySelectorAll('.colloc-row').length === 1);
    expect(text()).toContain('take a break');
  });

  it('«Учить» puts the collocation into the queue and shows «В очереди»', async () => {
    await show();
    await until(() => text().includes('heavy rain'));
    const btn = [...root.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Учить «heavy rain»');
    await act(() => btn.click());
    expect(store.getItem('colloc', 'c:heavy-rain').queued).toBeGreaterThan(0);
    await until(() => text().includes('В очереди'));
    const again = [...root.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Убрать «heavy rain» из очереди');
    await act(() => again.click());
    expect(store.getItem('colloc', 'c:heavy-rain').queued).toBeNull();
  });

  it('shows a friendly state when the data file is not published yet, and for an unknown group', async () => {
    configureData({ base: 'http://test.local/data/', fetch: fakeFetch({ 'manifest.json': { version: 't', levels: [], files: { levels: {}, details: {} } } }) });
    clearDataCache();
    await show();
    await until(() => text().includes('Коллокации скоро появятся'));
    expect(root.querySelector('a[href="#/library"]')).toBeTruthy();
    await act(() => { render(null, root); });
    clearDataCache();
    configureData({ base: 'http://test.local/data/', fetch: fakeFetch(FILES) });
    await show({ params: { group: 'zzz' } });
    await until(() => text().includes('Такой подборки нет'));
  });
});
