// Unit tests for the planning helpers used by «Сегодня», «Учить»/«Повторение» and «Статистика».
import { describe, it, expect, beforeEach } from 'vitest';
import { configureData } from '../../lib/data.js';
import * as store from '../../lib/store.js';
import { createStorage } from '../../lib/storage.js';
import { dayKey, addDays } from '../../lib/date.js';
import {
  parseLearnQuery, learnQuery, scopeMatcher, isFirstRun, goalOf, reviewsByDay, streakDays, dueForecast,
  levelStats, reviewTotals, dailySeries, longestRun, formatDuration, levelPath, loadLevelRows, buildLearnPlan, todayQueue,
} from './plan.js';

const NOW = new Date(2026, 11, 8, 10, 0, 0);
const TODAY = dayKey(NOW);
const card = (dueKey, stability = 5) => ({
  due: new Date(`${dueKey}T09:00:00`).toISOString(), stability, difficulty: 5, elapsed_days: 0, scheduled_days: 1,
  learning_steps: 0, reps: 2, lapses: 0, state: 2, last_review: new Date(2026, 11, 1).toISOString(),
});
const item = (c, id, status, extra = {}) => ({ ...store.defaultItem(c, id), status, ...extra });
const toMap = (list) => new Map(list.map((it) => [`${it.c}:${it.id}`, it]));

// ---------------------------------------------------------------- fake data files
const words = (level, n) => Array.from({ length: n }, (_, i) => ({ id: `${level}:w${i}`, en: `w${i}${level.toLowerCase()}`, ru: `слово ${i}`, pos: 'noun', ipa: '', lsrc: 'wordroom' }));
const FILES = {
  'manifest.json': {
    version: 't', levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], chunkSize: 200, counts: { A1: 12, A2: 30, B1: 30 },
    files: { levels: { A1: 'levels/A1.json', A2: 'levels/A2.json', B1: 'levels/B1.json' }, details: {}, phrasal: 'phrasal.json', images: 'images.json' },
  },
  'levels/A1.json': { level: 'A1', words: words('A1', 12) },
  'levels/A2.json': { level: 'A2', words: words('A2', 30) },
  'levels/B1.json': { level: 'B1', words: words('B1', 30) },
  'phrasal.json': {
    groups: { particles: { 'p:UP': ['UP', ''], 'p:OFF': ['OFF', ''] }, verbs: {} },
    entries: [
      { id: 'pv-give-up', en: 'give up', ru: 'сдаваться', groups: ['p:UP'] },
      { id: 'pv-pick-up', en: 'pick up', ru: 'подбирать', groups: ['p:UP'] },
      { id: 'pv-take-off', en: 'take off', ru: 'взлетать', groups: ['p:OFF'] },
    ],
    notes: {}, lexicon: {},
  },
  'images.json': {
    decks: [{ id: 'photo:45', title: 'Пары' }], categories: [], comparisons: [], corrections: {},
    entries: [
      { id: 'image:a', en: 'abandon', ru: 'бросать', pos: 'глагол', groups: ['photo:45'], tags: ['Синонимы'] },
      { id: 'image:b', en: 'abide', ru: 'терпеть', pos: 'глагол', groups: ['photo:49'], tags: ['Синонимы'] },
    ],
  },
};
let fetched = [];
function fakeFetch(url) {
  const path = url.replace('http://test.local/data/', '');
  fetched.push(path);
  const body = FILES[path];
  return Promise.resolve(body
    ? { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => body }
    : { ok: false, status: 404, headers: { get: () => 'text/plain' }, json: async () => ({}) });
}

beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  fetched = [];
  configureData({ base: 'http://test.local/data/', fetch: fakeFetch });
});

