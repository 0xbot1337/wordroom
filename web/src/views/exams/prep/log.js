// Every answer to an exam task, one short row each. All the numbers of the preparation (skills, map, mistakes, plan,
// forecast) are counted from this log and never stored, so they cannot disagree with each other. Pure.
//
// Synced keys «prep:<exam>:log:<device>:<n>»: { v: 1, rows: […], updatedAt }. Only the device that made a chunk writes
// into it, so two devices never overwrite each other; the tabs of one browser tell each other every change (lib/store.js).
// Rows:
//   [s, topic, item, right 1|0|-1 (left blank), skills «a,b», level 0–4, confidence 0–5, seconds, chosen, mode, flags, options, version]
//     flags: 1 a hint was open, 2 «Я угадал», 4 the tasks of the round were picked by a skill (older rows do not say it)
//   ['m', s, topic, item, reason]     what the learner says about an own mistake
// s: seconds since 2026. Items of full variants are «test:<test>:<item>» as in progress.js.
const EPOCH = Date.UTC(2026, 0, 1);
export const CHUNK_ROWS = 400;
const CHUNK_BYTES = 44 * 1024;
/** Chunks one device keeps: about 12 000 answers, more than a year of daily work. */
export const MAX_CHUNKS = 30;

/** Where the answer was given. */
export const MODES = {
  p: 'набор', x: 'вперемешку', e: 'ошибки', w: 'слабые темы', d: 'диагностика', c: 'проверка темы', t: 'вариант', r: 'случайный вариант', f: 'свободный вариант',
};
export const LEVEL = { easy: 1, medium: 2, hard: 3, top: 4 };
/** Confidence before the key is shown; 0 means that the learner was not asked. */
export const CONFIDENCE = [null, 'Не знаю', 'Угадываю', 'Сомневаюсь', 'Почти уверен', 'Уверен'];
export const REASONS = {
  rule: 'Не знал правило', words: 'Перепутал слова', text: 'Не понял текст', care: 'По невнимательности', guess: 'Угадал', typo: 'Опечатка',
};
const HINT = 1, GUESS = 2, BY_SKILL = 4;

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const sec = (ms) => Math.max(1, Math.round((ms - EPOCH) / 1000));
const ms = (s) => EPOCH + s * 1000;
const clip = (v) => (typeof v === 'string' ? v.slice(0, 48) : Number.isInteger(v) ? v : null);

export function answerRow({ at = Date.now(), topic, id, right, blank = false, skills = [], level, confidence = 0, seconds = 0, chosen = null, mode = 'p', hint = false, guess = false, bySkill = false, options = 0, version = '' }) {
  return [sec(at), topic, id, blank ? -1 : right ? 1 : 0, skills.slice(0, 3).join(','), LEVEL[level] ?? 0, confidence, Math.min(1800, Math.max(0, Math.round(seconds))), clip(chosen), mode, (hint ? HINT : 0) | (guess ? GUESS : 0) | (bySkill ? BY_SKILL : 0), options, version];
}
export const markRow = ({ at = Date.now(), topic, id, reason }) => ['m', sec(at), topic, id, reason];

const isAnswer = (r) => Array.isArray(r) && r.length >= 10 && Number.isFinite(r[0]) && typeof r[1] === 'string' && typeof r[2] === 'string' && [1, 0, -1].includes(r[3]) && typeof r[4] === 'string';
const isMark = (r) => Array.isArray(r) && r[0] === 'm' && Number.isFinite(r[1]) && typeof r[2] === 'string' && typeof r[3] === 'string' && Object.hasOwn(REASONS, r[4]);

function decode(r) {
  if (isMark(r)) return { kind: 'mark', at: ms(r[1]), topic: r[2], id: r[3], reason: r[4] };
  if (!isAnswer(r)) return null;
  return {
    kind: 'answer', at: ms(r[0]), topic: r[1], id: r[2], right: r[3] === 1, blank: r[3] === -1, skills: r[4] ? r[4].split(',') : [], level: r[5] || 2,
    confidence: r[6] || 0, seconds: r[7] || 0, chosen: r[8] ?? null, mode: r[9], hint: Boolean(r[10] & HINT), guess: Boolean(r[10] & GUESS), bySkill: Boolean(r[10] & BY_SKILL), options: r[11] || 0, version: r[12] ?? '',
  };
}

const logPrefix = (exam) => `${exam}:log:`;
const chunkNo = (key) => Number(key.slice(key.lastIndexOf(':') + 1));

