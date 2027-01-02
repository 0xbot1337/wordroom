// Session glue between lib/session.js (pure step machine) and the exercise components.
// Pure: no store and no DOM, so it is unit-tested directly.
import { createSession, answer as answerSession, current, chooseExercise, MODE_OF } from '../lib/session.js';
import { isDue } from '../lib/srs.js';
import { dayKey, endOfDay } from '../lib/date.js';

/** Practice kinds (route names and step names) → the session step they run. */
export const PRACTICE_STEPS = {
  cards: 'card',
  card: 'card',
  quiz: 'recognition',
  choice: 'recognition',
  recognition: 'recognition',
  spelling: 'recall',
  type: 'recall',
  recall: 'recall',
  sentences: 'sentence',
  sentence: 'sentence',
  listening: 'listening',
  listen: 'listening',
  dictation: 'dictation',
  'listen-sentence': 'listen-sentence',
  'listen-gap': 'listen-gap',
  mixed: null,
  mix: null,
};

/** «Микс»: the exercise types a practice run rotates through, item by item. */
export const MIX_ROTATION = ['card', 'recognition', 'recall', 'sentence', 'listening'];

/**
 * Gives every entry the next exercise of MIX_ROTATION that its item supports
 * (`info(c, id)` → { hasSentence, hasAudio }): no sentence step without a gap sentence, no listening without audio.
 */
export function assignMixSteps(queue, info = () => ({})) {
  let i = 0;
  return queue.map((e) => {
    const meta = info(e.c, e.id) || {};
    for (let k = 0; k < MIX_ROTATION.length; k++) {
      const step = MIX_ROTATION[(i + k) % MIX_ROTATION.length];
      if (step === 'sentence' && !meta.hasSentence) continue;
      if (step === 'listening' && meta.hasAudio === false) continue;
      i += k + 1;
      return { ...e, step };
    }
    i += 1;
    return { ...e, step: 'recall' };
  });
}

export const SESSION_MODES = ['daily', 'learn', 'review', 'practice'];

/** Longest time one card may add to the active minutes (an idle tab does not count). */
export const ACTIVE_MS_CAP = 120_000;

/** Fixed step for a practice kind, or null (chosen per card by stability). */
export const practiceStep = (exercise) => (exercise ? PRACTICE_STEPS[exercise] ?? null : null);

function isSession(q) {
  return Boolean(q && Array.isArray(q.queue) && q.words && typeof q.done === 'number');
}

/** Keys (collection:id) a queue refers to: daily queue, practice list or a session. */
export function queueKeys(queue) {
  if (!queue) return [];
  if (isSession(queue)) return [...Object.keys(queue.words), ...(queue.spare || []).map((r) => `${r.c}:${r.id}`)];
  if (Array.isArray(queue)) return queue.map((x) => (typeof x === 'string' ? x : x?.key ?? `${x?.c ?? x?.collection}:${x?.id}`));
  return [...(queue.reviews || []), ...(queue.fresh || []), ...(queue.spare || [])].map((r) => `${r.c}:${r.id}`);
}

/**
 * Practice session: every item gets one card of `exercise` (or a stability-based choice when the
 * exercise is 'mixed'/null). Items are { key, c?, id?, card? } — StudyItems work. Order is kept.
 */
export function createPracticeSession(items, { exercise = 'mixed', rng = Math.random, cardOf = () => null, info = () => ({}) } = {}) {
  const fixed = practiceStep(exercise);
  const reviews = items.map((x) => {
    const key = typeof x === 'string' ? x : x.key;
    const i = key.indexOf(':');
    const c = key.slice(0, i);
    const id = key.slice(i + 1);
    return { c, id, item: { card: cardOf(c, id) } };
  });
  const s = createSession({ reviews, fresh: [], rng, info });
  if (exercise === 'mix') return { ...s, queue: assignMixSteps(s.queue, info) };
  if (!fixed) return s;
  return { ...s, queue: s.queue.map((e) => ({ ...e, step: fixed })), fixedStep: fixed };
}

/**
 * Turns whatever the view passed as `queue` into a session:
 *   - a session (createSession output) → as is;
 *   - an array of keys / StudyItems → practice session;
 *   - buildDailyQueue output ({ reviews, fresh }) → daily session.
 * `keep(key)` drops cards whose items could not be resolved.
 */
