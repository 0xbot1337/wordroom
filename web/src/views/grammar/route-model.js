// The grammar route: one path of short steps from A1 to C2 (pipeline/src/lib/grammar-route.js builds the steps).
// Pure logic: where the learner starts, what the next session holds, when a step comes back. No DOM, no signals.
// State in kv `theory`: route = { level, placed, steps: { [step id]: [stage, due day, right, total] }, mine: [...] }.
import { LEVELS, checkGaps, hasKey, isCorrectOption, itemLayout } from './model.js';

/** Days until the next check after each success: the tutor's 2–7–30 rule, then a rare one. */
export const INTERVALS = [1, 2, 7, 30, 90];
/** A step is assumed when the level test puts the learner above it. It is still checked, once. */
export const ASSUMED = -1;
export const PASS = 0.75;
const PER_DAY = 3; // assumed steps checked per day, so gaps below the level come up little by little

export const addDays = (day, n) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** 'new' | 'again' (failed, to be redone) | 'due' | 'assumed' | 'learned' | 'strong' */
export function stepState(record, today) {
  if (!record) return 'new';
  const [stage, due] = record;
  if (stage === 0) return 'again';
  if (due <= today) return 'due';
  if (stage === ASSUMED) return 'assumed';
  return stage >= 3 ? 'strong' : 'learned';
}

/** Start at `level`: everything below is assumed and gets a check spread over the next days, nearest level first. */
export function placeAt(steps, level, today, previous = {}) {
  const at = LEVELS.indexOf(level);
  const records = { ...previous };
  const below = steps.filter((s) => LEVELS.indexOf(s.level) < at && !records[s.id]);
  below.sort((a, b) => LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level));
  below.forEach((s, i) => { records[s.id] = [ASSUMED, addDays(today, 1 + Math.floor(i / PER_DAY)), 0, 0]; });
  return { level, placed: today, steps: records };
}

/** The step to learn now: the first one in the route that is new or failed, from the start level up; then the gaps below. */
export function nextStep(steps, route) {
  const from = Math.max(0, LEVELS.indexOf(route?.level));
  const open = steps.filter((s) => { const r = route?.steps?.[s.id]; return !r || r[0] === 0; });
  // A gap found by a check (stage 0) below the start level comes first: the rest is built on it.
  return open.find((s) => LEVELS.indexOf(s.level) < from && route?.steps?.[s.id]) ?? open.find((s) => LEVELS.indexOf(s.level) >= from) ?? open[0] ?? null;
}

/**
 * Up to `max` steps to check today: learned ones first, then those assumed by the level test (there are hundreds of
 * them, they would take every place); the longest overdue first; two of one lesson only when there is nothing else.
 */
export function dueSteps(steps, route, today, max = 4) {
  const due = steps.filter((s) => { const r = route?.steps?.[s.id]; return r && r[0] !== 0 && r[1] <= today; })
    .sort((a, b) => Number(route.steps[a.id][0] < 0) - Number(route.steps[b.id][0] < 0) || route.steps[a.id][1].localeCompare(route.steps[b.id][1]));
  const lessons = new Set();
  const first = due.filter((s) => !lessons.has(s.lesson) && lessons.add(s.lesson));
  return [...first, ...due.filter((s) => !first.includes(s))].slice(0, max);
}

/** Record of a step after a session. A failed check of an assumed or learned step opens the step again. */
export function record(previous, { ok, total, check = false }, today) {
  const stage = previous?.[0] ?? 0;
  const passed = total > 0 && ok / total >= (check ? 1 : PASS);
  let next;
  if (!passed) next = 0;
  else if (stage === ASSUMED) next = 3;
  else next = check ? Math.min(INTERVALS.length - 1, stage + 1) : Math.max(1, stage);
  return [next, addDays(today, INTERVALS[next]), (previous?.[2] ?? 0) + ok, (previous?.[3] ?? 0) + total];
}

/** Items of a step from the workbook of its lesson: [{ id, ex, item }]. */
export function itemsOf(step, practice) {
  const part = practice?.parts?.[step.part];
  return step.ex.flatMap((id) => {
    const ex = part?.exercises.find((e) => e.id === id);
    if (!ex || ex.selfCheck) return [];
    return (ex.items ?? []).filter(hasKey).map((item) => ({ id: `${ex.id}:${item.n}`, step, ex, item }));
  });
}

