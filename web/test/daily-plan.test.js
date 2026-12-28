// Unit tests for the daily lesson planner (lib/daily-plan.js) and the batch interleave of lib/session.js.
import { describe, it, expect } from 'vitest';
import {
  planDay, allocate, interleave, timeModel, recentAccuracy, resolveContent, toggleContent, mixWeights, limitsOf, upgradeSettings, DEFAULT_REVIEWS,
  describePlan, freshBreakdown, FALLBACK_REVIEW_MS, FALLBACK_NEW_MS, MIX_BY_LEVEL, NEW_BATCH, EXTRA_NEW, EXTRA_REVIEWS } from '../src/lib/daily-plan.js';
import { mixBatches, createSession } from '../src/lib/session.js';
import { rate, Rating } from '../src/lib/srs.js';

const NOW = new Date(2026, 11, 8, 10, 0, 0);
const DAY = 86_400_000;

function due(c, id, { overdue = 1, status = 'review' } = {}) {
  const { card } = rate(null, Rating.Good, new Date(NOW.getTime() - (overdue + 3) * DAY), { fuzz: false });
  card.due = new Date(NOW.getTime() - overdue * DAY).toISOString();
  return { c, id, status, card, hard: false, fav: false };
}
const cands = (c, n, extra = {}) => Array.from({ length: n }, (_, i) => ({ c, id: `${c}${i}`, ...extra }));
const all = (n = 60) => ({ words: cands('w', n), colloc: cands('c', n), phrasal: cands('p', n) });
const base = { dailyNew: 10, dailyReviews: 50, level: 'B1', dailyContent: ['words', 'phrasal', 'colloc'] };
const log = (n, { ok = true, ms = 8000, t0 = NOW.getTime() - DAY, keys = null } = {}) =>
  Array.from({ length: n }, (_, i) => ({ k: keys ? keys[i % keys.length] : `words:k${i}`, r: ok ? 3 : 1, t: t0 + i * 1000, mode: 'choice', ms }));
const count = (plan, c) => plan.fresh.filter((f) => f.c === c).length;

describe('time model', () => {
  it('falls back to 10 s / 45 s without enough log', () => {
    expect(timeModel([])).toEqual({ reviewMs: FALLBACK_REVIEW_MS, newMs: FALLBACK_NEW_MS });
    expect(timeModel(log(5))).toEqual({ reviewMs: FALLBACK_REVIEW_MS, newMs: FALLBACK_NEW_MS });
  });

  it('uses the learner’s own medians: repeat answers → review, first answers → new item (×3.5)', () => {
    const keys = ['words:a', 'words:b'];
    const rows = [
      ...Array.from({ length: 8 }, (_, i) => ({ k: `words:n${i}`, r: 3, t: 1000 + i, mode: 'type', ms: 10_000 })), // first answers
      ...Array.from({ length: 20 }, (_, i) => ({ k: `words:n${i % 8}`, r: 3, t: 5000 + i, mode: 'choice', ms: 6000 })),
    ];
    expect(keys).toHaveLength(2);
    expect(timeModel(rows)).toEqual({ reviewMs: 6000, newMs: 35_000 });
  });

  it('clamps absurd values', () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({ k: `words:x${i % 10}`, r: 3, t: i, mode: 'card', ms: 500 }));
    expect(timeModel(rows).reviewMs).toBe(3000);
    expect(timeModel(rows).newMs).toBe(25_000);
  });
});

describe('recent accuracy', () => {
  it('counts the last 7 days and needs 20 answers', () => {
    expect(recentAccuracy(log(10), NOW)).toBeNull();
    const rows = [...log(15, { ok: true }), ...log(5, { ok: false })];
    expect(recentAccuracy(rows, NOW)).toBe(0.75);
    expect(recentAccuracy(log(30, { t0: NOW.getTime() - 20 * DAY }), NOW)).toBeNull();
  });
});

