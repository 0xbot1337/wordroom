// Onboarding: guard rule, sample words, and the three steps rendered in jsdom.
import { GOALS as ROUTE_GOALS } from '../../lib/route.js';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render } from 'preact';
import { GERMAN_HUBS } from '../../shell/nav.js';
import guard from './guard.js';
import { sampleWords, goalMinutes, GOALS } from './samples.js';
import Onboarding from './Onboarding.jsx';
import { createStorage } from '../../lib/storage.js';
import * as store from '../../lib/store.js';
import { configureData } from '../../lib/data.js';
import { __resetRouter } from '../../lib/router.js';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return;
    await tick(10);
  }
  throw new Error(`condition not met: ${fn}`);
}

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const placement = {
  items: LEVELS.flatMap((level) => Array.from({ length: 12 }, (_, i) => ({
    id: `${level}:${level.toLowerCase()}word${'abcdefghijkl'[i]}`, en: `${level.toLowerCase().replace(/\d/, '')}word${'abcdefghijkl'[i]}`, level, rank: i + 1, ru: `слово ${i}`, distractors: ['а', 'б', 'в'],
  }))),
  pseudo: ['blick'],
};
const manifest = {
  version: 't', levels: LEVELS,
  levelNames: { A1: 'Начальный', A2: 'Элементарный', B1: 'Средний', B2: 'Выше среднего', C1: 'Продвинутый', C2: 'Профессиональный' },
  counts: { A1: 1000, A2: 1200, B1: 2400, B2: 3500, C1: 3400, C2: 9200, total: 20801, phrasal: 297, images: 1771, graphEdges: 57764 },
  files: { placement: 'placement.x.json', levels: {} },
};
const BASE = 'http://test/data/';
function mockFetch(files) {
  return async (url) => {
    const path = url.slice(BASE.length);
    if (!(path in files)) return { status: 404, ok: false, headers: { get: () => 'application/json' }, json: async () => ({}) };
    return { status: 200, ok: true, headers: { get: () => 'application/json' }, json: async () => files[path] };
  };
}

describe('onboarding guard', () => {
  const route = (path) => ({ path, name: path, params: {}, query: {} });
  it('sends a new learner to onboarding', () => {
    expect(guard({ route: route('/'), settings: { onboardingDone: false }, progress: new Map(), firstRun: true })).toBe('/onboarding');
    expect(guard({ route: route('/library'), settings: { onboardingDone: false }, progress: new Map() })).toBe('/onboarding');
  });
  it('leaves open pages alone', () => {
    for (const p of ['/onboarding', '/placement', '/sources', '/account', '/reset', '/verify']) {
      expect(guard({ route: route(p), settings: {}, progress: new Map() })).toBeNull();
    }
  });
  it('never redirects after onboarding or with existing progress', () => {
    expect(guard({ route: route('/'), settings: { onboardingDone: true }, progress: new Map() })).toBeNull();
    // the German course has no onboarding of its own: its menu must lead everywhere
    for (const { path } of GERMAN_HUBS.flatMap((h) => [h, ...h.items])) {
      expect([path, guard({ route: route(path.split('?')[0]), settings: { course: 'de' }, progress: new Map() })]).toEqual([path, null]);
    }
    const p = new Map([['words:A1:you', { c: 'words', id: 'A1:you', status: 'known' }]]);
    expect(guard({ route: route('/'), settings: { onboardingDone: false, migratedFromV1: true }, progress: p })).toBeNull();
    expect(guard({})).toBeNull();
  });
});

describe('onboarding helpers', () => {
  it('picks three plain example words per level', () => {
    const s = sampleWords(placement);
    for (const l of LEVELS) {
      expect(s[l]).toHaveLength(3);
      expect(new Set(s[l]).size).toBe(3);
    }
    expect(sampleWords(null).A1).toEqual([]);
  });
  it('estimates minutes per goal', () => {
    expect(GOALS).toEqual([5, 10, 15, 20]);
    expect(GOALS.map(goalMinutes)).toEqual([7, 13, 19, 25]);
  });
});

