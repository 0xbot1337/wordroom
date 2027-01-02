// The log of the exam preparation as signals: what the pages read and how an answer gets in.
import { computed } from '@preact/signals';
import { dayKey } from '../../../lib/date.js';
import { prep, savePrep, settings } from '../../../lib/store.js';
import { MAX_ATTEMPTS, answerRow, appendRows, attemptValue, attemptsOf, eventsOf, markRow } from './log.js';
import { defaultPlan, isPlan, planState, tidyPlan } from './plan.js';

const DEVICE = 'wordroom:device:v1';
let memory = null;
/** A random name of this browser: only its tabs write into its own pieces of the log. */
function device() {
  const make = () => Array.from({ length: 8 }, () => Math.floor(Math.random() * 36).toString(36)).join('');
  try {
    const saved = localStorage.getItem(DEVICE);
    if (/^[a-z0-9]{4,16}$/.test(saved ?? '')) return saved;
    memory ??= make();
    localStorage.setItem(DEVICE, memory);
  } catch { memory ??= make(); }
  return memory;
}

const cache = new Map();
/** One computed value per exam, recounted only when the log changes. */
function per(name, make) {
  return (exam) => {
    const key = `${name}:${exam}`;
    if (!cache.has(key)) cache.set(key, computed(() => make(exam)));
    return cache.get(key).value;
  };
}
export const events = per('events', (exam) => eventsOf(prep.value, exam));
export const attemptList = per('tries', (exam) => attemptsOf(prep.value, exam));
export const savedPlan = per('plan', (exam) => { const p = prep.value.get(`${exam}:plan`); return isPlan(p) ? { ...defaultPlan(), ...p } : null; });

let counted = { events: null, exam: null, hour: 0, value: null };
/** Skills, rules, mistakes: everything derived, kept until the log or the hour changes. */
export function prepState(exam, now = Date.now()) {
  const list = events(exam.id), hour = Math.floor(now / 3_600_000);
  if (counted.events !== list || counted.exam !== exam || counted.hour !== hour) counted = { events: list, exam, hour, value: planState(exam, list, now) };
  return counted.value;
}

export function record(exam, rows) {
  if (!rows.length) return;
  const { set, drop } = appendRows(prep.peek(), exam, device(), rows);
  savePrep(set, drop);
}
/** One answered question: `q` as the exam pages hold it, `topic` and `id` as in «Мои ошибки». */
export const rowOf = ({ q, topic, id = q.id, value, right, blank = false, confidence = 0, guess = false, hint = false, bySkill = false, seconds = 0, mode, at }) => answerRow({
  at, topic, id, right, blank, skills: q.item.sk ?? [], level: q.item.level, confidence, guess, hint, bySkill, seconds, mode,
  chosen: typeof value === 'string' || Number.isInteger(value) ? value : null, options: (q.item.options ?? q.item.parts)?.length ?? 0, version: q.item.v ?? '',
});
export const recordAnswer = (exam, answer) => record(exam, [rowOf(answer)]);
export const recordMark = (exam, topic, id, reason) => record(exam, [markRow({ topic, id, reason })]);

export function recordAttempt(exam, value) {
  const id = `${Math.floor(value.at / 1000).toString(36)}-${device().slice(0, 4)}`;
  const old = attemptsOf(prep.peek(), exam).slice(MAX_ATTEMPTS - 1).map((a) => `${exam}:try:${a.id}`);
  savePrep([[`${exam}:try:${id}`, attemptValue(value)]], old);
  return id;
}
export const removeAttempt = (exam, id) => savePrep([], [`${exam}:try:${id}`]);

export function savePlan(exam, patch) {
  const old = prep.peek().get(`${exam}:plan`), base = isPlan(old) ? { ...defaultPlan(), ...old } : { ...defaultPlan(), from: dayKey() };
  savePrep([[`${exam}:plan`, tidyPlan({ ...base, ...(typeof patch === 'function' ? patch(base) : patch) })]]);
}
export const dropPlan = (exam) => savePrep([], [`${exam}:plan`]);
export const examDate = (exam) => (settings.value.exam?.id === exam ? settings.value.exam.date : null) ?? null;