describe('settings helpers', () => {
  it('«Всё вместе» is words + phrasal + colloc (and brings own words and images)', () => {
    expect(resolveContent(undefined).all).toBe(true);
    expect(resolveContent(['words', 'phrasal', 'colloc']).set.has('custom')).toBe(true);
    const part = resolveContent(['colloc', 'bogus']);
    expect(part.all).toBe(false);
    expect([...part.set]).toEqual(['colloc']);
  });

  it('toggles chips: from «Всё вместе» to one collection, then add / remove, never empty', () => {
    expect(toggleContent(['words', 'phrasal', 'colloc'], 'colloc')).toEqual(['colloc']);
    expect(toggleContent(['colloc'], 'words')).toEqual(['words', 'colloc']);
    expect(toggleContent(['words', 'colloc'], 'colloc')).toEqual(['words']);
    expect(toggleContent(['words'], 'words')).toEqual(['words', 'phrasal', 'colloc']);
  });

  it('reads two numbers, zero included; an old profile keeps its limit of reviews', () => {
    expect(limitsOf({ dailyNew: 20, dailyReviews: 75 })).toEqual({ fresh: 20, reviews: 75 });
    expect(limitsOf({ dailyNew: 0, dailyReviews: 0 })).toEqual({ fresh: 0, reviews: 0 });
    expect(limitsOf({})).toEqual({ fresh: 10, reviews: 50 });
    expect(limitsOf({ dailyNew: 'x', dailyReviews: -3 })).toEqual({ fresh: 10, reviews: 50 });
    expect(limitsOf({ dailyReviewMax: 80 }).reviews).toBe(80);
    expect(limitsOf({ dailyReviewMax: 150 }).reviews).toBe(50); // the old default nobody chose
  });
});

describe('allocate / interleave', () => {
  it('splits by weight (largest remainder) and sums to the total', () => {
    expect(allocate(10, { words: 50, colloc: 30, phrasal: 20 }, { words: 99, colloc: 99, phrasal: 99 })).toEqual({ words: 5, colloc: 3, phrasal: 2 });
    const a = allocate(7, { words: 75, colloc: 25 }, { words: 99, colloc: 99 });
    expect(a.words + a.colloc).toBe(7);
  });

  it('redistributes what a small collection cannot take, and falls back to zero-weight ones', () => {
    expect(allocate(10, { words: 50, colloc: 30, phrasal: 20 }, { words: 99, colloc: 1, phrasal: 99 })).toEqual({ words: 6, colloc: 1, phrasal: 3 });
    expect(allocate(5, { words: 75, phrasal: 0 }, { words: 2, phrasal: 9 })).toEqual({ words: 2, phrasal: 3 });
    expect(allocate(5, {}, { words: 2 })).toEqual({ words: 2 });
  });

  it('interleaves types evenly', () => {
    const out = interleave({ a: ['a1', 'a2', 'a3', 'a4'], b: ['b1', 'b2'] });
    expect(out).toHaveLength(6);
    expect(out.slice(0, 3).some((x) => x.startsWith('b'))).toBe(true);
    expect(out.slice(3).some((x) => x.startsWith('b'))).toBe(true);
    expect(interleave({ a: [], b: ['b1'] })).toEqual(['b1']);
  });

  it('mix weights follow the level and skip empty collections', () => {
    expect(mixWeights('A1', { words: 5, colloc: 5, phrasal: 5 })).toMatchObject({ words: 75, colloc: 25, phrasal: 0 });
    expect(mixWeights('C1', { colloc: 5 })).toEqual({ colloc: 30 });
    expect(MIX_BY_LEVEL.B2).toEqual({ words: 45, colloc: 30, phrasal: 25 });
  });
});

