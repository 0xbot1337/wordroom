import { describe, it, expect } from 'vitest';
import {
  buildDailyQueue, createSession, answer, current, isFinished, progressOf, summaryOf,
  chooseExercise, spaceOut, insertAt, seededRng, estimateMinutes, NEW_STEPS,
} from '../src/lib/session.js';
import { rate, Rating } from '../src/lib/srs.js';

const NOW = new Date(2026, 11, 7, 9, 0, 0);
const DAY = 86_400_000;

function reviewItem(id, { daysAgo = 10, overdue = 1, status = 'review' } = {}) {
  const start = new Date(NOW.getTime() - daysAgo * DAY);
  const { card } = rate(null, Rating.Good, start, { fuzz: false });
  card.due = new Date(NOW.getTime() - overdue * DAY).toISOString();
  return { c: 'words', id, status, card, hard: false, fav: false };
}

const words = (ids) => ids.map((id) => ({ id, en: id.split(':')[1], ru: '—' }));

describe('buildDailyQueue', () => {
  const items = new Map([
    ['words:A1:due1', reviewItem('A1:due1', { daysAgo: 3, overdue: 1 })],
    ['words:A1:due2', reviewItem('A1:due2', { daysAgo: 40, overdue: 30 })],
    ['words:A1:later', { ...reviewItem('A1:later'), card: { ...reviewItem('A1:later').card, due: new Date(NOW.getTime() + 3 * DAY).toISOString() } }],
    ['words:A1:known', { ...reviewItem('A1:known'), status: 'known' }],
    ['words:A1:learning', reviewItem('A1:learning', { status: 'learning', overdue: 0 })],
    ['words:A1:paused', { c: 'words', id: 'A1:paused', status: 'paused', card: null }],
    ['words:A1:fresh-touched', { c: 'words', id: 'A1:fresh-touched', status: 'new', card: null, fav: true }],
  ]);
  const level = words(['A1:due1', 'A1:known', 'A1:n1', 'A1:paused', 'A1:fresh-touched', 'A1:n2', 'A1:n3', 'A1:n4']);

  it('collects due reviews, lowest retrievability first', () => {
    const q = buildDailyQueue({ items, levelWords: level, settings: { dailyNew: 10 }, now: NOW });
    const ids = q.reviews.map((r) => r.id);
    expect(new Set(ids)).toEqual(new Set(['A1:due1', 'A1:due2', 'A1:learning']));
    for (let i = 1; i < q.reviews.length; i++) expect(q.reviews[i - 1].r).toBeLessThanOrEqual(q.reviews[i].r);
    expect(q.reviews.map((r) => r.id)).not.toContain('A1:later');
    expect(q.reviews.map((r) => r.id)).not.toContain('A1:known');
    expect(q.reviews[0].r).toBeLessThanOrEqual(q.reviews[q.reviews.length - 1].r);
    expect(q.counts.due).toBe(3);
  });

  it('takes new words in level order, skipping studied, known and paused ones', () => {
    const q = buildDailyQueue({ items, levelWords: level, settings: { dailyNew: 3 }, now: NOW });
    expect(q.fresh.map((f) => f.id)).toEqual(['A1:n1', 'A1:fresh-touched', 'A1:n2']);
    expect(q.fresh[0].c).toBe('words');
  });

  it('reduces the caps by what was already done today', () => {
    const q = buildDailyQueue({
      items, levelWords: level, settings: { dailyNew: 3, dailyReviewMax: 2 }, now: NOW, done: { newDone: 2, reviewsDone: 1 },
    });
    expect(q.fresh).toHaveLength(1);
    expect(q.reviews).toHaveLength(1);
    expect(q.counts).toEqual({ reviews: 1, fresh: 1, due: 3 });
  });

  it('estimates minutes', () => {
    expect(estimateMinutes(0, 0)).toBe(0);
    expect(estimateMinutes(12, 10)).toBe(15);
    const q = buildDailyQueue({ items, levelWords: level, settings: { dailyNew: 2 }, now: NOW });
    expect(q.minutes).toBe(estimateMinutes(q.counts.reviews, q.counts.fresh));
  });

  it('accepts an iterable of items and other collections', () => {
    const q = buildDailyQueue({ items: [...items.values()], levelWords: [{ id: 'pv-give-up', c: 'phrasal' }], settings: { dailyNew: 5 }, now: NOW });
    expect(q.fresh).toEqual([{ c: 'phrasal', id: 'pv-give-up', word: { id: 'pv-give-up', c: 'phrasal' } }]);
  });
});

