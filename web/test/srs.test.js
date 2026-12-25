import { describe, it, expect } from 'vitest';
import {
  rate, newCard, previewIntervals, retrievability, isDue, isMature, mapAnswer, applyRating,
  cardFromLegacy, getScheduler, Rating, State, MAX_INTERVAL,
} from '../src/lib/srs.js';

const NOW = new Date(2026, 11, 7, 10, 0, 0); // 7 Dec 2026, 10:00 local
const DAY = 86_400_000;
const days = (card, from = NOW) => Math.round((new Date(card.due) - from) / DAY);

describe('rate', () => {
  it('schedules a new card with Good into review, at least a day later', () => {
    const { card, log } = rate(null, Rating.Good, NOW, { fuzz: false });
    expect(card.state).toBe(State.Review);
    expect(card.reps).toBe(1);
    expect(days(card)).toBeGreaterThanOrEqual(1);
    expect(typeof card.due).toBe('string');
    expect(log.rating).toBe(Rating.Good);
  });

  it('stores plain JSON (ISO strings, numbers)', () => {
    const { card } = rate(newCard(NOW), Rating.Easy, NOW, { fuzz: false });
    expect(JSON.parse(JSON.stringify(card))).toEqual(card);
    expect(card.last_review).toBe(NOW.toISOString());
  });

  it('is deterministic without fuzz', () => {
    const a = rate(null, Rating.Good, NOW, { fuzz: false }).card;
    const b = rate(null, Rating.Good, NOW, { fuzz: false }).card;
    expect(a).toEqual(b);
  });

  it('grows intervals on repeated success and caps them', () => {
    let card = null;
    let at = NOW;
    let last = 0;
    for (let i = 0; i < 12; i++) {
      card = rate(card, Rating.Good, at, { fuzz: false }).card;
      const interval = days(card, at);
      expect(interval).toBeGreaterThanOrEqual(last);
      expect(interval).toBeLessThanOrEqual(MAX_INTERVAL);
      last = interval;
      at = new Date(card.due);
    }
    expect(last).toBeGreaterThan(30);
  });

  it('counts a lapse on Again for a review card', () => {
    let { card } = rate(null, Rating.Good, NOW, { fuzz: false });
    const later = new Date(card.due);
    ({ card } = rate(card, Rating.Again, later, { fuzz: false }));
    expect(card.lapses).toBe(1);
    expect(days(card, later)).toBeLessThanOrEqual(1);
  });

  it('rejects invalid ratings', () => {
    expect(() => rate(null, 0, NOW)).toThrow(RangeError);
    expect(() => rate(null, 5, NOW)).toThrow(RangeError);
  });

  it('orders preview intervals Again ≤ Hard ≤ Good ≤ Easy', () => {
    const { card } = rate(null, Rating.Good, NOW, { fuzz: false });
    const p = previewIntervals(card, new Date(card.due));
    expect(p[1]).toBeLessThanOrEqual(p[2]);
    expect(p[2]).toBeLessThanOrEqual(p[3]);
    expect(p[3]).toBeLessThanOrEqual(p[4]);
  });

  it('clamps retention to 0.70–0.97', () => {
    expect(getScheduler(0.5)).toBe(getScheduler(0.7));
    expect(getScheduler(0.99)).toBe(getScheduler(0.97));
  });
});

describe('retrievability / isDue / isMature', () => {
  it('is 0 for new cards and falls over time', () => {
    expect(retrievability(null, NOW)).toBe(0);
    expect(retrievability(newCard(NOW), NOW)).toBe(0);
    const { card } = rate(null, Rating.Good, NOW, { fuzz: false });
    const soon = retrievability(card, new Date(NOW.getTime() + DAY));
    const late = retrievability(card, new Date(NOW.getTime() + 60 * DAY));
    expect(soon).toBeGreaterThan(late);
    expect(soon).toBeLessThanOrEqual(1);
    expect(late).toBeGreaterThan(0);
  });

  it('is due when the due date is today or earlier (local day)', () => {
    const card = (due) => ({ ...newCard(NOW), state: State.Review, due: due.toISOString() });
    const lateToday = new Date(2026, 11, 7, 23, 30);
    const tomorrow = new Date(2026, 11, 8, 0, 30);
    expect(isDue({ status: 'review', card: card(new Date(2026, 11, 1)) }, NOW)).toBe(true);
    expect(isDue({ status: 'review', card: card(lateToday) }, NOW)).toBe(true);
    expect(isDue({ status: 'learning', card: card(lateToday) }, NOW)).toBe(true);
    expect(isDue({ status: 'review', card: card(tomorrow) }, NOW)).toBe(false);
    expect(isDue({ status: 'known', card: card(lateToday) }, NOW)).toBe(false);
    expect(isDue({ status: 'paused', card: card(lateToday) }, NOW)).toBe(false);
    expect(isDue({ status: 'new', card: null }, NOW)).toBe(false);
  });

  it('calls a card mature after 21 days of stability', () => {
    expect(isMature({ stability: 22 })).toBe(true);
    expect(isMature({ stability: 21 })).toBe(false);
    expect(isMature(null)).toBe(false);
  });
});

