// «Занятие дня»: the pure planner (spec/v3-plan.md §4 F1). No store, no DOM, no data loading:
// views/learn/plan.js loads the candidates and calls planDay(); everything here is unit-tested in
// test/daily-plan.test.js.
//
//   planDay({ items, candidates, reviewLog, settings, done, now, minutes?, extra?, known? })
//     → { reviews, fresh, counts, minutes, estimate, notes }
//
// What it decides, in order:
//   1. time budget: settings.dailyMinutes (or `minutes`), minus what today's work already took;
//   2. due reviews, the most forgotten first, at most ~70 % of the budget (all of it when there is
//      nothing new to learn);
//   3. new items with the rest of the time. Time per review / per new item comes from the learner's
//      own review log (medians), with fallbacks of 10 s and 45 s. `settings.dailyNew` caps the number
//      (scaled up for longer lessons), recent accuracy under 80 % or a big backlog reduce it;
//   4. queued items («Учить») come first, oldest first; the rest is split between collections by the
//      level mix, redistributed when a collection is empty or not chosen; collocations and phrasal
//      verbs whose head words the learner already knows are preferred; types are interleaved.
import { isDue, retrievability } from './srs.js';
import { LEVELS, countLabel } from './labels.js';

export const DURATIONS = [5, 10, 15, 20, 30, 45, 60, 90];
export const DEFAULT_MINUTES = 15;
export const EXTRA_MINUTES = 5;

/** Collections the lesson can draw from, in display order. */
export const CONTENT_KEYS = ['words', 'phrasal', 'colloc', 'custom', 'images'];
export const CONTENT_LABELS = {
  words: 'Слова',
  phrasal: 'Фразовые глаголы',
  colloc: 'Коллокации',
  custom: 'Мои слова',
  images: 'С картинок',
};
/** «Всё вместе» = words + phrasal verbs + collocations (+ own words and images as the learner adds them). */
export const BASE_CONTENT = ['words', 'phrasal', 'colloc'];

export const FALLBACK_REVIEW_MS = 10_000;
export const FALLBACK_NEW_MS = 45_000;
/** Share of the time budget the due reviews may take when there is something new to learn. */
export const REVIEW_SHARE = 0.7;
export const ACCURACY_FLOOR = 0.8;
/** New items are introduced in batches of this size (lib/session.js interleaves them with reviews). */
export const NEW_BATCH = 3;

/** New-item mix by level, percent (spec §4 F1): words / collocations / phrasal verbs. */
export const MIX_BY_LEVEL = {
  A1: { words: 75, colloc: 25, phrasal: 0 },
  A2: { words: 65, colloc: 30, phrasal: 5 },
  B1: { words: 50, colloc: 30, phrasal: 20 },
  B2: { words: 45, colloc: 30, phrasal: 25 },
  C1: { words: 40, colloc: 30, phrasal: 30 },
  C2: { words: 40, colloc: 30, phrasal: 30 },
};
/** Weight of the learner's own words and picture materials next to the mix above, when they are chosen. */
const EXTRA_WEIGHT = 12;

const NEW_UNIT = {
  words: ['слово', 'слова', 'слов'],
  phrasal: ['фразовый глагол', 'фразовых глагола', 'фразовых глаголов'],
  colloc: ['коллокация', 'коллокации', 'коллокаций'],
  custom: ['своё слово', 'своих слова', 'своих слов'],
  images: ['слово с картинок', 'слова с картинок', 'слов с картинок'],
};
const REVIEW_UNIT = ['повторение', 'повторения', 'повторений'];

