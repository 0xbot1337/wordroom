// The personal plan up to the exam. Pure: days are counted anew from the answers each time, so a missed day is never
// a debt: what was not done is simply weighed again tomorrow, and what was done goes to the back of the queue. Only the
// wishes of the learner are stored, «prep:<exam>:plan»: { v: 1, kind: 'ce'|'ct'|'both', target, now, week: [minutes Mon…Sun], formats: [topic]|null,
//   mode: 'auto'|MODES, mix: per cent of the daily time for the exam, days: { <date>: { off } | { min } | { extra } }, from }.
import { addDays, dayKey, dayStart, daysBetween, parseDay } from '../../../lib/date.js';
import { dueRules, errorList, ruleCards } from './errors.js';
import { skillStates, topicMastery, weakSkillsOf } from './mastery.js';
import { PER_RULE, diagnosticSize } from './pick.js';
import { inSkill } from './skills.js';

export const PLAN_MODES = {
  long: { title: 'Спокойный темп', text: 'Темы по порядку, повторение, вариант раз в три недели', test: 21, due: 0.25, weak: 0.3, fresh: 0.3, words: 0.15 },
  intense: { title: 'Интенсивно', text: 'Больше слабых мест, вариант каждую неделю', test: 7, due: 0.3, weak: 0.4, fresh: 0.2, words: 0.1 },
  month: { title: 'Последний месяц', text: 'Слабые темы и вариант каждую неделю', test: 7, due: 0.35, weak: 0.4, fresh: 0.15, words: 0.1 },
  week: { title: 'Последняя неделя', text: 'Повторение ошибок, один вариант, отдых накануне', test: 0, due: 0.55, weak: 0.3, fresh: 0, words: 0.15 },
  keep: { title: 'Поддержание формы', text: 'Повторение и немного нового', test: 30, due: 0.45, weak: 0.25, fresh: 0.15, words: 0.15 },
  back: { title: 'После перерыва', text: 'Первые занятия короче обычных', test: 0, due: 0.5, weak: 0.3, fresh: 0.1, words: 0.1 },
};
export const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
export const SESSION = [0, 15, 20, 30, 45, 60, 90, 120];
export const defaultPlan = () => ({ v: 1, kind: 'both', target: null, now: null, week: [30, 30, 30, 30, 30, 30, 0], formats: null, mode: 'auto', mix: 50, days: {} });
export const isPlan = (p) => Boolean(p) && Array.isArray(p.week) && p.week.length === 7;

const weekday = (date) => (parseDay(date).getDay() + 6) % 7;
/** Minutes a full variant takes with the review of mistakes. */
export const TEST_MINUTES = 120;
/** Seconds one task takes with its explanation, until the learner's own pace is known. */
const PACE = 55;

/** Mode of a day: chosen by the learner, or by the time left and the last break. `back`: one of the first days after it. */
export function modeOf(plan, { daysLeft, back }) {
  if (daysLeft != null && daysLeft >= 0 && daysLeft <= 7) return 'week';
  if (back) return 'back';
  if (plan.mode && plan.mode !== 'auto' && PLAN_MODES[plan.mode]) return plan.mode;
  if (daysLeft == null || daysLeft < 0) return 'keep';
  return daysLeft <= 31 ? 'month' : 'long';
}

/** Minutes of a date with the learner's changes. */
export function minutesOn(plan, date) {
  const own = plan.days?.[date];
  if (own?.off) return 0;
  return (own?.min ?? plan.week[weekday(date)] ?? 0) + (own?.extra ?? 0);
}

/** Importance of a skill: the points of the tasks it is met in. `coverage`: { topic: { skill: tasks } } of the index. */
export function skillWeights(exam) {
  const out = new Map();
  for (const row of exam.structure ?? []) {
    const sk = exam.topics?.find((t) => t.id === row.topic)?.sk ?? {}, all = Object.values(sk).reduce((a, b) => a + b, 0);
    for (const [id, n] of Object.entries(sk)) out.set(id, (out.get(id) ?? 0) + (row.points * row.count * n) / (all || 1));
  }
  return out;
}

/** What the plan is built from; counted once for a page. */
export function planState(exam, events, now = Date.now()) {
  const answers = events.filter((e) => e.kind === 'answer' && e.at <= now);
  const skills = skillStates(answers, now), topics = topicMastery(answers, now), weights = skillWeights(exam);
  const cards = ruleCards(events, { now });
  const byDay = new Map();
  for (const e of answers) { const d = dayKey(new Date(e.at)); byDay.set(d, [...(byDay.get(d) ?? []), e]); }
  const timed = answers.filter((e) => e.seconds >= 3).map((e) => e.seconds).sort((a, b) => a - b);
  return {
    answers, skills, topics, cards, byDay, errors: errorList(events, now),
    weak: weakSkillsOf(skills, (id) => 1 + (weights.get(id) ?? 0)),
    pace: timed.length >= 30 ? Math.min(150, Math.max(25, timed[Math.floor(timed.length / 2)] + 20)) : PACE,
    lastTest: Math.max(0, ...answers.filter((e) => e.mode === 't' || e.mode === 'r').map((e) => e.at)),
  };
}