describe('mapAnswer', () => {
  const mature = { stability: 40 };
  it('maps exercise results to ratings', () => {
    expect(mapAnswer({ correct: false })).toBe(Rating.Again);
    expect(mapAnswer({ correct: true, hinted: true })).toBe(Rating.Hard);
    expect(mapAnswer({ correct: true, retried: true, card: mature, ms: 1000 })).toBe(Rating.Hard);
    expect(mapAnswer({ correct: true, ms: 1000 })).toBe(Rating.Good);
    expect(mapAnswer({ correct: true, ms: 1000, card: mature, typed: true })).toBe(Rating.Easy);
    expect(mapAnswer({ correct: true, ms: 1000, card: mature })).toBe(Rating.Good); // one of four options
    expect(mapAnswer({ correct: true, ms: 6000, card: mature, typed: true })).toBe(Rating.Good);
  });
});

describe('applyRating', () => {
  it('sets status learning after Again, review otherwise, and firstSeen once', () => {
    const a = applyRating({ status: 'new', card: null }, Rating.Again, NOW).patch;
    expect(a.status).toBe('learning');
    expect(a.firstSeen).toBe('2026-12-07');
    const g = applyRating({ status: 'learning', card: a.card, firstSeen: '2026-12-01' }, Rating.Good, NOW).patch;
    expect(g.status).toBe('review');
    expect(g.firstSeen).toBe('2026-12-01');
  });

  it('flags leeches (6 lapses) as hard', () => {
    const card = cardFromLegacy({ successes: 4, interval: 10, lapses: 5, due: '2026-12-07' }, '2026-12-07');
    const { patch } = applyRating({ status: 'review', card, hard: false }, Rating.Again, NOW);
    expect(patch.card.lapses).toBe(6);
    expect(patch).toMatchObject({ hard: true, hardAuto: true });
    // The flag goes away when the word holds for more than three weeks; one set by hand stays.
    const strong = { ...patch.card, state: 2, stability: 40, last_review: '2026-11-07T09:00:00.000Z', due: '2026-12-07T00:00:00.000Z' };
    expect(applyRating({ ...patch, card: strong }, Rating.Good, NOW).patch).toMatchObject({ hard: false, hardAuto: false });
    expect(applyRating({ status: 'review', hard: true, hardAuto: false, card: strong }, Rating.Good, NOW).patch.hard).toBe(true);
    // A flag without the mark: automatic when the lapses or the old site's mistakes explain it, otherwise by hand.
    const calm = { ...strong, lapses: 1 };
    expect(applyRating({ status: 'review', hard: true, card: strong }, Rating.Good, NOW).patch).toMatchObject({ hard: false, hardAuto: false });
    expect(applyRating({ status: 'review', hard: true, legacy: { mistakes: 2 }, card: calm }, Rating.Good, NOW).patch.hard).toBe(false);
    expect(applyRating({ status: 'review', hard: true, card: calm }, Rating.Good, NOW).patch.hard).toBe(true);
  });
});

describe('cardFromLegacy', () => {
  it('maps the old memory record to a review card', () => {
    const card = cardFromLegacy({ successes: 3, interval: 7, lapses: 1, lastReview: '2026-11-28', due: '2026-12-05' }, '2026-12-07');
    expect(card.state).toBe(State.Review);
    expect(card.stability).toBe(7);
    expect(card.reps).toBe(3);
    expect(card.lapses).toBe(1);
    expect(card.scheduled_days).toBe(7);
    expect(new Date(card.due).getTime()).toBe(new Date(2026, 11, 5).getTime());
    expect(card.last_review).not.toBeNull();
    expect(isDue({ status: 'review', card }, NOW)).toBe(true);
  });

  it('uses Learning for words never answered correctly, and a minimum stability', () => {
    const card = cardFromLegacy({ successes: 0, interval: 0, due: null }, '2026-12-07');
    expect(card.state).toBe(State.Learning);
    expect(card.stability).toBe(0.5);
    expect(new Date(card.due).getTime()).toBe(new Date(2026, 11, 7).getTime());
  });

  it('produces cards ts-fsrs can review', () => {
    const card = cardFromLegacy({ successes: 2, interval: 3, lapses: 0, lastReview: '2026-12-01', due: '2026-12-04' }, '2026-12-07');
    const next = rate(card, Rating.Good, NOW, { fuzz: false }).card;
    expect(new Date(next.due).getTime()).toBeGreaterThan(NOW.getTime());
    expect(next.reps).toBe(3);
  });
});
