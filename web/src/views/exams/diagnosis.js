// Where the learner stands before an exam: weak topics, a timetable up to the date, a cautious forecast and the
// history of full tests. Pure; the records are described in progress.js.
import { addDays, daysBetween } from '../../lib/date.js';
import { mistakes, percent, rechecks, setResult, testResult, topicSummary } from './progress.js';

/** Topics: { topic, done, sets, average, mistakes, again, state: 'weak' | 'ok' | 'strong' | 'new' }, the weakest first, new ones last. */
export function topicStates(theory, exam, now = Date.now()) {
  return exam.topics.map((topic) => {
    const s = topicSummary(theory, exam.id, topic);
    const last = (topic.sets ?? []).map((x) => setResult(theory, exam.id, topic.id, x.id)).filter(Boolean);
    const total = last.reduce((n, r) => n + r.total, 0), right = total ? percent(last.reduce((n, r) => n + r.ok, 0), total) : null;
    return { topic, ...s, right, again: rechecks(theory, exam.id, topic.id, now).length, state: right == null ? 'new' : right < 65 || s.mistakes >= 5 ? 'weak' : right < 85 ? 'ok' : 'strong' };
  }).filter((t) => t.sets).sort((a, b) => (a.right ?? 101) - (b.right ?? 101) || b.mistakes - a.mistakes);
}

/**
 * Forecast in percent: { from, to, by: 'tests' | 'topics' } or null while there is too little to judge by.
 * Last three full tests, or the topics when at least half of them were tried; the range is wide on purpose.
 */
export function forecast(theory, exam) {
  const log = attempts(theory, exam).slice(0, 3);
  if (log.length) {
    const mid = log.reduce((n, a) => n + a.percent, 0) / log.length, wide = log.length > 2 ? 6 : 10;
    return { from: Math.max(0, Math.round(mid - wide)), to: Math.min(100, Math.round(mid + wide)), by: 'tests', n: log.length };
  }
  const seen = topicStates(theory, exam).filter((t) => t.right != null);
  if (seen.length < 3 || seen.length < exam.topics.length / 2) return null;
  // In an exam there are no hints and little time, so the middle of the range is a little below the practice.
  const mid = seen.reduce((n, t) => n + t.right, 0) / seen.length - 5;
  return { from: Math.max(0, Math.round(mid - 12)), to: Math.min(100, Math.round(mid + 12)), by: 'topics', n: seen.length };
}

/** Every kept attempt at full tests, the latest first: { test, title, at, points, max, scaled, minutes, percent, change }. */
export function attempts(theory, exam) {
  const tests = theory?.exams?.[exam.id]?.tests ?? {};
  const all = Object.keys(tests).flatMap((id) => testResult(theory, exam.id, id).log.map((l) => ({ ...l, test: id, title: exam.tests?.find((t) => t.id === id)?.title ?? 'Случайный вариант', percent: percent(l.points, l.max) }))).sort((a, b) => a.at - b.at);
  return all.map((a, i) => ({ ...a, change: i ? a.percent - all[i - 1].percent : null })).reverse();
}

/**
 * Timetable by weeks: [{ from, to, topics: […], test: bool, rest: bool }]. Weak topics come first and once more
 * closer to the end, a full test every second week and in the last two.
 */
export function timetable(theory, exam, date, today, now = Date.now()) {
  if (!date) return [];
  const days = daysBetween(today, date);
  if (days <= 0) return [];
  const weeks = Math.min(16, Math.max(1, Math.ceil(days / 7))), states = topicStates(theory, exam, now);
  const need = [...states.filter((t) => t.state === 'weak'), ...states.filter((t) => t.state === 'new'), ...states.filter((t) => t.state === 'ok' && t.done < t.sets)];
  const again = states.filter((t) => t.state === 'weak');
  const study = Math.max(1, weeks - 1), size = Math.max(1, Math.ceil((need.length + again.length) / study));
  const queue = [...need, ...again].map((t) => t.topic);
  return Array.from({ length: weeks }, (_, i) => ({
    from: addDays(today, i * 7), to: i === weeks - 1 ? date : addDays(today, i * 7 + 6),
    topics: weeks > 1 && i === weeks - 1 ? [] : queue.slice(i * size, i === study - 1 ? undefined : (i + 1) * size).filter((t, k, list) => list.indexOf(t) === k),
    test: i >= weeks - 2 || i % 2 === 1, rest: weeks > 1 && i === weeks - 1,
  }));
}

/** Pages of the notebook: topics with open mistakes or corrected ones to check, the fullest first. */
export const notebook = (theory, exam, now = Date.now()) => exam.topics
  .map((topic) => ({ topic, open: mistakes(theory, exam.id, topic.id), again: rechecks(theory, exam.id, topic.id, now) }))
  .filter((t) => t.open.length || t.again.length).sort((a, b) => b.open.length - a.open.length || b.again.length - a.again.length);
