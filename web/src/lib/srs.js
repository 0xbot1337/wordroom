// FSRS wrapper (ARCHITECTURE §4) around ts-fsrs.
// Cards are stored as plain JSON (ISO date strings) in progress items:
//   { due, stability, difficulty, elapsed_days, scheduled_days, learning_steps, reps, lapses, state, last_review }
// Scheduling is day-based: short-term (minute) learning steps are off because the
// in-session step machine (session.js) handles same-day repetition.
//
// Note: ts-fsrs 6 marks the synchronous `fsrs()` API as deprecated in favour of the async
// DefaultScheduler; we keep `fsrs()` because it is synchronous, still shipped, uses FSRS-6
// and produces exactly the card shape of the storage contract.
import { fsrs, createEmptyCard, Rating, State } from 'ts-fsrs';
import { endOfDay, dayKey } from './date.js';

export { Rating, State };

export const MAX_INTERVAL = 365;
export const MATURE_DAYS = 21;
export const LEECH_LAPSES = 6;
export const FAST_ANSWER_MS = 4000;

const schedulers = new Map();

const clampRetention = (r) => {
  const n = Number(r);
  if (!Number.isFinite(n)) return 0.9;
  return Math.min(0.97, Math.max(0.7, Math.round(n * 100) / 100));
};

/** Cached ts-fsrs scheduler for a desired retention (0.70–0.97). */
export function getScheduler(retention = 0.9, { fuzz = true } = {}) {
  const r = clampRetention(retention);
  const key = `${r}|${fuzz}`;
  let f = schedulers.get(key);
  if (!f) {
    f = fsrs({ request_retention: r, maximum_interval: MAX_INTERVAL, enable_fuzz: fuzz, enable_short_term: false });
    schedulers.set(key, f);
  }
  return f;
}

const iso = (d) => (d == null ? null : new Date(d).toISOString());
const DAY = 86_400_000;

/** Stored JSON card → ts-fsrs Card (Date objects). */
export function fromStored(card) {
  return {
    due: new Date(card.due),
    stability: Number(card.stability) || 0,
    difficulty: Number(card.difficulty) || 0,
    elapsed_days: Number(card.elapsed_days) || 0,
    scheduled_days: Number(card.scheduled_days) || 0,
    learning_steps: Number(card.learning_steps) || 0,
    reps: Number(card.reps) || 0,
    lapses: Number(card.lapses) || 0,
    state: Number(card.state) || 0,
    last_review: card.last_review ? new Date(card.last_review) : undefined,
  };
}

/** ts-fsrs Card → stored JSON card. */
export function toStored(card, { elapsedDays = 0 } = {}) {
  return {
    due: iso(card.due),
    stability: round(card.stability, 4),
    difficulty: round(card.difficulty, 4),
    elapsed_days: elapsedDays,
    scheduled_days: card.scheduled_days ?? 0,
    learning_steps: card.learning_steps ?? 0,
    reps: card.reps ?? 0,
    lapses: card.lapses ?? 0,
    state: card.state ?? State.New,
    last_review: card.last_review ? iso(card.last_review) : null,
  };
}

const round = (n, d) => {
  const f = 10 ** d;
  return Math.round((Number(n) || 0) * f) / f;
};

/** A fresh (state New) card. */
export function newCard(now = new Date()) {
  return toStored(createEmptyCard(now));
}

/**
 * Reviews a card. `card` may be null (treated as new). rating: 1 Again, 2 Hard, 3 Good, 4 Easy.
 * Returns { card, log } as plain JSON.
 */
export function rate(card, rating, now = new Date(), { retention = 0.9, fuzz = true } = {}) {
  const r = Number(rating);
  if (![1, 2, 3, 4].includes(r)) throw new RangeError(`Invalid rating: ${rating}`);
  const at = new Date(now);
  const input = card ? fromStored(card) : createEmptyCard(at);
  const elapsedDays = input.last_review ? Math.max(0, Math.floor((at - input.last_review) / DAY)) : 0;
  const { card: next, log } = getScheduler(retention, { fuzz }).next(input, at, r);
  return {
    card: toStored(next, { elapsedDays }),
    log: {
      rating: log.rating,
      state: log.state,
      due: iso(log.due),
      stability: round(log.stability, 4),
      difficulty: round(log.difficulty, 4),
      elapsed_days: elapsedDays,
      scheduled_days: log.scheduled_days,
      review: iso(log.review),
    },
  };
}

