// Store-writing helpers shared by study views (learn, practice, listening, library, word).
// Keeps status/card/review-log/daily-counter updates consistent everywhere.
import { getItem, updateItem, addReview, recordDaily, settings, updateTheory } from './store.js';
import { withWork } from './journal.js';
import { withSlips } from './slips.js';
import { applyRating, newCard } from './srs.js';
import { dayKey } from './date.js';
import { abilityPatch } from './mastery.js';
import { senseResult } from '../study/senses.js';

/** "Уже знаю": status known, no scheduling (the card, if any, is kept for history). */
export function markKnown(c, id) {
  return updateItem(c, id, { status: 'known', queued: null });
}

/** First look at a new word in a session: status learning, firstSeen today. */
export function markIntroduced(c, id, now = new Date()) {
  return updateItem(c, id, (prev) => ({
    status: prev.status === 'new' ? 'learning' : prev.status,
    firstSeen: prev.firstSeen ?? dayKey(now),
    queued: null, // «Учить» (queue) is fulfilled once the item is introduced
  }));
}

/**
 * FSRS review + review log entry. rating 1..4, mode 'card'|'choice'|'type'|'listen'|'sentence'.
 * Returns the updated item.
 */
export function recordReview(c, id, rating, { mode = 'card', ms = 0, now = new Date() } = {}) {
  const prev = getItem(c, id);
  const { patch } = applyRating(prev, rating, now, { retention: settings.value.retention });
  const item = updateItem(c, id, patch);
  addReview({ k: `${c}:${id}`, r: Number(rating), t: new Date(now).getTime(), mode, ms });
  return item;
}

/** What an answered step says about the word: abilities (lib/mastery.js) and the meaning asked. Never enrols a new word. */
export function recordStep(e, now = new Date()) {
  const item = getItem(e.c, e.id);
  if (!item || item.status === 'new') return;
  if (e.sense) updateItem(e.c, e.id, senseResult(e.sense, e.correct, now));
  if (e.correct && e.clean) updateItem(e.c, e.id, abilityPatch(e.step, now));
  if (e.step === 'own') logWork('writing', 1);
}

/** Persists the events returned by session.answer() (lib/session.js). */
export function applySessionEvents(events = [], { now = new Date() } = {}) {
  for (const e of events) {
    if (e.type === 'known') markKnown(e.c, e.id);
    else if (e.type === 'introduced') markIntroduced(e.c, e.id, now);
    else if (e.type === 'step') {
      recordStep(e, now);
      // A mistake while a word is being learnt has no FSRS review yet, but it belongs to «Мои ошибки» at once.
      if (e.fresh && !e.correct) addReview({ k: `${e.c}:${e.id}`, r: 1, t: new Date(now).getTime(), mode: e.mode, ms: e.ms });
    } else if (e.type === 'learned') {
      recordReview(e.c, e.id, e.rating ?? 3, { mode: e.mode, ms: e.ms, now });
      recordDaily({ newDone: 1 });
    } else if (e.type === 'review') {
      recordReview(e.c, e.id, e.rating, { mode: e.mode, ms: e.ms, now });
      recordDaily({ reviewsDone: 1 });
    }
  }
}

/** Marks today's lesson as finished (the day also counts for the streak) and adds minutes spent. */
export function finishDailySession({ minutes = 0 } = {}) {
  return recordDaily({ goalMet: true, lessonDone: true, minutes });
}

/** Longest time one finished step, set or test may add to the day: a page left open is not study. */
const ACTIVITY_CAP = 180;

/** One finished piece of work for the journal of skills (lib/journal.js). */
export const logWork = (skill, amount, ms = 0) => updateTheory((t) => ({ days: withWork(t.days, skill, amount, Math.min(ACTIVITY_CAP * 60_000, Math.max(0, Number(ms) || 0))) }));

/** Kinds of mistakes in the learner's own sentences (lib/slips.js). */
export const logSlips = (kinds) => { if (kinds.length) updateTheory((t) => ({ slips: withSlips(t.slips, kinds) })); };

/**
 * Study outside the word lesson: a grammar step, an exam set, a text, a talk. With `goal` the day counts for the streak.
 * kind: 'grammar' | 'exam' (steps of the day) · skill, amount: a row of the journal.
 */
export function recordActivity(ms, { goal = true, kind = null, skill = null, amount = 0 } = {}) {
  if (skill) logWork(skill, amount, ms);
  const minutes = Math.min(ACTIVITY_CAP, Math.max(0, Math.round((Number(ms) || 0) / 6000) / 10));
  return recordDaily({ minutes, goalMet: goal, kind });
}

/**
 * Explicit status change from a status select or "Вернуть в повторение".
 * new → card cleared; learning/review → scheduled for today if it had no card.
 */
export function setStatus(c, id, status, now = new Date()) {
  return updateItem(c, id, prev => statusPatch(prev,status,now));
}

export function statusPatch(prev,status,now=new Date()) {
  if (prev.status === status) return null;
  if (status === 'new') return { status, card: null, firstSeen: null };
  if (status === 'learning' || status === 'review') {
    const card = prev.card ? { ...prev.card, due: new Date(now).toISOString() } : newCard(now);
    return { status, card, firstSeen: prev.firstSeen ?? dayKey(now) };
  }
  return { status };
}

export const toggleFavorite = (c, id) => updateItem(c, id, (prev) => ({ fav: !prev.fav }));
export const toggleHard = (c, id) => updateItem(c, id, (prev) => ({ hard: !prev.hard, hardAuto: false }));
