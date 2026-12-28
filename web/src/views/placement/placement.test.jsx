// Placement view: full runs in jsdom (intro → yes/no → meaning checks → [collocations] → result → actions).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'preact';

const speech = vi.hoisted(() => ({ available: false }));
vi.mock('../../lib/speech.js', () => ({
  play: vi.fn(async () => true),
  stop: vi.fn(),
  speechAvailable: () => speech.available,
}));

import Placement from './Placement.jsx';
import { createStorage } from '../../lib/storage.js';
import * as store from '../../lib/store.js';
import { configureData } from '../../lib/data.js';
import { __resetRouter, inSession } from '../../lib/router.js';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 6000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return;
    await tick(5);
  }
  throw new Error(`condition not met: ${fn}`);
}

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const mk = (id, en, ru, d, level, extra = {}) => ({
  id, en, level, ru, d, distractors: ['л1', 'л2', 'л3'].map((x) => `${x}-${id}`), ...extra,
});
const L = (n) => String.fromCharCode(97 + n);
const items = [];
for (let b = 0; b < 12; b++) {
  for (let i = 0; i < 30; i++) items.push(mk(`${LEVELS[b >> 1]}:w${b}x${i}`, `w${L(b)}${L(i % 26)}${L(Math.floor(i / 26))}`, `пер${b}x${i}; ещё`, b + (i + 0.5) / 30, LEVELS[b >> 1], { fine: undefined }));
}
const colloc = Array.from({ length: 12 }, (_, i) => mk(`c:make-${i}`, `make thing ${i}`, `делать штуку ${i}`, 5 + (i % 6), 'B1'));
const placement = { items, pseudo: Array.from({ length: 60 }, (_, i) => `blick${i}`), colloc };
const byEn = new Map([...items, ...colloc].map((it) => [it.en, it]));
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