/** Intervals in days that each rating would give now: {1: d, 2: d, 3: d, 4: d}. */
export function previewIntervals(card, now = new Date(), { retention = 0.9 } = {}) {
  const at = new Date(now);
  const input = card ? fromStored(card) : createEmptyCard(at);
  const out = {};
  for (const item of getScheduler(retention, { fuzz: false }).repeat(input, at)) {
    out[item.log.rating] = Math.max(0, Math.round((item.card.due - at) / DAY));
  }
  return out;
}

/** Probability of recall now (0..1). New / missing cards → 0. */
export function retrievability(card, now = new Date(), { retention = 0.9 } = {}) {
  if (!card || Number(card.state) === State.New) return 0;
  const value = getScheduler(retention, { fuzz: false }).retrievability(fromStored(card), new Date(now));
  return typeof value === 'number' ? value : parseFloat(value) || 0;
}

/** True when an item is scheduled and due by the end of `now`'s local day. */
export function isDue(item, now = new Date()) {
  if (!item?.card || !item.card.due) return false;
  if (item.status === 'known' || item.status === 'paused' || item.status === 'new') return false;
  return new Date(item.card.due).getTime() <= endOfDay(now).getTime();
}

export const isMature = (card) => Boolean(card) && Number(card.stability) > MATURE_DAYS;

/**
 * Maps an exercise result to a rating (§4): wrong → 1; right with a hint or after a retry → 2;
 * right → 3; right, fast (< 4 s) and written from memory (`typed`) on a mature card (stability > 21 d) → 4.
 * A quick tap on one of four options proves too little for a longer interval.
 */
export function mapAnswer({ correct, hinted = false, retried = false, ms = Infinity, card = null, typed = false } = {}) {
  if (!correct) return Rating.Again;
  if (hinted || retried) return Rating.Hard;
  if (typed && isMature(card) && Number(ms) < FAST_ANSWER_MS) return Rating.Easy;
  return Rating.Good;
}

// Flags from before `hardAuto` existed: the ones that the lapses or the old site's mistakes explain are automatic.
const flaggedHere = (item) => item?.hardAuto ?? (Boolean(item?.hard) && ((item.card?.lapses ?? 0) >= LEECH_LAPSES || (item.legacy?.mistakes ?? 0) > 0));

/**
 * Progress-item patch after a rating: new card, status ('learning' after Again,
 * otherwise 'review'), leech flag (lapses ≥ 6 → hard), firstSeen. A flag set here (hardAuto) goes away once the
 * word holds for more than three weeks; a flag set by hand stays.
 */
export function applyRating(item, rating, now = new Date(), { retention = 0.9, fuzz = true } = {}) {
  const { card, log } = rate(item?.card ?? null, rating, now, { retention, fuzz });
  const leech = Number(rating) === Rating.Again && card.lapses >= LEECH_LAPSES && !item?.hard;
  const cured = Boolean(item?.hard && flaggedHere(item)) && isMature(card);
  return {
    patch: {
      card,
      status: Number(rating) === Rating.Again ? 'learning' : 'review',
      hard: (Boolean(item?.hard) && !cured) || leech,
      ...(leech || cured ? { hardAuto: leech } : {}),
      firstSeen: item?.firstSeen ?? dayKey(now),
    },
    log,
  };
}

/**
 * Converts the old memory method record (memory-method.js) to an FSRS card (§3.3):
 * stability ≈ interval, reps = successes, lapses, due, state Review (Learning if successes == 0).
 * `due` and `lastReview` are local day keys.
 */
export function cardFromLegacy({ successes = 0, interval = 1, lapses = 0, lastReview = null, due = null, mistakes = 0 } = {}, today = dayKey()) {
  const dueKey = due || today;
  const [y, m, d] = dueKey.split('-').map(Number);
  const dueDate = new Date(y, m - 1, d, 0, 0, 0, 0);
  const last = lastReview ? (() => { const [a, b, c] = lastReview.split('-').map(Number); return new Date(a, b - 1, c, 12, 0, 0, 0); })() : null;
  const s = Math.max(0.5, Number(interval) || 0);
  const difficulty = Math.min(9, 5 + 0.5 * Math.min(6, (Number(lapses) || 0) + (mistakes > 0 ? 1 : 0)));
  return {
    due: dueDate.toISOString(),
    stability: s,
    difficulty,
    elapsed_days: 0,
    scheduled_days: Math.max(0, Math.round(Number(interval) || 0)),
    learning_steps: 0,
    reps: Math.max(0, Number(successes) || 0),
    lapses: Math.max(0, Number(lapses) || 0),
    state: successes > 0 ? State.Review : State.Learning,
    last_review: last ? last.toISOString() : null,
  };
}