describe('planDay', () => {
  const plan = (over = {}) => planDay({ items: [], candidates: all(), settings: base, now: NOW, ...over });

  it('takes the level mix: B1 = 50 / 30 / 20 words / colloc / phrasal', () => {
    const p = plan();
    expect(p.fresh).toHaveLength(10);
    expect([count(p, 'words'), count(p, 'colloc'), count(p, 'phrasal')]).toEqual([5, 3, 2]);
    expect(p.estimate.fresh).toBe(10);
    expect(p.estimate.byCollection.words.fresh).toBe(5);
    expect(p.batch).toBe(NEW_BATCH);
  });

  it('A1 has no phrasal verbs while words are left', () => {
    const p = plan({ settings: { ...base, level: 'A1' } });
    expect([count(p, 'words'), count(p, 'colloc'), count(p, 'phrasal')]).toEqual([8, 2, 0]);
  });

  it('gives exactly the chosen number of new words, whatever the pace of the learner', () => {
    for (const n of [0, 5, 20, 35, 60]) {
      expect(plan({ settings: { ...base, dailyNew: n } }).fresh).toHaveLength(n);
      expect(plan({ settings: { ...base, dailyNew: n }, reviewLog: log(60, { ms: 90_000 }) }).fresh).toHaveLength(n);
    }
  });

  it('puts due reviews first, the most forgotten first, up to the chosen number', () => {
    const items = Array.from({ length: 200 }, (_, i) => due('words', `d${i}`, { overdue: 1 + (i % 30) }));
    const p = plan({ items, settings: { ...base, dailyReviews: 40 } });
    expect(p.reviews).toHaveLength(40);
    for (let i = 1; i < p.reviews.length; i++) expect(p.reviews[i - 1].r).toBeLessThanOrEqual(p.reviews[i].r);
    expect(p.estimate.due).toBe(200);
    expect(p.notes).toContain('backlog');
    expect(p.fresh).toHaveLength(10); // a backlog never takes the new words away
    expect(p.minutes).toBe(Math.round((40 * 10 + 10 * 45) / 60));
  });

  it('gives reviews alone when there is nothing new', () => {
    const items = Array.from({ length: 80 }, (_, i) => due('words', `d${i}`));
    const p = planDay({ items, candidates: {}, settings: { ...base, dailyReviews: 60 }, now: NOW });
    expect(p.reviews).toHaveLength(60);
    expect(p.fresh).toHaveLength(0);
  });

  it('tells about many mistakes but keeps the chosen number', () => {
    const good = plan({ reviewLog: log(40, { ok: true }) });
    const bad = plan({ reviewLog: [...log(15, { ok: true }), ...log(25, { ok: false })] });
    expect([good.fresh.length, bad.fresh.length]).toEqual([10, 10]);
    expect(good.notes).not.toContain('accuracy');
    expect(bad.notes).toContain('accuracy');
  });

  it('queued items come first, oldest first, whatever the mix says', () => {
    const items = [
      { c: 'colloc', id: 'c7', status: 'new', queued: 2000 },
      { c: 'words', id: 'w9', status: 'new', queued: 1000 },
      { c: 'phrasal', id: 'p3', status: 'known', queued: 500 }, // known: not new any more
    ];
    const p = plan({ items });
    expect(p.fresh.slice(0, 2).map((f) => `${f.c}:${f.id}`)).toEqual(['words:w9', 'colloc:c7']);
    expect(p.fresh.filter((f) => f.id === 'w9' || f.id === 'c7')).toHaveLength(2); // not picked twice
    expect(p.fresh).toHaveLength(10);
    expect(p.estimate.queued).toBe(2);
  });

  it('limits new items to the chosen content, reviews always come from every collection', () => {
    const items = [due('colloc', 'c1'), due('words', 'w1'), due('custom', 'u1')];
    const only = plan({ items, settings: { ...base, dailyContent: ['colloc'] } });
    expect(only.fresh.every((f) => f.c === 'colloc')).toBe(true);
    expect(only.reviews.map((r) => r.c).sort()).toEqual(['colloc', 'custom', 'words']);
    const every = plan({ items });
    expect(every.reviews.map((r) => r.c).sort()).toEqual(['colloc', 'custom', 'words']);
  });

  it('brings back a word whose first lesson was not finished, before the queue', () => {
    const items = [{ c: 'words', id: 'lost', status: 'learning', card: null }, { c: 'custom', id: 'mine', status: 'new', queued: 5 }];
    expect(plan({ items }).fresh.slice(0, 2).map((f) => f.id)).toEqual(['lost', 'mine']);
  });

  it('redistributes when a collection is empty (no collocation data yet)', () => {
    const p = plan({ candidates: { words: cands('w', 60), phrasal: cands('p', 60) } });
    expect(p.fresh).toHaveLength(10);
    expect(count(p, 'colloc')).toBe(0);
    expect(count(p, 'words') + count(p, 'phrasal')).toBe(10);
    const none = plan({ candidates: {} });
    expect(none.fresh).toEqual([]);
    expect(describePlan(none.estimate)).toBe('');
  });

  it('prefers collocations and phrasal verbs whose head words the learner knows', () => {
    const candidates = {
      colloc: [{ c: 'colloc', id: 'c-a', head: 'B1:alpha' }, { c: 'colloc', id: 'c-b', head: 'B1:beta' }, { c: 'colloc', id: 'c-c', head: 'B1:gamma' }],
      phrasal: [{ c: 'phrasal', id: 'pv-1', headEn: 'Go' }, { c: 'phrasal', id: 'pv-2', headEn: 'look' }],
    };
    const known = { ids: new Set(['B1:gamma']), en: new Set(['look']) };
    const p = planDay({ items: [], candidates, settings: { ...base, dailyNew: 2, dailyContent: ['colloc'] }, now: NOW, known });
    expect(p.fresh.map((f) => f.id)).toEqual(['c-c', 'c-a']);
    const q = planDay({ items: [], candidates, settings: { ...base, dailyNew: 1, dailyContent: ['phrasal'] }, now: NOW, known });
    expect(q.fresh.map((f) => f.id)).toEqual(['pv-2']);
  });

  it('skips items that are already studied; an introduced item without a card comes back', () => {
    const items = [
      { c: 'words', id: 'w0', status: 'known' },
      { c: 'words', id: 'w1', status: 'learning', card: null },
      { c: 'words', id: 'w2', status: 'review', card: due('words', 'w2', { overdue: -3 }).card },
    ];
    const p = planDay({ items, candidates: { words: cands('w', 5) }, settings: { ...base, dailyNew: 5, dailyContent: ['words'] }, now: NOW });
    expect(p.fresh.map((f) => f.id)).toEqual(['w1', 'w3', 'w4']);
  });

  it('today’s work already done shortens the lesson; a finished day is empty; «Ещё 5 слов» ignores both', () => {
    expect(plan({ done: { newDone: 4, reviewsDone: 0 } }).fresh).toHaveLength(6);
    expect(plan({ done: { lessonDone: true, goalMet: true, newDone: 10 } }).fresh).toEqual([]);
    expect(plan({ done: { goalMet: true, reviewsDone: 10 } }).fresh.length).toBeGreaterThan(0); // the streak alone does not end the lesson
    const items = Array.from({ length: 30 }, (_, i) => due('words', `d${i}`));
    expect(plan({ items, settings: { ...base, dailyReviews: 20 }, done: { reviewsDone: 15 } }).reviews).toHaveLength(5);
    const more = plan({ items, done: { lessonDone: true, goalMet: true, newDone: 10 }, extra: true });
    expect([more.fresh.length, more.reviews.length]).toEqual([EXTRA_NEW, EXTRA_REVIEWS]);
  });
});

