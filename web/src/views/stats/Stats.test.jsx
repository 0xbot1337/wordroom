// Render tests for «Статистика» (jsdom): empty state, tiles, 30/90-day chart with table,
// accuracy by exercise, words by level and the 12-week strip.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import * as store from '../../lib/store.js';
import { createStorage } from '../../lib/storage.js';
import { configureData } from '../../lib/data.js';
import { dayKey, addDays } from '../../lib/date.js';
import Stats, { heatGrid } from './Stats.jsx';
import { reviewsByDay } from '../learn/plan.js';

const NOW = new Date(2026, 11, 8, 10, 0, 0); // Tuesday
const TODAY = dayKey(NOW);
const MANIFEST = { version: 't', levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], chunkSize: 200, counts: { A1: 100, A2: 200, B1: 300, B2: 400, C1: 500, C2: 600 }, files: { levels: {}, details: {} } };
const fakeFetch = (url) => Promise.resolve(url.endsWith('manifest.json')
  ? { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => MANIFEST }
  : { ok: false, status: 404, headers: { get: () => 'text/plain' }, json: async () => ({}) });
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 2000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { if (fn()) return; await tick(10); }
  throw new Error(`condition not met: ${fn}`);
}
const at = (key, i = 0) => new Date(`${key}T12:00:00`).getTime() + i * 1000;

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
const show = () => act(() => { render(<Stats now={NOW} />, root); });

describe('Stats', () => {
  it('invites to the first session when there is nothing yet', async () => {
    await show();
    expect(text()).toContain('Статистика появится после первого занятия');
    expect(root.querySelector('a[href="#/learn"]')).not.toBeNull();
  });

  it('says what to do next', async () => {
    store.mergeReviews([{ k: 'words:A1:b', r: 1, t: at(addDays(TODAY, -1)), mode: 'type', ms: 9000 }]);
    store.updateItems([['words', 'A1:b', { status: 'learning', card: { due: new Date(at(addDays(TODAY, -1))).toISOString(), stability: 1 } }]]);
    await show();
    const links = [...root.querySelectorAll('.stats-next li a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['#/review', '#/coach']);
  });

  it('shows tiles, the daily chart with a table, accuracy, levels and the heat strip', async () => {
    store.mergeReviews([
      { k: 'words:A1:a', r: 3, t: at(TODAY, 1), mode: 'choice', ms: 4000 },
      { k: 'words:A1:b', r: 1, t: at(TODAY, 2), mode: 'type', ms: 9000 },
      { k: 'words:A1:c', r: 3, t: at(addDays(TODAY, -1)), mode: 'choice', ms: 60_000 },
      { k: 'words:A1:d', r: 4, t: at(addDays(TODAY, -50)), mode: 'listen', ms: 30_000 },
    ]);
    store.updateItems([
      ['words', 'A1:a', { status: 'known' }],
      ['words', 'A1:b', { status: 'learning' }],
      ['words', 'B1:c', { status: 'review' }],
      ['phrasal', 'pv-give-up', { status: 'known' }],
    ]);
    await show();
    await until(() => text().includes('из 100'));
    expect(root.querySelector('h1').textContent).toBe('Статистика');
    expect(text()).toContain('Точность');
    expect(text()).toContain('75%');
    expect(text()).toContain('3 из 4 ответов верно');
    expect(text()).toContain('2 дня'); // best run: yesterday + today
    expect(text()).toContain('Время занятий2 мин'); // 4 + 9 + 60 + 30 s = 103 s
    // 30-day chart: 30 bars and a hidden table with 30 rows
    expect(root.querySelectorAll('section[aria-labelledby="stats-days"] .bars__svg rect')).toHaveLength(30);
    expect(root.querySelectorAll('#stats-days ~ * .bars__table tbody tr, section[aria-labelledby="stats-days"] .bars__table tbody tr')).toHaveLength(30);
    expect(text()).toContain('3 повторения за 30 дней');
    // 90 days
    const ninety = [...root.querySelectorAll('[role="radio"]')].find((b) => b.textContent === '90 дней');
    await act(() => ninety.click());
    expect(root.querySelectorAll('section[aria-labelledby="stats-days"] .bars__svg rect')).toHaveLength(90);
    expect(text()).toContain('4 повторения за 90 дней');
    // table view
    const toggle = [...root.querySelectorAll('button')].find((b) => b.textContent.includes('Показать таблицей'));
    await act(() => toggle.click());
    expect(root.querySelector('section[aria-labelledby="stats-days"] .bars__svg')).toBeNull();
    expect(root.querySelector('section[aria-labelledby="stats-days"] .bars__table-wrap')).not.toBeNull();
    // accuracy by exercise
    expect(text()).toContain('Выбор перевода');
    expect(text()).toContain('Ввод слова');
    // levels
    expect(text()).toContain('Знаю 1, учу 1 из 100');
    expect(text()).toContain('Знаю 0, учу 1 из 300');
    expect(text()).toContain('Фразовые глаголы: знаю 1 слово, учу 0');
    // heat strip: today has a cell with a label
    const todayCell = root.querySelector('.heat__cell.is-today');
    expect(todayCell.getAttribute('aria-label')).toContain('2 повторения');
  });

  it('heat grid is 12 Monday-first weeks ending today', () => {
    const by = reviewsByDay([{ r: 3, t: at(TODAY) }, { r: 3, t: at(addDays(TODAY, -3)) }]);
    const g = heatGrid(by, { today: TODAY });
    expect(g).toHaveLength(12);
    expect(g.every((c) => c.length === 7)).toBe(true);
    const last = g[11];
    expect(last[0].key).toBe(addDays(TODAY, -1)); // Monday
    expect(last[1]).toMatchObject({ key: TODAY, n: 1, level: 4 });
    expect(last[2]).toBeNull();
  });
});