describe('session runner', () => {
  const run = (session, results, rng) => {
    const all = [];
    let s = session;
    for (const r of results) {
      const out = answer(s, r, { rng });
      all.push(...out.events);
      s = out.session;
    }
    return { session: s, events: all };
  };

  it('walks a new word through intro → recognition → listening → recall', () => {
    const rng = seededRng(7);
    let s = createSession({ fresh: [{ c: 'words', id: 'A1:cat' }], rng });
    const steps = [];
    const events = [];
    while (!isFinished(s)) {
      steps.push(current(s).step);
      const out = answer(s, { correct: true, ms: 2000 }, { rng });
      events.push(...out.events);
      s = out.session;
    }
    expect(steps).toEqual(NEW_STEPS);
    expect(events[0]).toEqual({ type: 'introduced', c: 'words', id: 'A1:cat' });
    expect(events.at(-1)).toMatchObject({ type: 'learned', c: 'words', id: 'A1:cat', rating: 3, mode: 'type' });
    expect(summaryOf(s).learned).toBe(1);
  });

  it('«Уже знаю» marks the word known and drops it', () => {
    const s0 = createSession({ fresh: [{ c: 'words', id: 'A1:cat' }, { c: 'words', id: 'A1:dog' }], rng: seededRng(1) });
    const { session, events } = answer(s0, { known: true });
    expect(events).toEqual([{ type: 'known', c: 'words', id: 'A1:cat' }]);
    expect(session.queue.every((e) => e.key !== 'words:A1:cat')).toBe(true);
    expect(summaryOf(session).known).toBe(1);
  });

  it('«Уже знаю» brings the next spare word of the same collection, each once', () => {
    let s = createSession({ fresh: [{ c: 'words', id: 'A1:cat' }], spare: [{ c: 'colloc', id: 'x' }, { c: 'words', id: 'A1:dog' }], rng: seededRng(1) });
    s = answer(s, { known: true }).session;
    expect(s.queue.map((e) => [e.key, e.step])).toEqual([['words:A1:dog', 'intro']]);
    s = answer(s, { known: true }).session;
    expect(s.queue.map((e) => e.key)).toEqual(['colloc:x']);
    s = answer(s, { known: true }).session;
    expect(isFinished(s)).toBe(true);
    expect(summaryOf(s).known).toBe(3);
  });

  it('brings a failed step back 3–5 cards later', () => {
    const rng = seededRng(3);
    const fresh = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((x) => ({ c: 'words', id: `A1:${x}` }));
    let s = createSession({ fresh, rng });
    // introduce the first word, then answer until its recognition step comes up and fail it
    const target = current(s).key;
    s = answer(s, { correct: true }, { rng }).session;
    while (!(current(s).key === target && current(s).step === 'recognition')) {
      s = answer(s, { correct: true }, { rng }).session;
    }
    const before = progressOf(s).total;
    s = answer(s, { correct: false }, { rng }).session;
    const pos = s.queue.findIndex((e) => e.key === target);
    expect(pos + 1).toBeGreaterThanOrEqual(3);
    expect(pos + 1).toBeLessThanOrEqual(5);
    expect(s.queue[pos].step).toBe('recognition');
    expect(progressOf(s).total).toBe(before + 1);
  });

  it('rates reviews and re-queues a failed one as unrated relearning', () => {
    const rng = seededRng(11);
    const reviews = ['A1:r1', 'A1:r2', 'A1:r3', 'A1:r4', 'A1:r5'].map((id) => ({ c: 'words', id, item: reviewItem(id) }));
    let s = createSession({ reviews, rng });
    const first = current(s);
    let out = answer(s, { correct: false, ms: 3000 }, { rng });
    expect(out.events).toContainEqual({ type: 'review', c: 'words', id: first.id, rating: 1, mode: expect.any(String), ms: 3000 });
    s = out.session;
    const relearn = s.queue.find((e) => e.key === first.key);
    expect(relearn.relearn).toBe(true);
    const { session, events } = run(s, Array(10).fill({ correct: true, ms: 1500 }), rng);
    const reviewEvents = events.filter((e) => e.type === 'review');
    expect(reviewEvents).toHaveLength(4); // the relearning card is not rated again
    expect(reviewEvents.every((e) => e.rating === 3)).toBe(true);
    expect(isFinished(session)).toBe(true);
    expect(summaryOf(session).reviewed).toBe(5);
    expect(summaryOf(session).mistakes).toBe(1);
  });

  it('uses a self-graded rating when given', () => {
    const s = createSession({ reviews: [{ c: 'words', id: 'A1:x', item: reviewItem('A1:x') }], rng: seededRng(2) });
    const { events } = answer(s, { rating: 2 });
    expect(events.find((e) => e.type === 'review').rating).toBe(2);
  });

  it('never shows the same word twice in a row when something else is left', () => {
    const rng = seededRng(5);
    const fresh = ['a', 'b', 'c'].map((x) => ({ c: 'words', id: `A1:${x}` }));
    let s = createSession({ fresh, rng });
    let prev = null;
    let guard = 0;
    while (!isFinished(s) && guard++ < 100) {
      const cur = current(s);
      const others = s.queue.some((e) => e.key !== prev);
      if (prev && others) expect(cur.key).not.toBe(prev);
      prev = cur.key;
      s = answer(s, { correct: guard % 4 !== 0 }, { rng }).session;
    }
    expect(isFinished(s)).toBe(true);
  });

  it('reports progress', () => {
    const s = createSession({ fresh: [{ c: 'words', id: 'A1:a' }], reviews: [{ c: 'words', id: 'A1:r', item: reviewItem('A1:r') }], rng: seededRng(1) });
    expect(progressOf(s)).toEqual({ done: 0, total: 5, ratio: 0 });
  });
});

