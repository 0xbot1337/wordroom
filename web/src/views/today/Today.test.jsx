// Render tests for «Сегодня» (jsdom): first run, the daily plan line, continue, done state,
// streak week, forecast and the level dialog.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import * as store from '../../lib/store.js';
import { createStorage } from '../../lib/storage.js';
import { configureData } from '../../lib/data.js';
import { dayKey, addDays } from '../../lib/date.js';
import Today, { workLine } from './Today.jsx';

const NOW = new Date(2026, 11, 8, 10, 0, 0);
const TODAY = dayKey(NOW);
const words = (level, n) => Array.from({ length: n }, (_, i) => ({ id: `${level}:w${i}`, en: `w${i}`, ru: `слово ${i}`, pos: 'noun', ipa: '', lsrc: 'wordroom' }));
const FILES = {
  'manifest.json': { version: 't', levels: ['A1', 'A2'], chunkSize: 200, counts: { A1: 40, A2: 40 }, files: { levels: { A1: 'levels/A1.json', A2: 'levels/A2.json' }, details: {} } },
  'levels/A1.json': { level: 'A1', words: words('A1', 40) },
  'levels/A2.json': { level: 'A2', words: words('A2', 40) },
};
const fakeFetch = (url) => {
  const body = FILES[url.replace('http://test.local/data/', '')];
  return Promise.resolve(body
    ? { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => body }
    : { ok: false, status: 404, headers: { get: () => 'text/plain' }, json: async () => ({}) });
};
const card = (key) => ({ due: new Date(`${key}T09:00:00`).toISOString(), stability: 4, difficulty: 5, elapsed_days: 0, scheduled_days: 2, learning_steps: 0, reps: 2, lapses: 0, state: 2, last_review: new Date(2026, 11, 1).toISOString() });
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
  configureData({ base: 'http://test.local/data/', fetch: fakeFetch });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

const text = () => root.textContent.replace(/\s+/g, ' ');
const show = () => act(() => { render(<Today now={NOW} />, root); });

describe('Today', () => {
  it('states the work in words', () => {
    expect(workLine({ counts: { reviews: 12, fresh: 10 }, minutes: 15 })).toBe('12 повторений и 10 новых слов, около 15 минут');
    expect(workLine({ counts: { reviews: 1, fresh: 0 }, minutes: 0 })).toBe('1 повторение, около 1 минуты');
    expect(workLine({ counts: { reviews: 0, fresh: 0 } })).toBe('');
  });

  it('shows the first-run state with the session and the placement test', async () => {
    await show();
    await until(() => text().includes('10 новых слов'));
    expect(text()).toContain('Первое занятие');
    expect(text()).toContain('10 новых слов, около 13 минут');
    const links = [...root.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toContain('#/learn');
    expect(links).toContain('#/placement');
    expect(links).toEqual(expect.arrayContaining(['#/library', '#/map', '#/listening', '#/phrasal']));
    // no empty streak/forecast cards on the first visit
    expect(root.querySelector('.today-streak')).toBeNull();
    expect(root.querySelector('h1').textContent).toBe('Сегодня');
  });

  it('shows reviews + new words, the goal ring and a review-only link', async () => {
    store.updateItems([
      ['words', 'A1:w0', { status: 'known' }],
      ['words', 'A2:w1', { status: 'review', card: card(TODAY) }],
      ['words', 'A2:w2', { status: 'review', card: card(addDays(TODAY, -2)) }],
      ['words', 'A2:w3', { status: 'review', card: card(addDays(TODAY, 2)) }],
    ]);
    await show();
    await until(() => text().includes('2 повторения и 10 новых слов'));
    expect(text()).toContain('Занятие на сегодня');
    expect(text()).toContain('Начать занятие');
    const ring = root.querySelector('[aria-label="Цель дня"]');
    expect(ring.getAttribute('aria-valuetext')).toBe('0 из 12');
    expect(root.querySelector('a[href="#/review"]').textContent).toContain('Только повторение (2)');
    // forecast: today 2, +2 days 1
    const rows = [...root.querySelectorAll('.today-forecast tbody tr')].map((tr) => tr.lastChild.textContent);
    expect(rows).toEqual(['2', '0', '1', '0', '0', '0', '0']);
    expect(root.querySelectorAll('.today-week li')).toHaveLength(7);
  });

  it('offers «Продолжить» for a started session', async () => {
    store.updateItems([['words', 'A1:w0', { status: 'review', card: card(addDays(TODAY, 1)) }]]);
    store.updateDaily({ ...store.defaultDaily(TODAY), newDone: 3, reviewsDone: 0 });
    await show();
    await until(() => text().includes('Осталось'));
    expect(text()).toContain('Занятие начато');
    expect(text()).toContain('Осталось: 7 новых слов');
    expect(root.querySelector('[aria-label="Цель дня"]').getAttribute('aria-valuetext')).toBe('3 из 10');
  });

  it('shows the done state with «Ещё 10 слов» and the streak', async () => {
    store.updateItems([['words', 'A1:w0', { status: 'review', card: card(addDays(TODAY, 1)) }]]);
    store.updateDaily({ ...store.defaultDaily(TODAY), newDone: 10, reviewsDone: 4, goalMet: true, streak: 3, lastActiveDate: TODAY });
    await show();
    await until(() => text().includes('На завтра запланировано'));
    expect(text()).toContain('План на сегодня выполнен');
    expect(text()).toContain('На завтра запланировано: 1 повторение');
    expect(root.querySelector('a[href="#/learn?n=10"]').textContent).toContain('Ещё 10 слов');
    expect(text()).toContain('3 дня подряд');
    const marks = [...root.querySelectorAll('.today-week li')].map((li) => li.className);
    expect(marks.slice(-3).every((c) => c.includes('today-day--goal'))).toBe(true);
    expect(root.querySelector('[aria-label="Цель дня"]').getAttribute('aria-valuetext')).toBe('Цель дня выполнена');
  });

  it('changes the level in a dialog', async () => {
    store.updateItems([['words', 'A1:w0', { status: 'known' }]]);
    await show();
    await until(() => text().includes('Изучено 1 из 40 слов'));
    const btn = [...root.querySelectorAll('button')].find((b) => b.textContent.includes('Сменить уровень'));
    await act(() => btn.click());
    await until(() => document.querySelector('[role="radiogroup"][aria-label="Уровень"]'));
    const a2 = [...document.querySelectorAll('[role="radio"]')].find((b) => b.textContent.includes('A2'));
    await act(() => a2.click());
    expect(store.settings.value.level).toBe('A2');
    await until(() => text().includes('Элементарный'));
  });
});