describe('copy', () => {
  it('«8 новых: 5 слов, 2 коллокации, 1 фразовый глагол · 12 повторений · около 8 мин»', () => {
    const estimate = {
      minutes: 8, reviews: 12, fresh: 8,
      byCollection: { words: { reviews: 12, fresh: 5 }, colloc: { reviews: 0, fresh: 2 }, phrasal: { reviews: 0, fresh: 1 } },
    };
    expect(describePlan(estimate)).toBe('8 новых: 5 слов, 2 коллокации, 1 фразовый глагол · 12 повторений · около 8 мин');
    expect(freshBreakdown(estimate)).toBe('5 слов, 2 коллокации, 1 фразовый глагол');
    expect(describePlan({ minutes: 1, reviews: 3, fresh: 0, byCollection: {} })).toBe('3 повторения · около 1 мин');
    expect(describePlan({ minutes: 1, reviews: 0, fresh: 1, byCollection: { words: { reviews: 0, fresh: 1 } } })).toBe('1 новое: 1 слово · около 1 мин');
  });
});

describe('session batches', () => {
  it('mixBatches: a short warm-up of reviews, then new items in small batches between the rest', () => {
    const r = Array.from({ length: 9 }, (_, i) => `r${i}`);
    const f = Array.from({ length: 6 }, (_, i) => `f${i}`);
    const out = mixBatches(r, f, 3);
    expect(out).toHaveLength(15);
    expect(out.slice(0, 3)).toEqual(['r0', 'r1', 'r2']);
    expect(out.slice(3, 6)).toEqual(['f0', 'f1', 'f2']);
    expect(out.filter((x) => x.startsWith('r'))).toEqual(r); // review order kept
    expect(mixBatches([], f, 3)).toEqual(f);
    expect(mixBatches(r, [], 3)).toEqual(r);
  });

  it('createSession({ batch }) interleaves the intros with the reviews; without batch the old order stays', () => {
    const reviews = Array.from({ length: 6 }, (_, i) => ({ c: 'words', id: `r${i}`, item: { card: null } }));
    const fresh = Array.from({ length: 4 }, (_, i) => ({ c: 'words', id: `n${i}` }));
    const flat = createSession({ reviews, fresh, rng: () => 0.5 });
    expect(flat.queue.map((e) => e.kind).join('')).toBe('reviewreviewreviewreviewreviewreviewnewnewnewnew');
    const mixed = createSession({ reviews, fresh, rng: () => 0.5, batch: 3 });
    const kinds = mixed.queue.map((e) => e.kind[0]).join('');
    expect(kinds.indexOf('n')).toBeLessThan(6);
    expect(kinds.lastIndexOf('r')).toBeGreaterThan(kinds.indexOf('n'));
    expect(mixed.queue).toHaveLength(10);
  });
});

