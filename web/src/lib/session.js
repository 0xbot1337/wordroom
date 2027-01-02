// Daily session model (ARCHITECTURE §4). Pure: no store, no DOM. The session runner view
// calls buildDailyQueue → createSession → answer(...) and persists the returned events
// (see lib/study.js: applySessionEvents).
//
// New word steps: intro → recognition → listening → recall. A failed step comes back
// 3–5 cards later; a passed step's next step comes back 2–4 cards later (interleaving).
// "Уже знаю" on the intro marks the word known (no scheduling). When all steps pass the
// word gets its first FSRS review = Good.
// Reviews get one exercise chosen by stability; a failed review is rated Again once and
// comes back 3–5 cards later as an unrated relearning card.
// Never two consecutive cards of the same word (unless nothing else is left).
import { isDue, retrievability, mapAnswer } from './srs.js';
import { limitsOf } from './daily-plan.js';

export const NEW_STEPS = ['intro', 'recognition', 'listening', 'recall'];
export const REQUEUE_GAP = [3, 5];
export const STEP_GAP = [2, 4];
export const MAX_RELEARN = 2;

/** Review-log mode for an exercise/step. */
export const MODE_OF = {
  intro: 'card',
  card: 'card',
  recognition: 'choice',
  listening: 'listen',
  recall: 'type',
  sentence: 'sentence',
  dictation: 'listen',
  'listen-sentence': 'listen',
  'listen-gap': 'listen',
};

/** Small deterministic RNG for tests and reproducible shuffles. */
export function seededRng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const randInt = (rng, [min, max]) => min + Math.floor(rng() * (max - min + 1));
const dueTime = (it) => (it?.card?.due ? new Date(it.card.due).getTime() : 0);

/** Minutes estimate: ~12 s per review, ~75 s per new word (4 steps). */
export function estimateMinutes(reviews, fresh) {
  const total = reviews * 12 + fresh * 75;
  return total === 0 ? 0 : Math.max(1, Math.round(total / 60));
}

/**
 * Builds today's queue.
 * - items: Map or iterable of progress items
 * - levelWords: level-file rows in level order (the learner's level first; may span levels).
 *   Rows may carry `c` (default 'words').
 * - settings: { dailyNew, dailyReviewMax, retention }
 * - done: { newDone, reviewsDone } already done today (caps are reduced by these)
 * Returns { reviews:[{c,id,item,r}], fresh:[{c,id,word}], counts:{reviews,fresh,due}, minutes }.
 */
