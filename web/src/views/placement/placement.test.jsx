// Placement view: a full run in jsdom (intro → yes/no → verification → result → actions).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render } from 'preact';
import Placement from './Placement.jsx';
import { createStorage } from '../../lib/storage.js';
import * as store from '../../lib/store.js';
import { configureData } from '../../lib/data.js';
import { __resetRouter, inSession } from '../../lib/router.js';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 4000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return;
    await tick(10);
  }
  throw new Error(`condition not met: ${fn}`);
}

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const placement = {
  items: LEVELS.flatMap((level) => Array.from({ length: 20 }, (_, i) => ({
    id: `${level}:w${level}${i}`,
    en: `w${level.toLowerCase()}x${i}`,
    level,
    rank: i + 1,
    ru: `перевод-${level}-${i}; ещё`,
    distractors: [`ложь-${level}-${i}-1`, `ложь-${level}-${i}-2`, `ложь-${level}-${i}-3`],
  }))),
  pseudo: Array.from({ length: 30 }, (_, i) => `blick${i}`),
};
const byEn = new Map(placement.items.map((it) => [it.en, it]));
const manifest = {
  version: 't', levels: LEVELS,
  levelNames: { A1: 'Начальный', A2: 'Элементарный', B1: 'Средний', B2: 'Выше среднего', C1: 'Продвинутый', C2: 'Профессиональный' },
  counts: { A1: 1000, A2: 1200, B1: 2400, B2: 3500, C1: 3400, C2: 9200 },
  files: { placement: 'placement.x.json', levels: {} },
};
const BASE = 'http://test/data/';
const mockFetch = (files) => async (url) => {
  const path = url.slice(BASE.length);
  if (!(path in files)) return { status: 404, ok: false, headers: { get: () => 'application/json' }, json: async () => ({}) };
  return { status: 200, ok: true, headers: { get: () => 'application/json' }, json: async () => files[path] };
};
function rngFrom(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe('placement view', { timeout: 20000 }, () => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const text = () => root.textContent;
  const button = (label) => [...root.querySelectorAll('button, a')].find((b) => b.textContent.includes(label));
  const headword = () => root.querySelector('.headword')?.textContent;

  beforeEach(async () => {
    store.__resetStore({ storage: createStorage({ memory: true }) });
    await store.load();
    __resetRouter();
    window.history.replaceState(null, '', '#/placement');
    configureData({ base: BASE, fetch: mockFetch({ 'manifest.json': manifest, 'placement.x.json': placement }) });
  });
  afterEach(() => render(null, root));

  /** Plays the test: knows real words of `known` levels; says «знаю» to pseudo-words when lie(). */
  async function play({ known, lie = () => false, wrongIn = [] }) {
    await until(() => button('Начать тест') && !button('Начать тест').getAttribute('aria-busy'));
    button('Начать тест').click();
    await until(() => text().includes('Знаешь это слово?'));
    await until(() => inSession.value === true);
    let steps = 0;
    while (text().includes('Знаешь это слово?') && steps++ < 100) {
      const en = headword();
      const it = byEn.get(en);
      const yes = it ? known.includes(it.level) : lie();
      button(yes ? 'Знаю' : 'Не знаю').click();
      await until(() => headword() !== en || !text().includes('Знаешь это слово?'));
    }
    steps = 0;
    while (text().includes('Выбери перевод') && steps++ < 30) {
      const en = headword();
      const it = byEn.get(en);
      const right = it.ru.split(';')[0];
      const options = [...root.querySelectorAll('.option')];
      expect(options).toHaveLength(4);
      const target = wrongIn.includes(it.level) ? options.find((o) => !o.textContent.includes(right)) : options.find((o) => o.textContent.includes(right));
      target.click();
      await until(() => headword() !== en || !text().includes('Выбери перевод'), 2000);
    }
    await until(() => text().includes('Твой уровень'));
  }

  it('runs the whole test and shows the result', async () => {
    render(<Placement query={{}} rng={rngFrom(5)} />, root);
    await until(() => text().includes('Около 5 минут'));
    await play({ known: ['A1', 'A2', 'B1'] });
    await until(() => inSession.value === false);
    expect(root.querySelector('h1').textContent).toBe('Твой уровень — B1');
    expect(text()).toContain('Средний');
    expect(text()).toMatch(/≈ 4\s600 слов/);
    expect(root.querySelectorAll('.pl-bars__row')).toHaveLength(6);
    expect(text()).toContain('не проверяли');
    expect(text()).not.toContain('несуществующие слова');
    expect(store.settings.value.placement).toMatchObject({ level: 'B1', vocab: 4600 });
    expect(store.settings.value.level).toBe('A1'); // not changed until the learner accepts

    button('Отметить слова ниже уровня как знакомые').click();
    const known = store.itemsOf('words').filter((i) => i.status === 'known');
    expect(known).toHaveLength(6);
    expect(known.every((i) => /^A[12]:/.test(i.id))).toBe(true);
    await until(() => text().includes('Отмечено: 6 слов'));

    store.updateSettings({ onboardingDone: true });
    button('Начать с уровня B1').click();
    expect(store.settings.value.level).toBe('B1');
    expect(window.location.hash).toBe('#/');
  });

  it('warns about pseudo-words and lowers the level after wrong translations', async () => {
    render(<Placement query={{ from: 'onboarding' }} rng={rngFrom(9)} />, root);
    await play({ known: LEVELS, lie: () => true, wrongIn: ['B2', 'C1', 'C2'] });
    expect(text()).toContain('Ты отметил несуществующие слова — результат может быть завышен');
    // Every pseudo-word answered «знаю» → fa = 1 → nothing can be credited.
    expect(root.querySelector('h1').textContent).toBe('Твой уровень — A1');
    button('Начать с уровня A1').click();
    expect(window.location.hash).toBe('#/onboarding?step=3');
  });

  it('places by verification accuracy', async () => {
    render(<Placement query={{}} rng={rngFrom(13)} />, root);
    await play({ known: LEVELS, wrongIn: ['C1', 'C2'] });
    expect(root.querySelector('h1').textContent).toBe('Твой уровень — B2');
  });

  it('asks before leaving a running test', async () => {
    render(<Placement query={{}} rng={rngFrom(3)} />, root);
    await until(() => button('Начать тест') && !button('Начать тест').getAttribute('aria-busy'));
    button('Начать тест').click();
    await until(() => text().includes('Знаешь это слово?'));
    root.querySelector('[aria-label="Прервать тест"]').click();
    await until(() => document.body.textContent.includes('Прервать тест?'));
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Прервать').click();
    await until(() => text().includes('Около 5 минут'));
    await until(() => inSession.value === false);
  });

  it('shows a clear error when the test data is missing', async () => {
    configureData({ base: BASE, fetch: mockFetch({ 'manifest.json': { ...manifest, files: { levels: {} } } }) });
    render(<Placement query={{}} />, root);
    await until(() => text().includes('Попробовать ещё раз'));
  });
});