const count = (minutes, pace) => Math.max(MIN_BLOCK, Math.round((minutes * 60) / pace / 2) * 2);
/** The smallest block; fewer answers to a kind of task do not count as a day of work on it. */
const MIN_BLOCK = 4;
/** A block is done when this share of its tasks has an answer. */
const ENOUGH = 0.8;
/** Days in which work done moves a kind of task or a skill to the back of the queue. */
const MEMORY = 14;
/** The first days after a break, as shares of the usual time. */
const RETURN = [0.5, 0.7, 0.85];

/** What the answers of a day were spent on: kinds of tasks and the skills of the rounds «Слабые темы». */
function spentOn(answers = []) {
  const topics = new Map(), skills = new Set();
  for (const e of answers) {
    if (e.mode === 'w') skills.add(e.skills[0]); else if (e.mode === 'x' || e.mode === 'p') topics.set(e.topic, (topics.get(e.topic) ?? 0) + 1);
  }
  return { topics: [...topics].filter(([, n]) => n >= MIN_BLOCK).map(([id]) => id), skills: [...skills].filter(Boolean) };
}

/** Days since the learner came back after a break. A day off by the plan is not a missed one, but two empty weeks always are. */
function sinceReturn(plan, active, today) {
  for (let i = active.length; i > 0; i--) {
    const day = active[i] ?? today, gap = daysBetween(active[i - 1], day) - 1;
    if (gap < 4) continue;
    let missed = gap >= 14 ? 4 : 0;
    for (let k = 1; k <= gap && missed < 4; k++) if (minutesOn(plan, addDays(active[i - 1], k)) > 0) missed++;
    if (missed >= 4) return daysBetween(day, today);
  }
  return Infinity;
}

/** Days between two full variants at least, and days a variant may move from its usual one. */
export const VARIANT_GAP = 6;
/**
 * The usual day whose full variant falls on `day`, or null. A variant needs two hours, whatever the usual session is: it
 * takes the longest day of the usual week. When the learner has freed or shortened that day, the variant moves to the
 * nearest day changed by the learner that is as long, also across the end of the week. Changes of other days do not touch it.
 */
function variantDay(plan, day, today) {
  const top = Math.max(...plan.week);
  if (!top) return null;
  const sameWeek = addDays(day, plan.week.lastIndexOf(top) - weekday(day));
  const takes = (usual) => {
    if (minutesOn(plan, usual) >= top) return usual;
    const far = (d) => Math.abs(daysBetween(usual, d));
    return Array.from({ length: 2 * VARIANT_GAP + 1 }, (_, i) => addDays(usual, i - VARIANT_GAP)).filter((d) => d >= today && plan.days?.[d] && minutesOn(plan, d) >= top)
      .sort((a, b) => far(a) - far(b))[0] ?? null;
  };
  return [sameWeek, addDays(sameWeek, -7), addDays(sameWeek, 7)].find((usual) => takes(usual) === day) ?? null;
}

/**
 * Days from today: [{ date, minutes, mode, rest, test, blocks: [{ id, kind, minutes, n, topic?, skills? }], changed }].
 * kind: 'due' rules to repeat, 'weak' training of weak skills, 'topic' a kind of task, 'words' vocabulary of the exam,
 * 'test' full variant, 'diag' diagnostics when nothing is known yet.
 */