describe('parseLearnQuery', () => {
  it('reads level, n, collection and scope', () => {
    expect(parseLearnQuery({ level: 'b1', n: '20' })).toEqual({ collection: 'words', level: 'B1', scope: null, n: 20, more: null, scoped: true });
    expect(parseLearnQuery({ collection: 'phrasal', scope: 'p:UP' })).toMatchObject({ collection: 'phrasal', scope: 'p:UP', scoped: true });
    expect(parseLearnQuery({})).toMatchObject({ collection: 'words', level: null, n: null, scoped: false });
  });
  it('ignores bad values and clamps n', () => {
    expect(parseLearnQuery({ level: 'Z9', n: '-3', collection: 'nope', scope: 'all' })).toMatchObject({ level: null, n: null, collection: 'words', scope: null, scoped: false });
    expect(parseLearnQuery({ n: '5000' }).n).toBe(100);
  });
  it('round-trips through learnQuery', () => {
    expect(learnQuery({ collection: 'images', scope: 'category:Синонимы', n: 10 })).toBe('collection=images&scope=category%3A%D0%A1%D0%B8%D0%BD%D0%BE%D0%BD%D0%B8%D0%BC%D1%8B&n=10');
    const q = parseLearnQuery(Object.fromEntries(new URLSearchParams(learnQuery({ level: 'A2', n: 15 }))));
    expect(q).toMatchObject({ level: 'A2', n: 15 });
  });
});

describe('scopeMatcher', () => {
  it('matches groups, decks, categories, kinds and flags', () => {
    expect(scopeMatcher('phrasal', 'p:UP')({ groups: ['p:UP'] })).toBe(true);
    expect(scopeMatcher('phrasal', 'p:UP')({ groups: ['p:OFF'] })).toBe(false);
    expect(scopeMatcher('images', 'category:Синонимы')({ tags: ['Синонимы'] })).toBe(true);
    expect(scopeMatcher('images', 'photo:45')({ groups: ['photo:45'] })).toBe(true);
    expect(scopeMatcher('custom', 'phrasal')({}, { kind: 'phrasal' })).toBe(true);
    expect(scopeMatcher('custom', 'word')({}, { kind: 'phrasal' })).toBe(false);
    expect(scopeMatcher('words', 'B1')({ id: 'B1:x' })).toBe(true);
    expect(scopeMatcher('words', 'favorites')({}, { fav: true })).toBe(true);
    expect(scopeMatcher('words', null)({})).toBe(true);
  });
});

describe('daily numbers', () => {
  it('detects the first visit', () => {
    expect(isFirstRun(new Map(), [], null)).toBe(true);
    expect(isFirstRun(toMap([item('words', 'A1:a', 'known')]), [], null)).toBe(false);
    expect(isFirstRun(new Map(), [{ k: 'words:A1:a', r: 3, t: 1 }], null)).toBe(false);
  });

  it('goal counts done and remaining work', () => {
    const q = { counts: { reviews: 4, fresh: 6 } };
    expect(goalOf({ date: TODAY, newDone: 2, reviewsDone: 3, goalMet: false }, q, TODAY)).toMatchObject({ done: 5, total: 15, left: 10, started: true, met: false });
    expect(goalOf({ date: addDays(TODAY, -1), newDone: 9, reviewsDone: 9 }, q, TODAY)).toMatchObject({ done: 0, total: 10, started: false });
    expect(goalOf({ date: TODAY, newDone: 10, reviewsDone: 5, goalMet: true, lessonDone: true }, { counts: { reviews: 0, fresh: 0 } }, TODAY)).toMatchObject({ met: true, ratio: 1 });
    // Ten reviews outside the lesson keep the streak but do not end the plan of the day.
    expect(goalOf({ date: TODAY, newDone: 0, reviewsDone: 10, goalMet: true }, q, TODAY)).toMatchObject({ met: false, left: 10 });
  });

  it('streak days mark the chain, partial days and empty days', () => {
    const log = [
      ...Array.from({ length: 3 }, (_, i) => ({ k: 'words:x', r: 3, t: new Date(`${addDays(TODAY, -4)}T12:00:00`).getTime() + i })),
      ...Array.from({ length: 12 }, (_, i) => ({ k: 'words:x', r: 3, t: new Date(`${addDays(TODAY, -6)}T12:00:00`).getTime() + i })),
    ];
    const d = { date: TODAY, goalMet: true, streak: 2, lastActiveDate: TODAY };
    const week = streakDays(d, reviewsByDay(log), { today: TODAY });
    expect(week).toHaveLength(7);
    expect(week.map((x) => x.state)).toEqual(['goal', 'none', 'active', 'none', 'none', 'goal', 'goal']);
    expect(week[6].today).toBe(true);
  });

  it('forecasts due reviews over 7 days (overdue counts today)', () => {
    const items = toMap([
      item('words', 'A1:a', 'review', { card: card(addDays(TODAY, -3)) }),
      item('words', 'A1:b', 'review', { card: card(TODAY) }),
      item('words', 'A1:c', 'review', { card: card(addDays(TODAY, 2)) }),
      item('words', 'A1:d', 'review', { card: card(addDays(TODAY, 9)) }),
      item('words', 'A1:e', 'known', { card: card(TODAY) }),
    ]);
    const f = dueForecast(items, { now: NOW });
    expect(f.map((x) => x.n)).toEqual([2, 0, 1, 0, 0, 0, 0]);
    expect(f[0].key).toBe(TODAY);
  });

  it('builds today queue from preloaded rows', () => {
    const items = toMap([item('words', 'A1:w0', 'known'), item('words', 'A1:x', 'review', { card: card(TODAY) })]);
    const rows = words('A1', 12);
    const q = todayQueue({ items, rows, settings: { dailyNew: 5, dailyReviewMax: 150 }, daily: { date: TODAY, newDone: 2, reviewsDone: 0 }, now: NOW });
    expect(q.counts).toMatchObject({ reviews: 1, fresh: 3 });
    expect(q.fresh[0].id).toBe('A1:w1');
  });
});