export function toSession(queue, { activeShare, bridge, exercise, rng = Math.random, info = () => ({}), cardOf, keep = () => true } = {}) {
  let s;
  if (isSession(queue)) s = queue;
  else if (Array.isArray(queue)) s = createPracticeSession(queue.filter((x) => keep(typeof x === 'string' ? x : x.key)), { exercise, rng, info, cardOf });
  else {
    const reviews = (queue?.reviews || []).filter((r) => keep(`${r.c}:${r.id}`));
    const fresh = (queue?.fresh || []).filter((f) => keep(`${f.c}:${f.id}`));
    const spare = (queue?.spare || []).filter((f) => keep(`${f.c}:${f.id}`));
    s = createSession({ activeShare, bridge, reviews, fresh, spare, rng, info, batch: queue?.batch ?? 0 });
    const fixed = practiceStep(exercise);
    if (fixed) s = { ...s, queue: s.queue.map((e) => (e.kind === 'review' ? { ...e, step: fixed } : e)), fixedStep: fixed };
  }
  if (s.queue.some((e) => !keep(e.key))) s = { ...s, queue: s.queue.filter((e) => keep(e.key)) };
  return s;
}

/**
 * Applies an answer (lib/session.js answer) and keeps a fixed practice step on re-queued cards.
 * Returns { session, events }.
 */
export function advance(session, result, { rng = Math.random } = {}) {
  const entry = current(session);
  if (entry?.step === 'card' && result?.skipped) {
    // Browsing moves only the exercise cursor. No review, rating, or due-date change.
    return { session: { ...session, queue: session.queue.slice(1), done: session.done + 1,
      skipped: (session.skipped || 0) + 1, lastKey: entry.key }, events: [] };
  }
  const { session: next, events } = answerSession(session, result, { rng });
  if (!session.fixedStep) return { session: next, events };
  const queue = next.queue.map((e) => (e.kind === 'review' && e.relearn ? { ...e, step: session.fixedStep } : e));
  return { session: { ...next, queue, fixedStep: session.fixedStep }, events };
}

export { current };

/**
 * Which component renders a step and how. `log` is the review-log mode of what is shown.
 *   intro → { kind: 'intro' }
 *   card → { kind: 'card', direction }
 *   recognition → { kind: 'choice', direction: 'en-ru' | 'ru-en' }
 *   listening → { kind: 'listen', listen: 'choose' }   (choice ru→en when there is no audio)
 *   recall → { kind: 'type', prompt: 'ru' }
 *   sentence → { kind: 'sentence' }
 *   dictation → { kind: 'listen', listen: 'dictation' } (typing from Russian when there is no audio)
 * direction setting: 'en-ru' | 'ru-en' | 'mixed' (random per card).
 */
export function stepView(entry, { direction = 'en-ru', hasAudio = true, rng = Math.random, allowHint = true } = {}) {
  const dir = direction === 'mixed' ? (rng() < 0.5 ? 'en-ru' : 'ru-en') : direction === 'ru-en' ? 'ru-en' : 'en-ru';
  switch (entry?.step) {
    case 'intro': return { kind: 'intro', log: 'card' };
    case 'card': return { kind: 'card', direction: dir, log: 'card' };
    case 'recognition': return { kind: 'choice', direction: dir, log: 'choice' };
    case 'listening':
      return hasAudio ? { kind: 'listen', listen: 'choose', log: 'listen' } : { kind: 'choice', direction: 'ru-en', log: 'choice' };
    case 'dictation':
      return hasAudio ? { kind: 'listen', listen: 'dictation', log: 'listen', allowHint } : { kind: 'type', prompt: 'ru', log: 'type', allowHint };
    case 'listen-sentence':
      return hasAudio ? { kind: 'listen', listen: 'sentence', task: 'translate', log: 'listen', allowHint } : { kind: 'sentence', log: 'sentence', allowHint };
    case 'listen-gap':
      return hasAudio ? { kind: 'listen', listen: 'sentence', task: 'gap', log: 'listen', allowHint } : { kind: 'sentence', log: 'sentence', allowHint };
    case 'sentence': return { kind: 'sentence', log: 'sentence', allowHint };
    case 'recall':
    default:
      return { kind: 'type', prompt: 'ru', log: 'type', allowHint };
  }
}

/** Review-log mode of a step (for display). */
export const modeOf = (step) => MODE_OF[step] ?? 'card';