export function buildPlan(exam, plan, state, { date = null, today = dayKey(), length = 28 } = {}) {
  const out = [], left = date ? daysBetween(today, date) : null;
  const active = [...state.byDay.keys()].filter((d) => d < today).sort();
  const since = sinceReturn(plan, active, today);
  const formats = exam.topics.filter((t) => !plan.formats || plan.formats.includes(t.id));
  // Kinds of tasks by what they can still give: points of the row × the share not yet known, unknown ones first.
  const rows = (exam.structure ?? []).filter((r) => formats.some((t) => t.id === r.topic)).map((r) => {
    const s = state.topics.get(r.topic);
    return { topic: r.topic, gain: r.points * r.count * (1 - (s?.mean ?? 0.4)) * (s ? 1 : 1.3) };
  });
  const weak = state.weak.filter((s) => formats.some((t) => t.sk?.[s.id]));
  // Work of the past and of the days planned here: today's plan must go on where yesterday's ended.
  const spent = new Map(active.filter((d) => d >= addDays(today, -MEMORY)).map((d) => [d, spentOn(state.byDay.get(d))]));
  const times = (day, test) => { const from = addDays(day, -MEMORY); let n = 0; for (const [d, x] of spent) if (d >= from && d < day && test(x)) n++; return n; };
  const tasksOf = (skill) => Math.min(PER_RULE, exam.topics.reduce((n, t) => n + (t.sk?.[skill] ?? 0), 0));
  const diag = diagnosticSize(exam, 'quick'), known = state.answers.length >= diag * ENOUGH;
  let lastTest = state.lastTest ? dayKey(new Date(state.lastTest)) : null, k = 0;
  let lastTurn = lastTest && (variantDay(plan, lastTest, lastTest) ?? lastTest); // the usual day of that variant
  const end = left != null && left >= 0 ? Math.min(length, left) : length;
  for (let i = 0; i < end; i++) {
    const day = addDays(today, i), daysLeft = left == null ? null : left - i;
    if (i) {
      // Today counts by its answers as soon as there are any, a day to come by its plan.
      const real = i === 1 && state.byDay.get(today), blocks = out[i - 1].blocks;
      spent.set(addDays(day, -1), real ? spentOn(real) : { topics: blocks.filter((b) => b.kind === 'topic').map((b) => b.topic), skills: blocks.flatMap((b) => b.skills ?? []) });
    }
    const mode = modeOf(plan, { daysLeft, back: since + i < RETURN.length }), m = PLAN_MODES[mode];
    // The minutes of a day are for all English; `mix` per cent of them belong to the exam, the rest to «Сегодня».
    let minutes = Math.round((minutesOn(plan, day) * (plan.mix ?? 50)) / 500) * 5;
    if (daysLeft === 1 && !plan.days?.[day]) minutes = 0; // the eve of the exam
    if (mode === 'back') minutes = Math.round((minutes * RETURN[since + i]) / 5) * 5;
    const row = { date: day, minutes, mode, rest: minutes === 0, test: false, blocks: [], changed: Boolean(plan.days?.[day]), eve: daysLeft === 1 };
    if (row.rest) { out.push(row); continue; }
    const add = (kind, min, extra = {}) => row.blocks.push({ id: `${kind}${extra.topic ? `:${extra.topic}` : ''}`, kind, minutes: min, n: count(min, state.pace), ...extra });
    if (!known && i === 0) {
      add('diag', Math.min(minutes, 20));
      row.blocks[0].n = diag;
      if (minutes > 25) add('topic', minutes - 20, { topic: pickTopic(day) });
      out.push(row); continue;
    }
    const usual = variantDay(plan, day, today);
    const rested = !lastTest || daysBetween(lastTest, day) >= VARIANT_GAP;
    // Turns are counted in weeks between the usual days: a moved variant neither skips a turn nor shifts the next ones.
    const turn = () => !lastTurn || Math.round(daysBetween(lastTurn, usual) / 7) >= Math.ceil((m.test - 1) / 7);
    const need = rested && (mode === 'week' ? daysLeft >= 3 && daysLeft <= 5 : m.test && usual && turn());
    // A newcomer first gets to know the tasks: two hours of an unknown form say little and discourage.
    if (need && exam.tests?.length && (state.answers.length >= 60 || i >= 7)) {
      add('test', TEST_MINUTES); row.blocks[0].n = (exam.structure ?? []).reduce((n, r) => n + r.count, 0);
      row.test = true; row.minutes = TEST_MINUTES; lastTest = day; lastTurn = usual ?? day; out.push(row); continue;
    }
    // A round of repetition has a few tasks for every rule: with few rules the time goes to the other blocks.
    const most = dueRules(state.cards, parseDay(day)).reduce((n, c) => n + tasksOf(c.skill), 0), enough = Math.max(5, Math.ceil((most * state.pace) / 300) * 5);
    const part = { due: most ? m.due : 0, weak: weak.length ? m.weak : 0, fresh: m.fresh, words: minutes >= 20 ? m.words : 0 };
    if (!part.weak && !part.fresh && (!part.due || enough < minutes / 2)) part.fresh = part.due ? 0.3 : 0.5;
    let time = minutes, sum = part.due + part.weak + part.fresh + part.words;
    const min = (x) => Math.max(5, Math.round((time * x) / sum / 5) * 5);
    if (part.due) {
      const own = Math.min(enough, min(part.due));
      add('due', own);
      row.blocks[0].n = Math.min(row.blocks[0].n, most);
      if (own === enough) { time -= own; sum -= part.due; }
    }
    if (part.weak) add('weak', min(part.weak), { skills: pickWeak(day) });
    if (part.fresh) add('topic', min(part.fresh), { topic: pickTopic(day) });
    if (part.words) add('words', min(part.words));
    // Rounded parts must not make the day longer than promised.
    while (row.blocks.length > 1 && row.blocks.reduce((n, b) => n + b.minutes, 0) > minutes + 5) {
      const big = row.blocks.reduce((a, b) => (b.minutes > a.minutes ? b : a));
      if (big.minutes > 5) { big.minutes -= 5; big.n = big.kind === 'due' ? Math.min(most, count(big.minutes, state.pace)) : count(big.minutes, state.pace); } else row.blocks.pop();
    }
    out.push(row); k++;
  }
  return out;

  // The gain is shared among the days of work: after each of them the next kind of task or skill gets nearer.
  function pickTopic(day) {
    const best = rows.reduce((a, r) => { const s = r.gain / (1 + times(day, (x) => x.topics.includes(r.topic))); return !a || s > a.s ? { s, r } : a; }, null);
    return best ? best.r.topic : exam.topics[k % exam.topics.length].id;
  }
  function pickWeak(day) {
    return weak.map((s) => ({ id: s.id, s: s.score / (1 + times(day, (x) => x.skills.some((id) => inSkill(id, s.id)))) })).sort((a, b) => b.s - a.s).slice(0, 3).map((s) => s.id);
  }
}