describe('stats helpers', () => {
  const t = (key, h = 12) => new Date(`${key}T${String(h).padStart(2, '0')}:00:00`).getTime();
  const log = [
    { k: 'words:a', r: 3, t: t(TODAY), mode: 'choice', ms: 5000 },
    { k: 'words:b', r: 1, t: t(TODAY), mode: 'type', ms: 500000 },
    { k: 'words:c', r: 4, t: t(addDays(TODAY, -1)), mode: 'choice', ms: 3000 },
    { k: 'words:d', r: 2, t: t(addDays(TODAY, -40)), mode: 'listen', ms: 1000 },
  ];

  it('counts explicit self ratings as reviews but excludes them from accuracy', () => {
    const cards = [{ mode:'card', r:1, t:t(TODAY) }, { mode:'card', r:4, t:t(TODAY) }];
    expect(reviewTotals(cards)).toMatchObject({n:2,answers:0,pct:null});
    expect(reviewTotals([...cards,...log])).toMatchObject({n:6,answers:4,correct:3,pct:75});
  });

  it('totals, accuracy by mode and capped time', () => {
    const all = reviewTotals(log);
    expect(all).toMatchObject({ n: 4, correct: 3, pct: 75, days: 3 });
    expect(all.ms).toBe(5000 + 120000 + 3000 + 1000);
    expect(all.byMode.choice).toEqual({ n: 2, correct: 2 });
    const recent = reviewTotals(log, { from: new Date(`${addDays(TODAY, -29)}T00:00:00`).getTime() });
    expect(recent.n).toBe(3);
  });

  it('series, longest run and durations', () => {
    const by = reviewsByDay(log);
    const s = dailySeries(by, { today: TODAY, days: 30 });
    expect(s).toHaveLength(30);
    expect(s.at(-1)).toMatchObject({ key: TODAY, n: 2, correct: 1 });
    expect(longestRun(by)).toBe(2);
    expect(formatDuration(0)).toBe('0 мин');
    expect(formatDuration(20_000)).toBe('меньше минуты');
    expect(formatDuration(25 * 60_000)).toBe('25 мин');
    expect(formatDuration(85 * 60_000)).toBe('1 ч 25 мин');
  });

  it('words by level and collection', () => {
    const items = toMap([
      item('words', 'A1:a', 'known'),
      item('words', 'A1:b', 'learning'),
      item('words', 'B1:c', 'review'),
      item('words', 'B1:d', 'new'),
      item('phrasal', 'pv-give-up', 'known'),
    ]);
    const s = levelStats(items, { A1: 100, B1: 200 });
    expect(s.levels.A1).toEqual({ known: 1, learning: 1, total: 100 });
    expect(s.levels.B1).toEqual({ known: 0, learning: 1, total: 200 });
    expect(s.other.phrasal).toEqual({ known: 1, learning: 0 });
  });
});

