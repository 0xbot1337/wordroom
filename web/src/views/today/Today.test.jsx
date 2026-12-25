// Render tests for «Сегодня» (jsdom): first run, the daily plan line, continue, done state,
// streak week, forecast and the level dialog.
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
  it('picks the length of the lesson and what to learn; the plan follows', async () => {
    await show();
    await until(() => text().includes('10 новых: 10 слов'));
    expect(root.querySelector('[role="radiogroup"][aria-labelledby="today-minutes-label"] [aria-checked="true"]').textContent).toBe('15');
    const radio = (t) => [...root.querySelectorAll('[role="radiogroup"][aria-labelledby="today-minutes-label"] [role="radio"]')].find((b) => b.textContent === t);
    await act(() => radio('5').click());
    expect(store.settings.value.dailyMinutes).toBe(5);
    await until(() => text().includes('4 новых: 4 слова')); // 180 s / 45 s, two minutes reserved for reading
    expect(text()).not.toContain('Практика по цели'); // the first visit has one thing to do
    await act(()=>store.updateSettings({usePath:false}));
    await until(() => text().includes('6 новых: 6 слов'));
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
    expect(text()).toContain('После слов');
    expect(text()).toContain('Сегодня уже сделано. Можно продолжить.');
    expect(root.querySelector('.today-next a[href="#/exams/ct/a5"]')).toBeTruthy();
    expect(root.querySelector('.today-next a[href="#/path"]')).toBeTruthy();
    delete FILES['manifest.json'].files.exams;
  });

  it('shows the first-run state with the session and the placement test', async () => {
    await show();
    await until(() => text().includes('10 новых: 10 слов'));
    expect(text()).toContain('Первое занятие');
    expect(text()).toContain('8 мин · 10 новых: 10 слов');
    const links = [...root.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toContain('#/learn');
    expect(links).toContain('#/placement');
    // One thing to do on the first day: the rest of the site waits in the menu.
    expect(links).not.toContain('#/listening');
    expect(root.querySelector('.today-next')).toBeNull();
    expect(root.querySelector('.today-plan__more [role="radiogroup"]')).not.toBeNull();
    await act(() => store.updateSettings({ placement: { level: 'A1' }, exam: { id: 'ct', date: null } }));
    expect(root.querySelector('.today-plan a[href="#/placement"]')).toBeNull();
    expect(root.querySelector('a[href="#/listening"]')).not.toBeNull(); // came for an exam: everything is shown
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
    await until(() => text().includes('2 повторения · 10 новых'));
    expect(text()).toContain('Занятие дня');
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
    expect(text()).toContain('Осталось: 5 мин · 7 новых: 7 слов');
    expect(root.querySelector('[aria-label="Цель дня"]').getAttribute('aria-valuetext')).toBe('3 из 10');
  });

  it('shows the done state with «Ещё 5 минут» and the streak', async () => {
    store.updateItems([['words', 'A1:w0', { status: 'review', card: card(addDays(TODAY, 1)) }]]);
    store.updateDaily({ ...store.defaultDaily(TODAY), newDone: 10, reviewsDone: 4, goalMet: true, lessonDone: true, streak: 3, lastActiveDate: TODAY });
    await show();
    await until(() => text().includes('На завтра запланировано'));
    expect(text()).toContain('План на сегодня выполнен');
    expect(text()).toContain('На завтра запланировано: 1 повторение');
    expect(root.querySelector('a[href="#/learn?more=5"]').textContent).toContain('Ещё 5 минут');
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