const MODE_OF = { due: ['e'], weak: ['w'], diag: ['d'], test: ['t', 'r'] };
/** Blocks of today with what is done already: [{ …block, done, state: 'todo'|'part'|'done' }]. `words`: cards learnt today. */
export function progressOf(blocks, today, words = 0) {
  return blocks.map((b) => {
    const done = b.kind === 'words' ? words : today.filter((e) => (b.kind === 'topic' ? e.topic === b.topic && !['e', 'w', 't'].includes(e.mode) : MODE_OF[b.kind].includes(e.mode))).length;
    return { ...b, done, state: done >= b.n * ENOUGH ? 'done' : done ? 'part' : 'todo' };
  });
}

/** Today must not change under the learner's hands: it is planned from what was known when the day began. */
export function todayPlan(exam, plan, events, { date = null, today = dayKey(), words = 0 } = {}) {
  const start = new Date(dayStart(today)).getTime();
  const before = planState(exam, events.filter((e) => e.at < start), start);
  const day = buildPlan(exam, plan, before, { date, today, length: 1 })[0] ?? null;
  const done = events.filter((e) => e.kind === 'answer' && e.at >= start && dayKey(new Date(e.at)) === today);
  return day && { ...day, blocks: progressOf(day.blocks, done, words) };
}

/** Moves the work of one date to another: the first becomes free, the second longer, up to twice the usual or what it had. */
export function moveDay(plan, from, to) {
  if (from === to) return plan;
  const min = minutesOn(plan, from), there = minutesOn(plan, to), usual = Math.max(...plan.week, 30);
  return { ...plan, days: { ...plan.days, [from]: { off: true }, [to]: { min: Math.max(there, Math.min(there + min, usual * 2)) } } };
}
/**
 * Dates of full variants that leave the calendar when `plan` becomes `next`. One that only comes earlier or later,
 * between its old neighbours, is not lost: each new date stands for one old date. Counted up to the exam; without its date
 * further than the days shown, so that the end of the calendar looks like no loss.
 */
export function lostVariants(exam, plan, next, state, { date = null, today = dayKey(), length = 56 } = {}) {
  const left = date ? daysBetween(today, date) : -1, far = left >= 0 ? left : length;
  const datesOf = (p) => buildPlan(exam, p, state, { date, today, length: far + 42 }).filter((d) => d.test).map((d) => d.date);
  const before = datesOf(plan), after = datesOf(next), fresh = after.filter((d) => !before.includes(d));
  return before.filter((d, i) => {
    if (after.includes(d)) return false;
    const n = fresh.findIndex((x) => Math.abs(daysBetween(d, x)) <= VARIANT_GAP || (x > (before[i - 1] ?? '') && x < (before[i + 1] ?? '9')));
    if (n >= 0) fresh.splice(n, 1);
    return n < 0 && daysBetween(today, d) < far;
  });
}
export const setDay = (plan, date, minutes) => ({ ...plan, days: { ...plan.days, [date]: minutes ? { min: minutes } : { off: true } } });
export const resetDay = (plan, date) => { const { [date]: _, ...days } = plan.days ?? {}; return { ...plan, days }; };
/** Changes of past days are of no use: the value stays small. */
export const tidyPlan = (plan, today = dayKey()) => ({ ...plan, days: Object.fromEntries(Object.entries(plan.days ?? {}).filter(([d]) => d >= addDays(today, -7))) });