const asList = (items) => (items instanceof Map ? [...items.values()] : Array.from(items || []));
const median = (a) => {
  const s = a.slice().sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---------------------------------------------------------------- settings

/** Valid duration in minutes. */
export const minutesOf = (value) => (Number.isInteger(Number(value)) && Number(value)>=1 && Number(value)<=240 ? Number(value) : DEFAULT_MINUTES);

/**
 * `settings.dailyContent` → { all, set }. «Всё вместе» is any choice that holds words, phrasal verbs and
 * collocations: it then also includes the learner's own words and picture materials.
 */
export function resolveContent(dailyContent) {
  const chosen = new Set((Array.isArray(dailyContent) ? dailyContent : []).filter((c) => CONTENT_KEYS.includes(c)));
  if (!chosen.size) return { all: true, set: new Set(CONTENT_KEYS) };
  const all = BASE_CONTENT.every((c) => chosen.has(c));
  return { all, set: all ? new Set(CONTENT_KEYS) : chosen };
}

/** Toggles one collection in the choice; returns the array to store in `settings.dailyContent`. */
export function toggleContent(dailyContent, key) {
  const { all, set } = resolveContent(dailyContent);
  let next;
  if (all) next = [key]; // from «Всё вместе» a chip narrows the choice to that collection
  else {
    next = CONTENT_KEYS.filter((c) => (c === key ? !set.has(c) : set.has(c)));
    if (!next.length) next = [...BASE_CONTENT];
  }
  return CONTENT_KEYS.filter((c) => next.includes(c));
}

// ---------------------------------------------------------------- the learner's pace

/**
 * Seconds-per-item model from the review log ({ k, r, t, ms }):
 *   reviewMs — median time of a review answer;
 *   newMs — a new item goes through four steps; the log keeps the time of the last one, so the
 *           median of those first answers is multiplied by 3.5.
 * Too little data → the fallbacks (10 s and 45 s).
 */
export function timeModel(reviewLog = []) {
  const seen = new Set();
  const first = [];
  const later = [];
  const sorted = reviewLog.filter((r) => r && Number.isFinite(r.t) && Number(r.ms) > 0).sort((a, b) => a.t - b.t);
  for (const r of sorted) {
    const ms = Math.min(120_000, Number(r.ms));
    if (seen.has(r.k)) later.push(ms);
    else {
      seen.add(r.k);
      first.push(ms);
    }
  }
  const reviewMs = later.length >= 15 ? clamp(median(later), 3_000, 40_000) : FALLBACK_REVIEW_MS;
  const newMs = first.length >= 8 ? clamp(median(first) * 3.5, 25_000, 120_000) : FALLBACK_NEW_MS;
  return { reviewMs: Math.round(reviewMs), newMs: Math.round(newMs) };
}

/** Share of correct answers in the last `days` days, or null when there are fewer than `min` answers. */
export function recentAccuracy(reviewLog = [], now = new Date(), { days = 7, min = 20 } = {}) {
  const from = new Date(now).getTime() - days * 86_400_000;
  let n = 0;
  let ok = 0;
  for (const r of reviewLog) {
    if (!r || !(r.t >= from)) continue;
    n += 1;
    if (Number(r.r) > 1) ok += 1;
  }
  return n >= min ? ok / n : null;
}

// ---------------------------------------------------------------- allocation

/** Mix weights for the chosen collections that have something to offer. */
export function mixWeights(level, available) {
  const base = MIX_BY_LEVEL[LEVELS.includes(level) ? level : 'A1'];
  const w = {};
  for (const c of CONTENT_KEYS) {
    if (!(available[c] > 0)) continue;
    w[c] = c in base ? base[c] : EXTRA_WEIGHT;
  }
  return w;
}

/**
 * Splits `total` between collections by weight (largest remainder), never above `avail[c]`.
 * What a full collection cannot take is redistributed; when only zero-weight collections are left
 * they share the rest equally. Returns { [c]: n }.
 */
export function allocate(total, weights, avail) {
  const out = {};
  let left = Math.max(0, Math.floor(total));
  for (const c of Object.keys(avail)) out[c] = 0;
  while (left > 0) {
    const keys = Object.keys(avail).filter((c) => avail[c] - out[c] > 0);
    if (!keys.length) break;
    let w = Object.fromEntries(keys.map((c) => [c, weights[c] ?? 0]));
    let sum = keys.reduce((n, c) => n + w[c], 0);
    if (sum <= 0) {
      w = Object.fromEntries(keys.map((c) => [c, 1]));
      sum = keys.length;
    }
    const raw = keys.map((c) => ({ c, q: (left * w[c]) / sum }));
    const give = Object.fromEntries(raw.map(({ c, q }) => [c, Math.floor(q)]));
    let rest = left - Object.values(give).reduce((n, v) => n + v, 0);
    for (const { c } of raw.slice().sort((a, b) => (b.q - Math.floor(b.q)) - (a.q - Math.floor(a.q)) || w[b.c] - w[a.c])) {
      if (rest <= 0) break;
      if (w[c] <= 0) continue;
      give[c] += 1;
      rest -= 1;
    }
    let placed = 0;
    for (const c of keys) {
      const n = Math.min(give[c], avail[c] - out[c]);
      out[c] += n;
      placed += n;
    }
    if (!placed) {
      // rounding gave everything to full or zero-weight collections: hand one item to the first free one
      out[keys[0]] += 1;
      placed = 1;
    }
    left -= placed;
  }
  return out;
}

/** Smooth interleave: lists by collection → one list where every collection is spread evenly. */
export function interleave(lists) {
  const keys = Object.keys(lists).filter((c) => lists[c].length);
  const total = Object.fromEntries(keys.map((c) => [c, lists[c].length]));
  const taken = Object.fromEntries(keys.map((c) => [c, 0]));
  const out = [];
  const n = keys.reduce((s, c) => s + total[c], 0);
  while (out.length < n) {
    let best = null;
    let bestScore = -Infinity;
    for (const c of keys) {
      if (taken[c] >= total[c]) continue;
      const score = (taken[c] + 0.5) / total[c]; // smaller = more behind schedule
      const behind = -score;
      if (behind > bestScore) { bestScore = behind; best = c; }
    }
    out.push(lists[best][taken[best]]);
    taken[best] += 1;
  }
  return out;
}

const unscheduled = (it) => Boolean(it && !it.card && (it.status === 'learning' || it.status === 'review'));
/** An item that may be introduced as new (never studied, or introduced but without a first review). */
export const isFreshItem = (it) => !it || !it.status || it.status === 'new' || unscheduled(it);

/**
 * Rough daily time for a goal of `n` new words, reviews included (≈1.2 min per new word
 * once the review load settles, plus a minute to get going).
 */
export const goalMinutes = (n) => Math.round(n * 1.2 + 1);
/** Length of a lesson that fits the goal: the settings of the first visit use the same rounding. */
export const lessonMinutes = (n) => Math.ceil(goalMinutes(n) / 5) * 5;
/** New words of a day. A lesson chosen longer than the goal needs brings more of them, in proportion. */
export const newCap = (dailyNew, minutes) => Math.round(dailyNew * Math.max(1, minutes / Math.max(DEFAULT_MINUTES, lessonMinutes(dailyNew))));

/** Words kept ready to replace the ones the learner already knows. */
const SPARE = 30;

// ---------------------------------------------------------------- the plan

/**
 * Candidate: { c, id, head?, headEn?, level?, fine?, item? }. `head` is a word id, `headEn` an English
 * headword (phrasal verbs); both are checked against `known` ({ ids: Set, en: Set }) to prefer items whose
 * main word the learner already knows. Candidates arrive in the order the caller prefers.
 */
export function planDay({
  items,
  candidates = {},
  reviewLog = [],
  settings = {},
  done = {},
  now = new Date(),
  minutes = null,
  extra = false,
  known = null,
} = {}) {
  const all = asList(items);
  const { set: content, all: everything } = resolveContent(settings.dailyContent);
  const model = timeModel(reviewLog);
  const accuracy = recentAccuracy(reviewLog, now);
  const totalMin = minutes ?? minutesOf(settings.dailyMinutes);
  const notes = [];

  // 1. time budget
  const spentMs = extra ? 0 : (done.reviewsDone ?? 0) * model.reviewMs + (done.newDone ?? 0) * model.newMs;
  const reserved = extra ? 0 : Math.min(Math.max(0,totalMin-3),settings.pathMinutes||0);
  let budget = Math.max(0, (totalMin-reserved) * 60_000 - spentMs);
  if (!extra && done.lessonDone) budget = 0;

  // 2. due reviews of every collection: the choice is about new items, a studied word must always come back
  const retention = settings.retention ?? 0.9;
  const due = [];
  for (const it of all) {
    if (!isDue(it, now)) continue;
    due.push({ c: it.c, id: it.id, item: it, r: retrievability(it.card, now, { retention }) });
  }
  const dueTime = (e) => (e.item?.card?.due ? new Date(e.item.card.due).getTime() : 0);
  due.sort((a, b) => a.r - b.r || dueTime(a) - dueTime(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const reviewCap = Math.max(0, (settings.dailyReviewMax ?? 150) - (extra ? 0 : done.reviewsDone ?? 0));

  // 3. new items: first those whose first lesson was not finished (no card yet, so they are never due), then queued
  // ones, then candidates by collection
  const byKey = new Map(all.map((it) => [`${it.c}:${it.id}`, it]));
  const taken = new Set();
  const queued = all
    .filter((it) => (it.queued || unscheduled(it)) && isFreshItem(it) && it.status !== 'known' && it.status !== 'paused')
    .sort((a, b) => (a.queued || 0) - (b.queued || 0) || (a.id < b.id ? -1 : 1))
    .map((it) => ({ c: it.c, id: it.id, word: null, queued: true }));
  for (const q of queued) taken.add(`${q.c}:${q.id}`);

  const pool = {};
  const headKnown = (cand) => Boolean((cand.head && known?.ids?.has(cand.head)) || (cand.headEn && known?.en?.has(String(cand.headEn).toLowerCase())));
  for (const c of CONTENT_KEYS) {
    if (!content.has(c)) continue;
    const list = [];
    for (const cand of candidates[c] ?? []) {
      const key = `${c}:${cand.id}`;
      if (taken.has(key) || !isFreshItem(byKey.get(key))) continue;
      list.push(cand);
    }
    if ((c === 'colloc' || c === 'phrasal') && known) list.sort((a, b) => Number(headKnown(b)) - Number(headKnown(a)));
    if (list.length) pool[c] = list;
  }
  const available = Object.fromEntries(Object.entries(pool).map(([c, l]) => [c, l.length]));
  const freshAvailable = queued.length + Object.values(available).reduce((n, v) => n + v, 0);

  // time split
  const reviewLimit = freshAvailable > 0 ? budget * REVIEW_SHARE : budget;
  const nReviews = Math.min(due.length, reviewCap, Math.floor(reviewLimit / model.reviewMs));
  const reviews = due.slice(0, nReviews);
  const afterReviews = budget - nReviews * model.reviewMs;
  let target = Math.floor(afterReviews / model.newMs);
  const dailyNew = settings.dailyNew ?? 10;
  const cap = Math.max(0, newCap(dailyNew, totalMin) - (extra ? 0 : done.newDone ?? 0));
  target = Math.min(target, cap);

  let factor = 1;
  if (accuracy != null && accuracy < ACCURACY_FLOOR) {
    factor *= 0.6;
    notes.push('accuracy');
  }
  const backlog = due.length - nReviews;
  if (backlog > Math.max(2, nReviews * 0.5)) {
    factor *= backlog > nReviews * 2 ? 0.35 : 0.6;
    notes.push('backlog');
  }
  if (factor < 1 && target > 0) target = Math.max(1, Math.round(target * factor));
  target = Math.min(target, freshAvailable);

  const queuedTaken = queued.slice(0, target);
  const slots = target - queuedTaken.length;
  const alloc = allocate(slots, mixWeights(settings.level, available), available);
  const lists = {};
  for (const q of queuedTaken) (lists[q.c] ??= []).push(q);
  const picked = {};
  for (const c of Object.keys(alloc)) {
    picked[c] = pool[c].slice(0, alloc[c]).map((cand) => ({ c, id: cand.id, word: cand.item ?? null }));
  }
  const fresh = [...queuedTaken, ...interleave(picked)];
  // Next in line: a word marked «Уже знаю» is replaced, or a strong learner would get an empty lesson.
  const spare = [
    ...queued.slice(target),
    ...interleave(Object.fromEntries(Object.entries(pool).map(([c, l]) => [c, l.slice(alloc[c] ?? 0, (alloc[c] ?? 0) + SPARE).map((cand) => ({ c, id: cand.id }))]))),
  ].slice(0, SPARE);

  // numbers for the card
  const byCollection = {};
  const bump = (c, field) => {
    byCollection[c] ??= { reviews: 0, fresh: 0 };
    byCollection[c][field] += 1;
  };
  for (const r of reviews) bump(r.c, 'reviews');
  for (const f of fresh) bump(f.c, 'fresh');
  const ms = reviews.length * model.reviewMs + fresh.length * model.newMs;
  const estimate = {
    minutes: ms === 0 ? 0 : Math.max(1, Math.round(ms / 60_000)),
    budgetMinutes: totalMin,
    reviews: reviews.length,
    fresh: fresh.length,
    due: due.length,
    queued: queuedTaken.length,
    byCollection,
    model,
    accuracy,
    everything,
  };
  return {
    reviews,
    fresh,
    spare: fresh.length ? spare : [],
    counts: { reviews: reviews.length, fresh: fresh.length, due: due.length },
    minutes: estimate.minutes,
    estimate,
    notes,
    batch: NEW_BATCH,
  };
}

// ---------------------------------------------------------------- copy

/** «5 слов, 2 коллокации, 1 фразовый глагол» for the new items of an estimate. */
export function freshBreakdown(estimate) {
  const parts = [];
  for (const c of ['words', 'colloc', 'phrasal', 'custom', 'images']) {
    const n = estimate?.byCollection?.[c]?.fresh ?? 0;
    if (n) parts.push(countLabel(n, NEW_UNIT[c]));
  }
  return parts.join(', ');
}

/** «15 мин · 12 повторений · 8 новых: 5 слов, 2 коллокации, 1 фразовый глагол». */
export function describePlan(estimate) {
  if (!estimate || (!estimate.reviews && !estimate.fresh)) return '';
  const parts = [`${estimate.minutes} мин`];
  if (estimate.reviews) parts.push(countLabel(estimate.reviews, REVIEW_UNIT));
  if (estimate.fresh) parts.push(`${estimate.fresh} ${estimate.fresh % 10 === 1 && estimate.fresh % 100 !== 11 ? 'новое' : 'новых'}: ${freshBreakdown(estimate)}`);
  return parts.join(' · ');
}