/**
 * Persistence policy for practice runs (pure): which session events become store writes.
 *   - paused items: nothing; known items: log only (the learner's explicit status wins);
 *   - due card: a full FSRS review (counts as a review today) → write 'review';
 *   - learning item without a card (introduced, not finished): its first FSRS review → 'review';
 *   - never-studied item (status new): practice never enrols it (spec/legacy-app.md «Free tests
 *     silently enrol words»): both outcomes only go to the review log → 'log';
 *   - scheduled but not due: a wrong answer is a forgotten word, so it is rated «Again» once a day → 'review'
 *     (FSRS handles early reviews); the same day again → 'log'. Right answers do not move the schedule.
 * The log rows feed «Повторить ошибки» and «Трудные». Returns [{ ...event, write, daily }].
 */
export function practiceWrites(events, getProgress, now = new Date()) {
  const out = [];
  for (const e of events) {
    if (e.type !== 'review') continue;
    const it = getProgress(e.c, e.id);
    const status = it?.status ?? 'new';
    const wrong = Number(e.rating) === 1;
    if (status === 'paused') continue;
    if (status === 'known') { out.push({ ...e, write: 'log', daily: null }); continue; }
    if (it?.card && isDue(it, now)) out.push({ ...e, write: 'review', daily: 'reviewsDone' });
    else if (!it?.card && status !== 'new') out.push({ ...e, write: 'review', daily: null });
    else {
      const today = it?.card?.last_review && dayKey(new Date(it.card.last_review)) === dayKey(now);
      const missed = wrong && it?.card && !today && !out.some((w) => w.write === 'review' && w.c === e.c && w.id === e.id);
      out.push({ ...e, write: missed ? 'review' : 'log', daily: null });
    }
  }
  return out;
}

/** Numbers for the end screen. */
export function sessionStats(session, { activeMs = null } = {}) {
  const log = session?.log ?? [];
  const words = Object.values(session?.words ?? {});
  const scored = log.filter((r) => r.step !== 'intro' && r.step !== 'card');
  const first=new Map();
  for(const row of scored){
    const key=row.key+'|'+(row.channel||row.step);
    if(!first.has(key))first.set(key,row);
  }
  const independent=[...first.values()].filter(r=>!r.hinted&&!r.retried);
  const cards = log.filter(r => r.step === 'card');
  const againKeys = [...new Set(cards.filter(r => !r.correct).map(r => r.key))];
  const correct = scored.filter((r) => r.correct).length;
  const mistakeKeys = [...new Set(scored.filter((r) => !r.correct).map((r) => r.key))];
  return {
    unassisted:independent.length, firstRight:independent.filter(r=>r.correct).length,
    assisted:scored.filter(r=>r.hinted).length,
    corrections:scored.filter(r=>r.retried).length+scored.filter(r=>!r.retried).filter(r=>first.get(r.key+'|'+(r.channel||r.step))!==r).length,
    deferred:words.filter(w=>w.deferred).length,
    selfRatings: cards.length,
    selfRatedWords: new Set(cards.map(r => r.key)).size,
    skipped: session?.skipped || 0,
    againKeys,
    retryKeys: [...new Set([...mistakeKeys, ...againKeys])],
    answers: scored.length,
    correct,
    pct: scored.length ? Math.round((correct / scored.length) * 100) : null,
    learned: words.filter((w) => w.kind === 'new' && w.rated).length,
    known: log.filter((r) => r.known).length,
    met: log.filter((r) => r.step === 'intro').length, // new words shown
    reviewed: words.filter((w) => w.kind === 'review' && w.rated).length,
    mistakes: scored.length - correct,
    mistakeKeys,
    ms: activeMs ?? log.reduce((n, r) => n + Math.min(ACTIVE_MS_CAP, r.ms || 0), 0),
  };
}

/** How many scheduled items come due by the end of tomorrow and within 7 days. */
export function nextDueCounts(items, now = new Date()) {
  const list = items instanceof Map ? [...items.values()] : Array.from(items || []);
  const day = 86_400_000;
  const tomorrow = endOfDay(new Date(now.getTime() + day));
  const week = endOfDay(new Date(now.getTime() + 7 * day));
  let t = 0;
  let w = 0;
  for (const it of list) {
    if (!it?.card?.due) continue;
    if (!isDue(it, week)) continue;
    w += 1;
    if (new Date(it.card.due).getTime() <= tomorrow.getTime()) t += 1;
  }
  return { tomorrow: t, week: w };
}

/** Exercise chosen for a review card by stability (re-exported for views building their own queues). */
export { chooseExercise };
