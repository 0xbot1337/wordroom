// The personal plan up to the exam. Pure: days are counted anew from the answers each time, so a missed day is never
// a debt: what was not done is simply weighed again tomorrow. Only the wishes of the learner are stored,
// «prep:<exam>:plan»: { v: 1, kind: 'ce'|'ct'|'both', target, now, week: [minutes Mon…Sun], formats: [topic]|null,
//   mode: 'auto'|MODES, mix: per cent of the daily time for the exam, days: { <date>: { off } | { min } | { extra } }, from }.
import { addDays, dayKey, dayStart, daysBetween, parseDay } from '../../../lib/date.js';
import { dueRules, errorList, ruleCards } from './errors.js';
import { skillStates, topicMastery, weakSkillsOf } from './mastery.js';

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

/** Mode of a day: chosen by the learner, or by the time left and the last break. */
export function modeOf(plan, { daysLeft, gap }) {
  if (daysLeft != null && daysLeft >= 0 && daysLeft <= 7) return 'week';
  if (gap >= 4) return 'back';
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

const count = (minutes, pace) => Math.max(4, Math.round((minutes * 60) / pace / 2) * 2);

/**
 * Days from today: [{ date, minutes, mode, rest, test, blocks: [{ id, kind, minutes, n, topic?, skills? }], changed }].
 * kind: 'due' rules to repeat, 'weak' training of weak skills, 'topic' a kind of task, 'words' vocabulary of the exam,
 * 'test' full variant, 'diag' diagnostics when nothing is known yet.
 */
export function buildPlan(exam, plan, state, { date = null, today = dayKey(), length = 28 } = {}) {
  const out = [], left = date ? daysBetween(today, date) : null;
  const active = [...state.byDay.keys()].filter((d) => d < today).sort();
  const gap = active.length ? daysBetween(active.at(-1), today) - 1 : 0;
  const formats = exam.topics.filter((t) => !plan.formats || plan.formats.includes(t.id));
  // Kinds of tasks by what they can still give: points of the row × the share not yet known, unknown ones first.
  const rows = (exam.structure ?? []).filter((r) => formats.some((t) => t.id === r.topic)).map((r) => {
    const s = state.topics.get(r.topic);
    return { topic: r.topic, gain: r.points * r.count * (1 - (s?.mean ?? 0.4)) * (s ? 1 : 1.3) };
  });
  const turn = new Map(rows.map((r) => [r.topic, 0]));
  const weak = state.weak.filter((s) => formats.some((t) => t.sk?.[s.id])).map((s) => s.id);
  let sinceTest = state.lastTest ? daysBetween(dayKey(new Date(state.lastTest)), today) : 99, k = 0, weakAt = 0;
  const end = left != null && left >= 0 ? Math.min(length, left) : length;
  // The days in which a variant fits best: the longest of each week, unless the learner changed the day.
  for (let i = 0; i < end; i++) {
    const day = addDays(today, i), daysLeft = left == null ? null : left - i;
    const mode = modeOf(plan, { daysLeft, gap: i < 3 ? gap : 0 }), m = PLAN_MODES[mode];
    // The minutes of a day are for all English; `mix` per cent of them belong to the exam, the rest to «Сегодня».
    let minutes = Math.round((minutesOn(plan, day) * (plan.mix ?? 50)) / 500) * 5;
    if (daysLeft === 1 && !plan.days?.[day]) minutes = 0; // the eve of the exam
    if (mode === 'back') minutes = Math.round((minutes * (i === 0 ? 0.5 : i === 1 ? 0.7 : 0.85)) / 5) * 5;
    const row = { date: day, minutes, mode, rest: minutes === 0, test: false, blocks: [], changed: Boolean(plan.days?.[day]), eve: daysLeft === 1 };
    sinceTest++;
    if (row.rest) { out.push(row); continue; }
    const add = (kind, min, extra = {}) => row.blocks.push({ id: `${kind}${extra.topic ? `:${extra.topic}` : ''}`, kind, minutes: min, n: count(min, state.pace), ...extra });
    const known = state.answers.length >= 30;
    if (!known && i === 0) {
      add('diag', Math.min(minutes, 20));
      row.blocks[0].n = 20;
      if (minutes > 25) add('topic', minutes - 20, { topic: pickTopic() });
      out.push(row); continue;
    }
    // A full variant needs two hours, whatever the usual session is: it takes the longest day of the week.
    const own = plan.week[weekday(day)] ?? 0, longest = own === Math.max(...plan.week) && plan.week.lastIndexOf(own) === weekday(day);
    const need = mode === 'week' ? daysLeft >= 3 && daysLeft <= 5 && sinceTest > 6 : m.test && sinceTest >= m.test && longest;
    // A newcomer first gets to know the tasks: two hours of an unknown form say little and discourage.
    if (need && exam.tests?.length && (state.answers.length >= 60 || i >= 7)) {
      add('test', TEST_MINUTES); row.blocks[0].n = (exam.structure ?? []).reduce((n, r) => n + r.count, 0);
      row.test = true; row.minutes = TEST_MINUTES; sinceTest = 0; out.push(row); continue;
    }
    const dueNow = dueRules(state.cards, new Date(dayStart(addDays(day, 1))).getTime() - 1).length + (i === 0 ? state.errors.filter((e) => e.state === 'open').length / 3 : 0);
    const part = { due: dueNow >= 1 ? m.due : 0, weak: weak.length ? m.weak : 0, fresh: m.fresh, words: minutes >= 20 ? m.words : 0 };
    if (!part.due && !part.weak && !part.fresh) part.fresh = 0.5;
    const sum = part.due + part.weak + part.fresh + part.words;
    const min = (x) => Math.max(5, Math.round((minutes * x) / sum / 5) * 5);
    if (part.due) add('due', min(part.due), {});
    if (part.weak) { const skills = Array.from({ length: Math.min(3, weak.length) }, (_, j) => weak[(weakAt + j) % weak.length]); weakAt += 2; add('weak', min(part.weak), { skills: [...new Set(skills)] }); }
    if (part.fresh) add('topic', min(part.fresh), { topic: pickTopic() });
    if (part.words) add('words', min(part.words));
    // Rounded parts must not make the day longer than promised.
    while (row.blocks.length > 1 && row.blocks.reduce((n, b) => n + b.minutes, 0) > minutes + 5) {
      const big = row.blocks.reduce((a, b) => (b.minutes > a.minutes ? b : a));
      if (big.minutes > 5) { big.minutes -= 5; big.n = count(big.minutes, state.pace); } else row.blocks.pop();
    }
    out.push(row); k++;
  }
  return out;

  function pickTopic() {
    const best = rows.reduce((a, r) => { const s = r.gain / (1 + (turn.get(r.topic) ?? 0)); return !a || s > a.s ? { s, r } : a; }, null);
    if (!best) return exam.topics[k % exam.topics.length].id;
    turn.set(best.r.topic, turn.get(best.r.topic) + 1);
    return best.r.topic;
  }
}

const MODE_OF = { due: ['e'], weak: ['w'], diag: ['d'], test: ['t', 'r'] };
/** Blocks of today with what is done already: [{ …block, done, state: 'todo'|'part'|'done' }]. `words`: cards learnt today. */
export function progressOf(blocks, today, words = 0) {
  return blocks.map((b) => {
    const done = b.kind === 'words' ? words : today.filter((e) => (b.kind === 'topic' ? e.topic === b.topic && !['e', 'w', 't'].includes(e.mode) : MODE_OF[b.kind].includes(e.mode))).length;
    return { ...b, done, state: done >= b.n * 0.8 ? 'done' : done ? 'part' : 'todo' };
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

/** Moves the work of one date to another: the first becomes free, the second longer, but never more than twice the usual. */
export function moveDay(plan, from, to) {
  if (from === to) return plan;
  const min = minutesOn(plan, from), there = minutesOn(plan, to), usual = Math.max(...plan.week, 30);
  return { ...plan, days: { ...plan.days, [from]: { off: true }, [to]: { min: Math.min(there + min, usual * 2) } } };
}
export const setDay = (plan, date, minutes) => ({ ...plan, days: { ...plan.days, [date]: minutes ? { min: minutes } : { off: true } } });
export const resetDay = (plan, date) => { const { [date]: _, ...days } = plan.days ?? {}; return { ...plan, days }; };
/** Changes of past days are of no use: the value stays small. */
export const tidyPlan = (plan, today = dayKey()) => ({ ...plan, days: Object.fromEntries(Object.entries(plan.days ?? {}).filter(([d]) => d >= addDays(today, -7))) });