describe('profiles from the time of «minutes a day»', () => {
  it('a chosen time becomes two numbers of about the same length, the default says nothing', () => {
    const { dailyMinutes, ...rest } = upgradeSettings({ dailyMinutes: 5, dailyNew: 10, dailyReviewMax: 150, name: 'A' });
    expect(dailyMinutes).toBeUndefined();
    expect(rest).toEqual({ dailyNew: 3, dailyReviewMax: 150, dailyReviews: 20, name: 'A' });
    expect(limitsOf({ dailyMinutes: 60, dailyNew: 10 })).toEqual({ fresh: 20, reviews: 220 });
    expect(limitsOf({ dailyMinutes: 60, dailyNew: 40, dailyReviewMax: 100 })).toEqual({ fresh: 40, reviews: 100 });
    expect(limitsOf({ dailyMinutes: 15, dailyNew: 12 })).toEqual({ fresh: 12, reviews: DEFAULT_REVIEWS });
  });
  it('numbers chosen since then and odd values are left alone', () => {
    expect(upgradeSettings({ dailyMinutes: 5, dailyNew: 25, dailyReviews: 0 })).toEqual({ dailyNew: 25, dailyReviews: 0 });
    expect(upgradeSettings({ dailyMinutes: 'x', dailyNew: 7 })).toEqual({ dailyNew: 7 });
    expect(upgradeSettings({ dailyMinutes: 30, dailyNew: 0 })).toEqual({ dailyNew: 0 });
    expect(upgradeSettings(null)).toBe(null);
  });
});