describe('helpers', () => {
  it('chooses exercises by stability', () => {
    const rng = seededRng(1);
    for (let i = 0; i < 20; i++) {
      expect(['recognition', 'listening']).toContain(chooseExercise({ card: { stability: 1 }, rng }));
      expect(['recall']).toContain(chooseExercise({ card: { stability: 10 }, hasSentence: false, rng }));
      expect(['recognition', 'recall', 'sentence']).toContain(chooseExercise({ card: { stability: 50 }, hasSentence: true, hasAudio: false, rng }));
    }
    expect(chooseExercise({ card: { stability: 1 }, prev: 'recognition', rng })).toBe('listening');
  });

  it('insertAt puts an entry gap-th from now', () => {
    expect(insertAt([1, 2, 3, 4], 'x', 3)).toEqual([1, 2, 'x', 3, 4]);
    expect(insertAt([1], 'x', 5)).toEqual([1, 'x']);
  });

  it('spaceOut separates neighbours of the same word', () => {
    const q = [{ key: 'a' }, { key: 'a' }, { key: 'b' }];
    expect(spaceOut(q).map((e) => e.key)).toEqual(['a', 'b', 'a']);
    expect(spaceOut([{ key: 'a' }, { key: 'b' }], 'a').map((e) => e.key)).toEqual(['b', 'a']);
  });

  it('seededRng is deterministic', () => {
    const a = seededRng(42);
    const b = seededRng(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});