describe('placement view', { timeout: 30000 }, () => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const text = () => root.textContent;
  const button = (label) => [...root.querySelectorAll('button, a')].find((b) => b.textContent.includes(label));
  const headword = () => root.querySelector('.headword')?.textContent;
  const finished = () => Boolean(root.querySelector('.pl-result'));
  const ready = (label) => button(label) && !button(label).disabled && !button(label).getAttribute('aria-busy');

  beforeEach(async () => {
    speech.available = false;
    store.__resetStore({ storage: createStorage({ memory: true }) });
    await store.load();
    __resetRouter();
    window.history.replaceState(null, '', '#/placement');
    configureData({ base: BASE, fetch: mockFetch({ 'manifest.json': manifest, 'placement.x.json': placement }) });
  });
  afterEach(() => render(null, root));

  /** Plays a whole test. knows(item) decides yes/no and the right meaning; lie() answers pseudo-words. */
  async function play(label, { knows, lie = () => false }) {
    await until(() => ready(label));
    button(label).click();
    await until(() => inSession.value === true);
    let steps = 0;
    while (!finished() && steps++ < 200) {
      await until(() => finished() || headword());
      if (finished()) break;
      const en = headword();
      if (text().includes('Знаешь это слово?')) {
        const it = byEn.get(en);
        button((it ? knows(it) : lie()) ? 'Знаю' : 'Не знаю').click();
      } else {
        const it = byEn.get(en);
        const right = it.ru.split(';')[0];
        const options = [...root.querySelectorAll('.option')];
        expect(options).toHaveLength(4);
        (knows(it) ? options.find((o) => o.textContent.includes(right)) : options.find((o) => !o.textContent.includes(right))).click();
      }
      await until(() => finished() || headword() !== en);
    }
    await until(finished);
  }

  it('intro offers both variants and shows previous results', async () => {
    store.updateSettings({ placement: { level: 'B1', vocab: 4000, history: [{ at: Date.now(), variant: 'quick', fine: 'B1+', d: 5.6, size: 4300 }] } });
    render(<Placement query={{}} rng={rngFrom(5)} />, root);
    await until(() => ready('Начать быстрый тест'));
    expect(text()).toContain('Около 3 минут');
    expect(text()).toContain('Около 12–15 минут');
    expect(text()).not.toContain('с точностью');
    expect(text()).toContain('Прошлые результаты');
    expect(text()).toMatch(/≈ 4\s300 слов/);
  });

  it('quick test: recovers the level, stores details and applies the level on request', async () => {
    render(<Placement query={{}} rng={rngFrom(5)} />, root);
    await play('Начать быстрый тест', { knows: (it) => it.d < 6 });
    await until(() => inSession.value === false);
    const h1 = root.querySelector('h1').textContent;
    expect(h1).toMatch(/^Для старта рекомендуем (B1|B2)$/);
    expect(root.querySelectorAll('.pl-bars__row')).toHaveLength(12);
    expect(text()).toContain('Расчётный диапазон');
    expect(text()).toContain('Точность на независимой группе пока не проверена');
    expect(text()).toContain('На слух — нет данных');
    const p = store.settings.value.placement;
    expect(p).toMatchObject({ variant: 'quick' });
    expect(p.bands).toHaveLength(12);
    expect(p.history).toHaveLength(1);
    expect(p.history[0].range).toEqual(p.range);
    expect(['B1+', 'B2']).toContain(p.fine);
    expect(store.settings.value.level).toBe('A1'); // not changed until the learner accepts

    store.updateSettings({ onboardingDone: true });
    button('Выбрать уровень').click();
    expect(store.settings.value.level).toBe(p.level);
    expect(window.location.hash).toBe('#/');
  });

  it('full test: runs the collocation stage for a B1+ learner, keeps history, applies recommendations', async () => {
    render(<Placement query={{}} rng={rngFrom(11)} />, root);
    let sawColloc = false;
    const knows = (it) => {
      if (String(it.id).startsWith('c:')) sawColloc = true;
      return it.d < 7;
    };
    await play('Начать полный тест', { knows });
    expect(sawColloc).toBe(true);
    expect(root.querySelector('h1').textContent).toMatch(/^Для старта рекомендуем (B2|B1)$/);
    expect(text()).toMatch(/Коллокации и фразовые глаголы — верно \d+ из \d+/);
    const first = store.settings.value.placement;
    expect(first.variant).toBe('full');
    const perDay = Number(button('новых слов в день').textContent.match(/\d+/)[0]);
    button('новых слов в день').click();
    expect(store.settings.value.dailyNew).toBe(perDay);
    const words = store.itemsOf('words').length;
    button('Отметить слова ниже уровня как знакомые').click();
    await until(() => text().includes('Отмечено:'));
    expect(store.itemsOf('words').length).toBeGreaterThan(words);

    button('Пройти ещё раз').click();
    await until(() => ready('Начать быстрый тест'));
    await play('Начать быстрый тест', { knows: (it) => it.d < 3 });
    expect(store.settings.value.placement.history).toHaveLength(2);
    expect(store.settings.value.placement.history[0].variant).toBe('quick');
  });

  it('full test with listening: hears words and reports the result', async () => {
    speech.available = true;
    render(<Placement query={{}} rng={rngFrom(21)} />, root);
    await until(() => ready('Начать полный тест'));
    button('Начать полный тест').click();
    let guard = 0;
    while (!finished() && guard++ < 300) {
      await tick(2);
      if (text().includes('Знаешь это слово?')) {
        const it = byEn.get(headword());
        button(it && it.d < 4 ? 'Знаю' : 'Не знаю').click();
      } else if (text().includes('Слушай и выбирай')) {
        const options = [...root.querySelectorAll('.option')];
        options[0].click();
        await tick(260);
      } else if (root.querySelector('.option')) {
        const it = byEn.get(headword());
        const right = it.ru.split(';')[0];
        const options = [...root.querySelectorAll('.option')];
        (it.d < 4 ? options.find((o) => o.textContent.includes(right)) : options[3]).click();
        await tick(260);
      }
    }
    await until(finished);
    expect(text()).toMatch(/На слух — верно \d из \d/);
    expect(text()).toContain('Этот этап на оценку запаса не влияет');
  });

  it('all no keeps the existing plan, progress and last result intact', async () => {
    store.updateSettings({ onboardingDone: true, level: 'B2', dailyNew: 20, placement: { level: 'B1', vocab: 4200 } });
    const before = store.settings.value;
    render(<Placement rng={rngFrom(4)} />, root);
    await play('Начать быстрый тест', { knows: () => false });
    await until(() => !inSession.value);
    expect(text()).toContain('Недостаточно данных');
    expect(text()).toContain('Перевод слов — верно 0 из');
    expect(text()).not.toMatch(/рекомендуем|Расчётный диапазон|новых слов в день|Отметить слова|Выбрать уровень/);
    expect(root.querySelector('.pl-bars')).toBeNull();
    expect(button('Продолжить по своему плану').getAttribute('href')).toBe('#/learn');
    expect(store.settings.value).toBe(before);
    expect(store.itemsOf('words')).toHaveLength(0);
    button('Пройти ещё раз').click();
    await until(() => ready('Начать полный тест'));
    expect(text()).toContain('Прошлый ориентир для старта — B1');
  });

  it('a beginner who honestly knows no words starts with A1 instead of an error', async () => {
    render(<Placement query={{ from: 'onboarding' }} rng={rngFrom(4)} />, root);
    await play('Начать быстрый тест', { knows: () => false });
    await until(() => !inSession.value);
    expect(text()).toContain('Начнём с самых частых слов');
    expect(text()).not.toContain('Недостаточно данных');
    expect(store.settings.value.placement).toBeNull();
    button('Начать с A1').click();
    expect(store.settings.value.level).toBe('A1');
    await until(() => location.hash === '#/onboarding?step=3');
  });

  it('an empty bank exits to a retry instead of a blank session', async () => {
    configureData({ base: BASE, fetch: mockFetch({ 'manifest.json': manifest, 'placement.x.json': { items: [], pseudo: [] } }) });
    render(<Placement />, root);
    await until(() => ready('Начать быстрый тест'));
    button('Начать быстрый тест').click();
    await until(finished);
    expect(text()).toContain('Не хватило разных заданий');
    expect(text()).toContain('Перевод слов — нет данных');
    expect(store.settings.value.placement).toBeNull();
    expect(inSession.value).toBe(false);
  });

  it('warns about pseudo-words', async () => {
    render(<Placement query={{ from: 'onboarding' }} rng={rngFrom(9)} />, root);
    await play('Начать быстрый тест', { knows: () => true, lie: () => true });
    expect(text()).toContain('Недостаточно данных');
    expect(text()).toContain('много выдуманных слов');
    expect(store.settings.value.placement).toBeNull();
    expect(button('Выбрать уровень самому').getAttribute('href')).toBe('#/onboarding?step=2');
  });

  it('asks before leaving a running test', async () => {
    render(<Placement query={{}} rng={rngFrom(3)} />, root);
    await until(() => ready('Начать быстрый тест'));
    button('Начать быстрый тест').click();
    await until(() => text().includes('Знаешь это слово?'));
    root.querySelector('[aria-label="Прервать тест"]').click();
    await until(() => document.body.textContent.includes('Прервать тест?'));
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Прервать').click();
    await until(() => ready('Начать быстрый тест'));
    await until(() => inSession.value === false);
  });

  it('shows a clear error when the test data is missing', async () => {
    configureData({ base: BASE, fetch: mockFetch({ 'manifest.json': { ...manifest, files: { levels: {} } } }) });
    render(<Placement query={{}} />, root);
    await until(() => text().includes('Попробовать ещё раз'));
  });
});