export function buildDailyQueue({ items, levelWords = [], settings = {}, now = new Date(), done = {} } = {}) {
  const retention = settings.retention ?? 0.9;
  const reviewCap = Math.max(0, (settings.dailyReviewMax ?? limitsOf(settings).reviews) - (done.reviewsDone ?? 0));
  const newCap = Math.max(0, (settings.dailyNew ?? 10) - (done.newDone ?? 0));
  const list = items instanceof Map ? [...items.values()] : Array.from(items || []);

  const due = [];
  for (const it of list) {
    if (isDue(it, now)) due.push({ c: it.c, id: it.id, item: it, r: retrievability(it.card, now, { retention }) });
  }
  due.sort((a, b) => a.r - b.r || dueTime(a.item) - dueTime(b.item) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const reviews = due.slice(0, reviewCap);

  const byKey = new Map(list.map((it) => [`${it.c}:${it.id}`, it]));
  const fresh = [];
  const seen = new Set();
  for (const w of levelWords) {
    if (fresh.length >= newCap) break;
    if (!w?.id) continue;
    const c = w.c ?? 'words';
    const key = `${c}:${w.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const it = byKey.get(key);
    // known, paused and scheduled words are skipped. A word that was introduced (status
    // learning) but whose session ended before its first FSRS review has no card: it would
    // never be due, so it comes back as a new word.
    const unscheduled = it && !it.card && (it.status === 'learning' || it.status === 'review');
    if (it && it.status && it.status !== 'new' && !unscheduled) continue;
    fresh.push({ c, id: w.id, word: w });
  }
  return {
    reviews,
    fresh,
    counts: { reviews: reviews.length, fresh: fresh.length, due: due.length },
    minutes: estimateMinutes(reviews.length, fresh.length),
  };
}

/**
 * Exercise for a review card by stability (§4):
 *   < 3 d → recognition | listening;  from 3 d on → recall | sentence, > 21 d also dictation.
 * A word is never kept in long memory by choosing among four options: a guess is not knowledge.
 * Avoids repeating `prev` when another option exists.
 */
export function chooseExercise({ active, card, hasSentence = false, hasAudio = true, prev = null, rng = Math.random } = {}) {
  const s = Number(card?.stability) || 0;
  let options;
  if (active === true) options = ['recall', 'sentence', 'dictation'];
  else if (active === false || s < 3) options = ['recognition', 'listening'];
  else if (s <= 21) options = ['recall', 'sentence'];
  else options = ['recall', 'sentence', 'dictation'];
  if (!hasSentence) options = options.filter((o) => o !== 'sentence');
  if (!hasAudio) options = options.filter((o) => o !== 'listening' && o !== 'dictation');
  if (!options.length) options = ['recall'];
  const varied = options.filter((o) => o !== prev);
  const pool = varied.length ? varied : options;
  return pool[Math.floor(rng() * pool.length) % pool.length];
}

/** Inserts `entry` so it becomes the gap-th card from now (1 = next). */
export function insertAt(queue, entry, gap) {
  const out = queue.slice();
  out.splice(Math.min(Math.max(0, gap - 1), out.length), 0, entry);
  return out;
}

/**
 * Reorders so the next card is not `lastKey` and no two neighbours share a word,
 * whenever another card makes that possible.
 */
export function spaceOut(queue, lastKey = null) {
  const out = queue.slice();
  for (let i = 0; i < out.length; i++) {
    const before = i === 0 ? lastKey : out[i - 1].key;
    if (before == null || out[i].key !== before) continue;
    const j = out.findIndex((e, k) => k > i && e.key !== before);
    if (j < 0) continue;
    const [moved] = out.splice(j, 1);
    out.splice(i, 0, moved);
  }
  return out;
}

/** Steps where the answer is written from memory; only they can be rated «Easy». */
const TYPED_STEPS = new Set(['recall', 'sentence', 'dictation']);
/** Steps with options: a right answer may be a guess, so it does not push a scheduled word as far as writing it does. */
const GUESSED_STEPS = new Set(['recognition', 'listening', 'listen-sentence']);

const stepsAfter = (entry) => (entry.kind === 'new' ? NEW_STEPS.length - 1 - NEW_STEPS.indexOf(entry.step) : 0);

/**
 * Reviews and new items in one run: a short warm-up of reviews, then new items in batches of `batch`
 * with a share of the remaining reviews between the batches (instead of all reviews, then all intros).
 */
export function mixBatches(reviews, fresh, batch = 3) {
  if (!reviews.length || !fresh.length) return [...reviews, ...fresh];
  const out = reviews.slice(0, Math.min(batch, Math.ceil(reviews.length / 3)));
  let rest = reviews.slice(out.length);
  const groups = Math.ceil(fresh.length / batch);
  for (let g = 0; g < groups; g++) {
    out.push(...fresh.slice(g * batch, (g + 1) * batch));
    const take = Math.ceil(rest.length / (groups - g));
    out.push(...rest.slice(0, take));
    rest = rest.slice(take);
  }
  return out;
}

/**
 * Creates a session from buildDailyQueue's output.
 * info(c, id) → { hasSentence, hasAudio } lets the exercise choice know what the word supports.
 */
export function createSession({ activeShare, bridge, reviews = [], fresh = [], spare = [], rng = Math.random, info = () => ({}), batch = 0 } = {}) {
  let seq = 0;
  const reviewQueue = [];
  const freshQueue = [];
  const words = {};
  let prev = null;
  // Choose which due words need production, without reordering the FSRS queue.
  const selected = Number.isFinite(activeShare) && bridge?.size
    ? new Set(reviews.map(r=>r.c+':'+r.id).sort((a,b)=>Number(bridge.has(b))-Number(bridge.has(a)))
        .slice(0,Math.round(reviews.length*activeShare/100))) : null;
  for (const r of reviews) {
    const key = `${r.c}:${r.id}`;
    const meta = info(r.c, r.id) || {};
    const i = reviewQueue.length;
    const active = selected ? selected.has(key) : Number.isFinite(activeShare)
      ? Math.round((i + 1) * activeShare / 100) > Math.round(i * activeShare / 100)
      : undefined;
    const step = chooseExercise({ active, card: r.item?.card, hasSentence: meta.hasSentence, hasAudio: meta.hasAudio !== false, prev, rng });
    prev = step;
    words[key] = { c: r.c, id: r.id, kind: 'review', card: r.item?.card ?? null, failures: 0, rated: false, done: false };
    reviewQueue.push({ uid: ++seq, key, c: r.c, id: r.id, kind: 'review', step, relearn: false });
  }
  for (const f of fresh) {
    const key = `${f.c}:${f.id}`;
    words[key] = { c: f.c, id: f.id, kind: 'new', failures: 0, rated: false, done: false };
    freshQueue.push({ uid: ++seq, key, c: f.c, id: f.id, kind: 'new', step: 'intro', relearn: false });
  }
  const queue = batch > 0 ? mixBatches(reviewQueue, freshQueue, batch) : [...reviewQueue, ...freshQueue];
  return { queue: spaceOut(queue), words, done: 0, seq, log: [], lastKey: null, ...(spare.length ? { spare: spare.map(({ c, id }) => ({ c, id })) } : {}) };
}

export const current = (session) => session?.queue[0] ?? null;
export const isFinished = (session) => !session || session.queue.length === 0;

/** { done, total, ratio } — total grows when a card is re-queued. */
// A word counts once on the first answer, even if its later exercises are retried.
export function wordProgress(session) {
  const keys = Object.keys(session.words);
  const seen = new Set(session.log.map(row=>row.key));
  const done = keys.filter(key=>seen.has(key)||session.words[key].done).length;
  return { done, total: keys.length, ratio: keys.length ? done/keys.length : 1 };
}

export function progressOf(session) {
  const remaining = session.queue.reduce((n, e) => n + 1 + stepsAfter(e), 0);
  const total = session.done + remaining;
  return { done: session.done, total, ratio: total ? session.done / total : 1 };
}

/**
 * Applies the learner's answer to the current card. Pure: returns { session, events }.
 * result:
 *   intro: { known: true } ("Уже знаю") or { correct: true } (learn it)
 *   exercises: { correct, hinted?, retried?, ms? } or { rating } (self-graded flashcard)
 * events (persist them in order):
 *   { type: 'known', c, id }                       — mark known, no scheduling
 *   { type: 'introduced', c, id }                  — status learning, firstSeen today
 *   { type: 'learned', c, id, rating: 3, mode, ms }— all steps passed: first FSRS review
 *   { type: 'review', c, id, rating, mode, ms }    — FSRS review of a due card
 *   { type: 'step', c, id, step, correct }         — any answered step (stats / haptics)
 */
export function answer(session, result = {}, { rng = Math.random } = {}) {
  const entry = current(session);
  if (!entry) return { session, events: [] };
  const words = { ...session.words };
  const w = { ...words[entry.key] };
  words[entry.key] = w;
  let rest = session.queue.slice(1);
  let seq = session.seq;
  let spare = session.spare;
  const events = [];
  const ms = Math.max(0, Math.round(result.ms ?? 0));
  // `skill`: the exercise shown was another one than the step (a meaning in a sentence, a sentence of one's own).
  const { sense } = result, step = result.skill ?? entry.step;
  const clean = !result.hinted && !result.retried;
  const correct = result.sense ? Boolean(result.correct) : Boolean(result.correct) || (result.rating != null && Number(result.rating) > 1);
  const logRow = { uid: entry.uid, key: entry.key, step: entry.step, kind: entry.kind, correct, ms, ...(result.hinted ? {hinted:true} : {}), ...(result.retried ? {retried:true} : {}) };

  if (entry.kind === 'new') {
    if(result.hinted || result.retried) w.assisted=true;
    if (entry.step === 'intro') {
      if (result.known) {
        events.push({ type: 'known', c: entry.c, id: entry.id });
        w.done = true;
        rest = rest.filter((e) => e.key !== entry.key);
        logRow.known = true;
        // The lesson keeps its size: the next word of the same collection takes the place of a known one.
        const left = (spare ?? []).filter((f) => !words[`${f.c}:${f.id}`]);
        const nextWord = left.find((f) => f.c === entry.c) ?? left[0];
        if (nextWord) {
          const key = `${nextWord.c}:${nextWord.id}`;
          words[key] = { c: nextWord.c, id: nextWord.id, kind: 'new', failures: 0, rated: false, done: false };
          rest = insertAt(rest, { uid: ++seq, key, c: nextWord.c, id: nextWord.id, kind: 'new', step: 'intro', relearn: false }, randInt(rng, REQUEUE_GAP));
          spare = left.filter((f) => f !== nextWord);
        }
      } else {
        events.push({ type: 'introduced', c: entry.c, id: entry.id });
        rest = insertAt(rest, { ...entry, uid: ++seq, step: 'recognition' }, randInt(rng, STEP_GAP));
      }
    } else {
      events.push({ type: 'step', c: entry.c, id: entry.id, step, correct, clean, sense, fresh: true, mode: MODE_OF[entry.step], ms });
      if (correct) {
        const idx = NEW_STEPS.indexOf(entry.step);
        if (idx >= NEW_STEPS.length - 1) {
          events.push({ type: 'learned', c: entry.c, id: entry.id, rating: w.failures || w.assisted ? 2 : 3, mode: MODE_OF[entry.step], ms });
          w.done = true;
          w.rated = true;
        } else {
          rest = insertAt(rest, { ...entry, uid: ++seq, step: NEW_STEPS[idx + 1] }, randInt(rng, STEP_GAP));
        }
      } else {
        w.failures += 1;
        if(w.failures >= 2){
          // Keep the item in learning, never mark an unanswered step as learned.
          w.done = w.deferred = logRow.deferred = true;
        } else {
          rest = insertAt(rest, { ...entry, uid: ++seq }, randInt(rng, REQUEUE_GAP));
        }
      }
    }
  } else if (entry.relearn) {
    events.push({ type: 'step', c: entry.c, id: entry.id, step, correct, clean: false, sense });
    if (!correct && (w.relearns ?? 0) < MAX_RELEARN) {
      w.relearns = (w.relearns ?? 0) + 1;
      rest = insertAt(rest, { ...entry, uid: ++seq }, randInt(rng, REQUEUE_GAP));
    } else {
      w.done = true;
    }
  } else {
    const checked = result.rating != null
      ? Number(result.rating)
      : mapAnswer({ correct, hinted: result.hinted, retried: result.retried, ms, card: w.card, typed: TYPED_STEPS.has(entry.step) });
    const rating = checked > 2 && result.rating == null && GUESSED_STEPS.has(entry.step) && Number(w.card?.stability) >= 3 ? 2 : checked;
    events.push({ type: 'step', c: entry.c, id: entry.id, step, correct: result.sense ? correct : rating > 1, clean, sense });
    events.push({ type: 'review', c: entry.c, id: entry.id, rating, mode: MODE_OF[entry.step] ?? 'card', ms });
    w.rated = true;
    logRow.rating = rating;
    if (rating === 1) {
      w.failures += 1;
      w.relearns = 0;
      rest = insertAt(rest, { ...entry, uid: ++seq, step: 'recognition', relearn: true }, randInt(rng, REQUEUE_GAP));
    } else {
      w.done = true;
    }
  }

  return {
    session: {
      ...session,
      queue: spaceOut(rest, entry.key),
      ...(spare ? { spare } : {}),
      words,
      seq,
      done: session.done + 1,
      log: [...session.log, logRow],
      lastKey: entry.key,
    },
    events,
  };
}

/** Totals for the end screen. */
export function summaryOf(session) {
  const ws = Object.values(session.words);
  return {
    reviewed: ws.filter((w) => w.kind === 'review' && w.rated).length,
    learned: ws.filter((w) => w.kind === 'new' && w.rated).length,
    known: session.log.filter((r) => r.known).length,
    mistakes: session.log.filter((r) => r.step !== 'intro' && !r.correct).length,
    answers: session.log.length,
    ms: session.log.reduce((n, r) => n + (r.ms || 0), 0),
  };
}