/** All events of an exam, the oldest first. `store`: Map of the values behind the «prep:» keys. */
export function eventsOf(store, exam) {
  const out = [], seen = new Set();
  for (const [key, value] of store) {
    if (!key.startsWith(logPrefix(exam)) || !isObj(value) || !Array.isArray(value.rows)) continue;
    for (const row of value.rows) {
      const e = decode(row);
      if (!e) continue;
      // A guest profile moved into an account may bring the same row twice.
      const k = `${e.kind}|${e.at}|${e.topic}|${e.id}`;
      if (!seen.has(k)) { seen.add(k); out.push(e); }
    }
  }
  out.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  // «Я угадал» pressed after the answer: the answer before the mark is a guess for skills and repetition, not for the forecast.
  const last = new Map();
  for (const e of out) {
    const k = `${e.topic}|${e.id}`;
    if (e.kind === 'answer') last.set(k, e); else if (e.reason === 'guess' && last.has(k)) last.get(k).guess = true;
  }
  return out;
}
export const answersOf = (events) => events.filter((e) => e.kind === 'answer');

/** Where new rows go: { set: [[key, value]…], drop: [keys of the oldest chunks] }. */
export function appendRows(store, exam, device, rows) {
  const mine = [...store.keys()].filter((k) => k.startsWith(`${logPrefix(exam)}${device}:`)).sort((a, b) => chunkNo(a) - chunkNo(b));
  let no = mine.length ? chunkNo(mine.at(-1)) : 1;
  const nameOf = (n) => `${logPrefix(exam)}${device}:${n}`;
  const set = new Map();
  let list = [...(store.get(nameOf(no))?.rows ?? [])], size = JSON.stringify(list).length;
  for (const row of rows) {
    const bytes = JSON.stringify(row).length * 2; // Cyrillic in typed answers takes two bytes a letter
    if (list.length >= CHUNK_ROWS || size + bytes > CHUNK_BYTES) { no += 1; list = []; size = 0; }
    list.push(row); size += bytes;
    set.set(nameOf(no), { v: 1, rows: list });
  }
  const all = [...new Set([...mine, ...set.keys()])];
  return { set: [...set], drop: all.slice(0, Math.max(0, all.length - MAX_CHUNKS)) };
}

/** Rows of two copies of one chunk, each once: all of `a`, then what only `b` has. */
export function joinRows(a, b) {
  const has = new Set((a ?? []).map((r) => JSON.stringify(r)));
  return [...(a ?? []), ...(b ?? []).filter((r) => !has.has(JSON.stringify(r)))];
}

// ---------------------------------------------------------------- attempts at full variants
/** «prep:<exam>:try:<id>»: one attempt with every answer, to look at it again and to compare. `ids`: the tasks of a random variant (model.js idsOf). */
export function attemptValue({ test, title, seed = null, ids = null, at, minutes, allowed, points, max, scaled, strict, auto, tasks, rows, seen, version = '' }) {
  return { v: 1, test, title, seed, ...(ids ? { ids } : {}), at, minutes, allowed, points, max, scaled, strict: Boolean(strict), auto: Boolean(auto), tasks, rows, seen, version };
}
/** A row of a variant that was given up. `blind`: no answer or a click without reading. */
export const unfinishedRow = (row, blind) => row.map((x, i) => (i === 9 ? 'u' : i === 3 && blind ? -1 : x));
/**
 * Was a variant really solved? `rows`: [[mark (-1 no answer), seconds], …]. Given up after a minute or clicked through,
 * it says nothing about the result of an exam: at least 60 % answered, and half of the answers took five seconds or more.
 */
export const QUICK = 5;
export function isWhole(rows) {
  const done = rows.filter(([m]) => m >= 0), timed = done.filter(([, s]) => s > 0);
  return done.length >= rows.length * 0.6 && timed.filter(([, s]) => s < QUICK).length <= done.length / 2;
}
/** Attempts, the latest first: { id, …value, percent, whole, fresh: really solved and no task was seen before }. */
export function attemptsOf(store, exam) {
  const out = [];
  for (const [key, v] of store) {
    if (!key.startsWith(`${exam}:try:`) || !isObj(v) || !(v.max > 0) || !Number.isFinite(v.at)) continue;
    const whole = !v.rows?.length || isWhole(v.rows.map((r) => [r[2], r[4]]));
    out.push({ ...v, id: key.slice(`${exam}:try:`.length), percent: Math.round((v.points / v.max) * 100), whole, fresh: whole && (v.seen ?? 0) <= 2 });
  }
  return out.sort((a, b) => b.at - a.at);
}
export const MAX_ATTEMPTS = 80;