describe('onboarding view', () => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const text = () => root.textContent;
  const button = (label) => [...root.querySelectorAll('button, a')].find((b) => b.textContent.includes(label));

  beforeEach(async () => {
    store.__resetStore({ storage: createStorage({ memory: true }) });
    await store.load();
    __resetRouter();
    window.history.replaceState(null, '', '#/onboarding');
    configureData({ base: BASE, fetch: mockFetch({ 'manifest.json': manifest, 'placement.x.json': placement }) });
  });
  afterEach(() => render(null, root));

  it('step 1 shows what is inside with counts from the manifest', async () => {
    render(<Onboarding query={{}} />, root);
    await until(() => text().includes('фразовых глаголов'));
    expect(root.querySelector('h1').textContent).toContain('Wordroom');
    expect(text()).toContain('Шаг 1 из 3');
    expect(text()).toMatch(/20\s801 слово от A1 до C2/);
    expect(text()).toMatch(/297 фразовых глаголов/);
    button('Дальше').click();
    await until(() => window.location.hash === '#/onboarding?step=2');
  });

  it('step 2 lets the learner choose a level with sample words', async () => {
    render(<Onboarding query={{ step: '2' }} />, root);
    await until(() => text().includes('С какого уровня'));
    expect(button('Пройти тест уровня (3–15 минут)')).toBeTruthy();
    button('Выбрать уровень самому').click();
    await until(() => root.querySelectorAll('[role="radio"]').length === 6);
    const b1 = root.querySelector('[data-level="B1"]');
    expect(b1.textContent).toContain('Средний');
    await until(() => b1.querySelectorAll('.ob-level__word').length === 3);
    b1.click();
    await until(() => b1.getAttribute('aria-checked') === 'true');
    button('Дальше: уровень B1').click();
    expect(store.settings.value.level).toBe('B1');
    expect(window.location.hash).toBe('#/onboarding?step=3');
  });

  it('step 2 opens the placement test', async () => {
    render(<Onboarding query={{ step: '2' }} />, root);
    await until(() => button('Пройти тест уровня'));
    button('Пройти тест уровня').click();
    expect(window.location.hash).toBe('#/placement?from=onboarding');
  });

  it('accepts no personal goal and keeps a zero production share', async () => {
    store.updateSettings({ level: 'A2', goal: null });
    render(<Onboarding query={{ step: '3' }} />, root);
    await until(() => root.querySelector('[data-target="auto"]'));
    const slider = root.querySelector('input[type="range"]');
    slider.value = '0';
    slider.dispatchEvent(new Event('input',{bubbles:true}));
    await until(() => text().includes('· 0%'));
    button('Начать учиться').click();
    expect(store.settings.value).toMatchObject({goal:'auto', activeShare:0, onboardingDone:true});
  });

  it('step 3 saves the goal and finishes onboarding', async () => {
    store.updateSettings({ level: 'B2' });
    render(<Onboarding query={{ step: '3' }} />, root);
    await until(() => root.querySelectorAll('[data-target]').length === ROUTE_GOALS.length);
    expect(text()).toContain('Начнём с уровня B2');
    const goal = root.querySelector('[data-target="travel"]');
    goal.click();
    await until(() => goal.getAttribute('aria-checked') === 'true');
    button('Начать учиться').click();
    expect(store.settings.value).toMatchObject({ onboardingDone: true, level: 'B2', goal: 'travel', minutes: 20 });
    expect(window.location.hash).toBe('#/');
  });

  it('skip marks onboarding as done', async () => {
    render(<Onboarding query={{}} />, root);
    await until(() => button('Пропустить'));
    button('Пропустить').click();
    expect(store.settings.value.onboardingDone).toBe(true);
  });
});
