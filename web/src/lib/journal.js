// The journal of study: what was done on each day, by skill. theory.days = { 'YYYY-MM-DD': { [skill]: [amount, ms] } }.
// Words are counted from the review log and are not written here. Every page that speaks of days, minutes or skills
// reads these functions, so two pages cannot disagree.
import { addDays, dayKey, isValidDayKey } from './date.js';

/** Order of the table. unit: forms for the amount; time: the amount is minutes. */
export const SKILLS = [
  { id: 'vocab', label: 'Словарный запас', unit: ['слово', 'слова', 'слов'] },
  { id: 'grammar', label: 'Грамматика', unit: ['задание', 'задания', 'заданий'] },
  { id: 'reading', label: 'Чтение', unit: ['слово', 'слова', 'слов'] },
  { id: 'listening', label: 'Аудирование', time: true },
  { id: 'speaking', label: 'Говорение', time: true },
  { id: 'writing', label: 'Письмо', unit: ['предложение', 'предложения', 'предложений'] },
  { id: 'exam', label: 'Экзамены', unit: ['задание', 'задания', 'заданий'] },
];
const IDS = new Set(SKILLS.map((s) => s.id));
export const KEEP_DAYS = 120;
const CARD_MS = 120_000;

const num = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
const cell = (v) => (Array.isArray(v) ? [num(v[0]), num(v[1])] : [0, 0]);

/** `days` with one more piece of work. */
export function withWork(days, skill, amount, ms, day = dayKey()) {
  if (!IDS.has(skill) || !(num(amount) || num(ms))) return days ?? {};
  const cur = days?.[day] ?? {}, [a, m] = cell(cur[skill]);
  return trimDays({ ...days, [day]: { ...cur, [skill]: [a + Math.round(num(amount)), m + Math.round(num(ms))] } });
}

const trimDays = (days) => Object.fromEntries(Object.entries(days ?? {}).filter(([d, v]) => isValidDayKey(d) && v && typeof v === 'object').sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, KEEP_DAYS));

/** Two devices: the larger number of each cell, so a copy that comes back is never added twice. */
export function mergeDays(a, b) {
  const out = {};
  for (const src of [a, b]) for (const [day, row] of Object.entries(src ?? {})) {
    if (!row || typeof row !== 'object') continue;
    const to = (out[day] ??= {});
    for (const [skill, v] of Object.entries(row)) if (IDS.has(skill)) { const x = cell(to[skill]), y = cell(v); to[skill] = [Math.max(x[0], y[0]), Math.max(x[1], y[1])]; }
  }
  return trimDays(out);
}

/**
 * Everything by day: Map day → { [skill]: [amount, ms] }. The review log gives the words (each once a day) and the
 * time of listening tasks with words; days known only from the route (older profiles) stay as days without numbers.
 */
export function workByDay(log = [], days = {}, routeDates = []) {
  const out = new Map(), words = new Map();
  const at = (d) => { if (!out.has(d)) out.set(d, {}); return out.get(d); };
  for (const [d, row] of Object.entries(days ?? {})) for (const [skill, v] of Object.entries(row ?? {})) if (IDS.has(skill)) at(d)[skill] = cell(v);
  for (const r of log) {
    if (!r || !Number.isFinite(r.t)) continue;
    const d = dayKey(new Date(r.t)), row = at(d), ms = Math.min(CARD_MS, num(Number(r.ms)));
    if (!words.has(d)) words.set(d, new Set());
    words.get(d).add(r.k);
    const skill = r.mode === 'listen' ? 'listening' : 'vocab';
    const cur = row[skill] ?? [0, 0];
    row[skill] = [cur[0], cur[1] + ms];
    row.vocab = [words.get(d).size, row.vocab?.[1] ?? 0];
  }
  for (const d of routeDates) if (isValidDayKey(d)) at(d);
  return out;
}

const sum = (work, keys, skill) => keys.reduce(([a, m], d) => { const [x, y] = cell(work.get(d)?.[skill]); return [a + x, m + y]; }, [0, 0]);
const range = (to, n) => Array.from({ length: n }, (_, i) => addDays(to, -i));

/** Rows of the table: [{ id, label, unit, time, today, week, before, change }]; change in per cent, null without a week before. */
export function skillTable(work, today = dayKey()) {
  const week = range(today, 7), prev = range(addDays(today, -7), 7);
  return SKILLS.map((s) => {
    const of = (keys) => { const [a, ms] = sum(work, keys, s.id); return s.time ? Math.round(ms / 60_000) : a; };
    const now = of(week), before = of(prev);
    return { ...s, today: of([today]), week: now, before, change: before ? Math.round(((now - before) / before) * 100) : null };
  });
}

/** Active time of a day or a list of days, ms. */
export const timeOf = (work, keys) => keys.reduce((n, d) => n + Object.values(work.get(d) ?? {}).reduce((m, v) => m + cell(v)[1], 0), 0);
export const lastDays = range;
/** Days with any study, oldest first. */
export const studiedDays = (work) => [...work.keys()].sort();