export function shuffle(list, rand = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** `n` items taken from different exercises in turn, so a session is not ten sentences of one kind. */
export function sample(items, n, { rand = Math.random, skip = new Set() } = {}) {
  const fresh = items.filter((x) => !skip.has(x.id));
  const groups = new Map();
  for (const x of shuffle(fresh.length >= n ? fresh : items, rand)) groups.set(x.ex.id, [...(groups.get(x.ex.id) ?? []), x]);
  const lists = shuffle([...groups.values()], rand);
  const out = [];
  while (out.length < n && lists.some((l) => l.length)) for (const l of lists) if (l.length && out.length < n) out.push(l.shift());
  return out;
}

export const isChoice = (x) => Boolean(x.item.options?.length);
/** `answer`: index of an option, or the list of typed gaps. */
export const isRight = (x, answer) => (isChoice(x) ? isCorrectOption(x.item, answer) : checkGaps(answer, x.item.answers));

// ---------------------------------------------------------------- level test
// Lessons every textbook has on these levels: the test must not judge a learner by a rare construction.
const CORE = { A1: [1, 2, 6, 18, 20, 21, 26], A2: [1, 2, 6, 9, 10, 18, 20, 21, 26], B1: [2, 3, 4, 7, 8, 9, 10, 12, 33, 34], B2: [4, 5, 8, 11, 12, 16, 18, 29, 33] };

/** Steps the level test may ask about. */
export function testSteps(steps, level) {
  const list = steps.filter((s) => s.level === level);
  const core = list.filter((s) => CORE[level]?.includes(Number(s.id.slice(0, 2))));
  return core.length ? core : list;
}

/** Items for the test: two options are too easy to guess, a whole sentence has too many right versions. */
export const testItems = (items) => {
  const hard = items.filter((x) => (isChoice(x) ? x.item.options.length > 2 : itemLayout(x.item).inline));
  const wide = hard.filter(isChoice);
  return wide.length ? wide : hard.length ? hard : items;
};

/**
 * Best of three on each level, moving up after two right answers and down after two wrong ones.
 * `log` = { B1: [right, wrong] }. Returns { ask: level } or { level } when the start level is found.
 */
export function placement(log, start = 'B1') {
  const verdict = (l) => { const [ok, bad] = log[l] ?? [0, 0]; return ok >= 2 ? 'up' : bad >= 2 ? 'down' : null; };
  let i = Math.max(0, LEVELS.indexOf(start));
  for (let guard = 0; guard < LEVELS.length + 1; guard++) {
    const v = verdict(LEVELS[i]);
    if (!v) return { ask: LEVELS[i] };
    if (v === 'up') {
      if (i === LEVELS.length - 1) return { level: LEVELS[i] };
      if (verdict(LEVELS[i + 1]) === 'down') return { level: LEVELS[i + 1] };
      i++;
    } else {
      if (i === 0 || verdict(LEVELS[i - 1]) === 'up') return { level: LEVELS[i] };
      i--;
    }
  }
  return { level: LEVELS[i] };
}

/** Per level: how many steps hold (learned, strong or assumed and not yet checked). */
export function levelTotals(steps, route, today) {
  return LEVELS.map((level) => {
    const list = steps.filter((s) => s.level === level);
    const states = list.map((s) => stepState(route?.steps?.[s.id], today));
    const count = (...names) => states.filter((x) => names.includes(x)).length;
    return { level, steps: list, states, total: list.length, done: count('learned', 'strong') + list.filter((s, i) => states[i] === 'due' && route.steps[s.id][0] > 0).length, assumed: count('assumed') + list.filter((s, i) => states[i] === 'due' && route.steps[s.id][0] === ASSUMED).length, again: count('again') };
  });
}

/** Keeps the last sentences written by the learner. */
export const keepSentence = (route, sentence, max = 30) => ({ ...route, mine: [sentence, ...(route?.mine ?? [])].slice(0, max) });