describe('loaders', () => {
  it('level path walks up from the learner level', () => {
    expect(levelPath('B2')).toEqual(['B2', 'C1', 'C2']);
    expect(levelPath('??')).toEqual(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
  });

  it('spills into the next level when the current one is almost learned', async () => {
    const items = toMap(words('A1', 12).slice(0, 10).map((w) => item('words', w.id, 'known')));
    const { levels, rows } = await loadLevelRows('A1', { items, need: 5 });
    expect(levels).toEqual(['A1', 'A2']);
    expect(rows).toHaveLength(42);
    const one = await loadLevelRows('A1', { items: new Map(), need: 5 });
    expect(one.levels).toEqual(['A1']);
  });

  it('plain learn = due reviews + new words capped by today', async () => {
    const items = toMap([item('words', 'A1:w0', 'known'), item('words', 'B1:w3', 'review', { card: card(TODAY) })]);
    const plan = await buildLearnPlan({ mode: 'learn', query: parseLearnQuery({}), items, settings: { level: 'A1', dailyNew: 5, dailyReviewMax: 150, dailyContent: ['words'] }, daily: { date: TODAY, newDone: 1, reviewsDone: 0 }, now: NOW });
    expect(plan.queue.reviews.map((r) => r.id)).toEqual(['B1:w3']);
    expect(plan.queue.fresh.map((f) => f.id)).toEqual(['A1:w1', 'A1:w2', 'A1:w3', 'A1:w4']);
    expect(plan.sessionMode).toBe('daily');
    expect(plan.goal).toBe(true);
    // the B1 file is warmed so resolving the review does not need search.json
    expect(fetched).toContain('levels/B1.json');
  });

  it.each([10,20,30,40])('review limits each run to %i items',async n=>{
    const items=toMap(words('A1',50).map(w=>item('words',w.id,'review',{card:card(TODAY)})));
    const plan=await buildLearnPlan({mode:'review',query:parseLearnQuery({n:String(n)}),items,settings:{dailyReviewMax:150},now:NOW});
    expect(plan.queue.reviews).toHaveLength(n);
    expect(plan.queue.fresh).toEqual([]);
  });

  it('review = due reviews only', async () => {
    const items = toMap([item('words', 'A1:w0', 'review', { card: card(TODAY) }), item('phrasal', 'pv-give-up', 'review', { card: card(addDays(TODAY, -1)) })]);
    const plan = await buildLearnPlan({ mode: 'review', query: parseLearnQuery({}), items, settings: { level: 'A1' }, now: NOW });
    expect(plan.queue.fresh).toEqual([]);
    expect(plan.queue.reviews).toHaveLength(2);
    expect(plan.sessionMode).toBe('review');
    expect(plan.goal).toBe(false);
  });

  it('?level=B1&n=3 takes new words of that level, ignoring today caps', async () => {
    const plan = await buildLearnPlan({ mode: 'learn', query: parseLearnQuery({ level: 'B1', n: '3' }), items: new Map(), settings: { level: 'A1', dailyNew: 10 }, daily: { date: TODAY, newDone: 10 }, now: NOW });
    expect(plan.queue.fresh.map((f) => f.id)).toEqual(['B1:w0', 'B1:w1', 'B1:w2']);
    expect(plan.sessionMode).toBe('learn');
  });

  it('collection + scope filters new words and reviews', async () => {
    const items = toMap([
      item('phrasal', 'pv-take-off', 'review', { card: card(TODAY) }),
      item('phrasal', 'pv-give-up', 'known'),
      item('words', 'A1:w0', 'review', { card: card(TODAY) }),
    ]);
    const plan = await buildLearnPlan({ mode: 'learn', query: parseLearnQuery({ collection: 'phrasal', scope: 'p:UP' }), items, settings: { dailyNew: 10 }, now: NOW });
    expect(plan.queue.fresh.map((f) => `${f.c}:${f.id}`)).toEqual(['phrasal:pv-pick-up']);
    expect(plan.queue.reviews).toEqual([]);
    const off = await buildLearnPlan({ mode: 'review', query: parseLearnQuery({ collection: 'phrasal', scope: 'p:OFF' }), items, settings: {}, now: NOW });
    expect(off.queue.reviews.map((r) => r.id)).toEqual(['pv-take-off']);
    const deck = await buildLearnPlan({ mode: 'learn', query: parseLearnQuery({ collection: 'images', scope: 'photo:45' }), items: new Map(), settings: {}, now: NOW });
    expect(deck.queue.fresh.map((f) => f.id)).toEqual(['image:a']);
  });

  it('«Ещё 5 минут» plans another portion past today caps: 5 minutes, new items unstudied', async () => {
    const items = toMap([
      ...words('A1', 12).slice(0, 4).map((w) => item('words', w.id, 'review', { card: card(addDays(TODAY, 3)) })),
      item('words', 'A1:w9', 'review', { card: card(TODAY) }),
    ]);
    const settings = { level: 'A1', dailyNew: 10, dailyContent: ['words'], dailyMinutes: 15 };
    const plan = await buildLearnPlan({ mode: 'learn', query: parseLearnQuery({ more: '5' }), items, settings, daily: { date: TODAY, newDone: 10, goalMet: true, lessonDone: true }, now: NOW });
    expect(plan.queue.reviews.map((r) => r.id)).toEqual(['A1:w9']); // still due: not done today
    expect(plan.queue.fresh[0].id).toBe('A1:w4');
    expect(plan.queue.fresh.map((f) => f.id)).not.toContain('A1:w9');
    expect(plan.queue.fresh).toHaveLength(6); // (300 s − 10 s) / 45 s
    expect(plan.sessionMode).toBe('learn');
    expect(plan.goal).toBe(false);
  });

  it('the plain lesson of a finished day is empty; the daily lesson mixes the chosen collections', async () => {
    const settings = { level: 'B1', dailyNew: 10, dailyContent: ['words', 'phrasal'], dailyMinutes: 15 };
    const none = await buildLearnPlan({ mode: 'learn', query: parseLearnQuery({}), items: new Map(), settings, daily: { date: TODAY, goalMet: true, lessonDone: true, newDone: 9 }, now: NOW });
    expect(none.empty).toBe(true);
    const plan = await buildLearnPlan({ mode: 'learn', query: parseLearnQuery({}), items: new Map(), settings, now: NOW });
    const by = (c) => plan.queue.fresh.filter((f) => f.c === c).length;
    expect(plan.queue.fresh).toHaveLength(10);
    expect(by('phrasal')).toBeGreaterThan(0); // B1: 50/20 → phrasal verbs are part of the lesson
    expect(by('words')).toBeGreaterThan(by('phrasal'));
    expect(plan.queue.batch).toBe(3);
    expect(plan.estimate.fresh).toBe(10);
  });

  it('runs due reviews when the level file cannot be loaded', async () => {
    const items = toMap([item('words', 'A1:w0', 'review', { card: card(TODAY) })]);
    const settings = { level: 'C2', dailyContent: ['words'] };
    const plan = await buildLearnPlan({ mode: 'learn', query: parseLearnQuery({}), items, settings, now: NOW });
    expect(plan.queue.reviews).toHaveLength(1);
    expect(plan.queue.fresh).toEqual([]);
    expect((await buildLearnPlan({ mode: 'learn', query: parseLearnQuery({}), items: new Map(), settings, now: NOW })).empty).toBe(true);
  });
});
