// Render tests for «Сегодня» (jsdom): first run, the daily plan line, continue, done state,
// streak week and the level dialog.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import * as store from '../../lib/store.js';
import { createStorage } from '../../lib/storage.js';
import { configureData } from '../../lib/data.js';
import { dayKey, addDays } from '../../lib/date.js';
import Today from './Today.jsx';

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
  it('sets how many words and reviews and what to learn; the plan follows', async () => {
    await show();
    await until(() => text().includes('10 новых: 10 слов'));
    const box = (label) => [...root.querySelectorAll('.count')].find((el) => el.textContent.startsWith(label));
    const button = (label, end) => box(label).querySelector(`[aria-label$="${end}"]`);
    expect([box('Новых слов'), box('Повторений')].map((b) => b.querySelector('input').value)).toEqual(['10', '50']);
    await act(() => button('Новых слов', 'меньше').click());
    expect(store.settings.value.dailyNew).toBe(5);
    await until(() => text().includes('5 новых: 5 слов'));
    await act(() => button('Повторений', 'больше').click());
    expect(store.settings.value.dailyReviews).toBe(75);
    expect(text()).not.toContain('Практика по цели'); // the first visit has one thing to do
    await act(() => store.updateSettings({ usePath: false, dailyNew: 35 }));
    await until(() => text().includes('35 новых: 35 слов')); // exactly the number, with practice or without it
    const chip = (t) => [...root.querySelectorAll('.today-pick__chips button')].find((b) => b.textContent === t);
    expect(chip('Всё вместе').getAttribute('aria-pressed')).toBe('true');
    await act(() => chip('Слова').click());
    expect(store.settings.value.dailyContent).toEqual(['words']);
    expect(chip('Всё вместе').getAttribute('aria-pressed')).toBe('false');
    expect(chip('Слова').getAttribute('aria-pressed')).toBe('true');
    await act(() => chip('Всё вместе').click());
    expect(store.settings.value.dailyContent).toEqual(['words', 'phrasal', 'colloc']);
  });

  it('lists what to do after the words: practice by goal and the exam', async () => {
    store.updateDaily({ ...store.defaultDaily(TODAY), newDone: 3, exam: 1, date: dayKey() });
    FILES['manifest.json'].files.exams = 'exams.json';
    FILES['exams.json'] = { exams: [{ id: 'ct', short: 'ЦТ', title: 'ЦТ и ЦЭ', topics: [{ id: 'a5', tasks: 'A5', title: 'Артикли', sets: [{ id: 's' }] }], tests: [] }] };
    store.updateSettings({ exam: { id: 'ct', date: null } });
    await show();
    await until(() => text().includes('A5: Артикли'));
    const exam = root.querySelector('.route-steps a[href="#/exams/ct/a5"]');
    expect(exam.closest('li').className).toContain('is-done');
    expect(root.querySelector('.route-steps a[href="#/learn"]')).toBeTruthy();
    expect(root.querySelector('a[href="#/quick"]')).toBeTruthy();
    delete FILES['manifest.json'].files.exams;
  });

  it('shows the first-run state with the session and the placement test', async () => {
    await show();
    await until(() => text().includes('10 новых: 10 слов'));
    expect(text()).toContain('Первое занятие');
    expect(text()).toContain('10 новых: 10 слов · около 8 мин');
    const links = [...root.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toContain('#/learn');
    expect(links).toContain('#/placement');
    // One thing to do on the first day: the rest of the site waits in the menu.
    expect(root.querySelector('.route-card')).toBeNull();
    expect(root.querySelector('.today-plan__more .count')).not.toBeNull();
    await act(() => store.updateSettings({ placement: { level: 'A1' }, exam: { id: 'ct', date: null } }));
    expect(root.querySelector('.today-plan a[href="#/placement"]')).toBeNull();
    await until(() => root.querySelector('.route-card')); // came for an exam or grammar: the route is shown
    // no empty streak card on the first visit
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
    await until(() => text().includes('10 новых: 10 слов · 2 повторения'));
    expect(text()).toContain('Слова на сегодня');
    expect(text()).toContain('Начать занятие');
    const ring = root.querySelector('[aria-label="Цель дня"]');
    expect(ring.getAttribute('aria-valuetext')).toBe('0 из 12');
    expect(root.querySelector('a[href="#/review?n=2"]').textContent).toContain('Только повторение');
    expect(root.querySelectorAll('.today-week li')).toHaveLength(7);
  });

  it('offers «Продолжить» for a started session', async () => {
    store.updateItems([['words', 'A1:w0', { status: 'review', card: card(addDays(TODAY, 1)) }]]);
    store.updateDaily({ ...store.defaultDaily(TODAY), newDone: 3, reviewsDone: 0 });
    await show();
    await until(() => text().includes('Осталось'));
    expect(text()).toContain('Занятие начато');
    expect(text()).toContain('Осталось: 7 новых: 7 слов · около 5 мин');
    expect(root.querySelector('[aria-label="Цель дня"]').getAttribute('aria-valuetext')).toBe('3 из 10');
  });

  it('shows the done state with «Ещё 5 слов» and the streak', async () => {
    store.updateItems([['words', 'A1:w0', { status: 'review', card: card(addDays(TODAY, 1)) }]]);
    store.updateDaily({ ...store.defaultDaily(TODAY), newDone: 10, reviewsDone: 4, goalMet: true, lessonDone: true, streak: 3, lastActiveDate: TODAY });
    await show();
    await until(() => text().includes('На завтра запланировано'));
    expect(text()).toContain('План на сегодня выполнен');
    expect(text()).toContain('На завтра запланировано: 1 повторение');
    expect(root.querySelector('a[href="#/learn?more=5"]').textContent).toContain('Ещё 5 слов');
    expect(text()).toContain('3 дня подряд');
    const marks = [...root.querySelectorAll('.today-week li')].map((li) => li.className);
    expect(marks.slice(-3).every((c) => c.includes('today-day--goal'))).toBe(true);
    expect(root.querySelector('[aria-label="Цель дня"]').getAttribute('aria-valuetext')).toBe('Цель дня выполнена');
  });

  it('changes the level in a dialog', async () => {
    store.updateItems([['words', 'A1:w0', { status: 'known' }]]);
    await show();
    await act(() => root.querySelector('.today-level').click());
    await until(() => document.querySelector('[role="radiogroup"][aria-label="Уровень"]'));
    await until(() => document.body.textContent.includes('A1: изучено 1 из 40 слов'));
    const a2 = [...document.querySelectorAll('[role="radio"]')].find((b) => b.textContent.includes('A2'));
    await act(() => a2.click());
    expect(store.settings.value.level).toBe('A2');
    await until(() => text().includes('Элементарный'));
  });

  const overdue = (n) => store.updateItems(Array.from({ length: n }, (_, i) => ['words', `A1:w${i}`, () => ({ status: 'review', card: card(addDays(TODAY, -3)) })]));
  it('a big backlog is told about, the page stays whole', async () => {
    overdue(40);
    store.updateSettings({ dailyReviews: 10, dailyNew: 5 });
    await show();
    await until(() => text().includes('Накопилось'));
    expect(text()).toContain('Накопилось 40 повторений. Сегодня самые забытые, остальное разойдётся примерно за 4 занятия.');
  });
  it('numbers set to 0 are named as the reason', async () => {
    overdue(3);
    store.updateSettings({ dailyReviews: 0, dailyNew: 0 });
    await show();
    await until(() => text().includes('Сейчас учить нечего'));
    expect(text()).toContain('Накопилось к повторению: 3 слова. В плане 0 повторений, прибавь их ниже.');
    await act(() => { store.updateSettings({ dailyReviews: 50 }); });
    await until(() => text().includes('3 повторения'));
  });
});
