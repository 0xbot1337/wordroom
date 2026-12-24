// Words whose meaning depends on the preposition: search, grouping and the choice of trainer questions.
import { LEVELS } from '../../lib/labels.js';

export const NO_PREP = '-';
/** What the learner reads for a preposition: «без предлога» for a direct object. */
export const prepLabel = (p) => (p === NO_PREP ? 'без предлога' : p);
export const POS_LABELS = { adjective: 'Прилагательные', verb: 'Глаголы', noun: 'Существительные', phrase: 'Выражения' };

const norm = (s) => String(s ?? '').toLowerCase().replace(/ё/g, 'е').trim();

export function filterWords(words, { q = '', level = null, pos = null } = {}) {
  const query = norm(q);
  return words.filter((w) => (!level || w.level === level) && (!pos || w.pos === pos)
    && (!query || norm(`${w.en} ${w.ru} ${w.uses.map((u) => `${u.form} ${u.ru}`).join(' ')}`).includes(query)));
}

/** Entries of one dictionary word («married», «look»). */
export const usesOf = (words, en) => words.filter((w) => norm(w.en) === norm(en));

/** Splits an example around its preposition: ['She is married ', 'to', ' a doctor.'], or null when it is not found. */
export function splitExample(use, head = '') {
  if (use.prep === NO_PREP) return null;
  const esc = use.prep.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|[^A-Za-z])(${esc})(?![A-Za-z])`, 'gi');
  const hits = [...use.ex.matchAll(re)].map((m) => m.index + m[1].length);
  if (!hits.length) return null;
  // Several «to» in one sentence: the one right after the head word (or its form) is meant.
  const at = use.ex.toLowerCase().indexOf(norm(head).slice(0, Math.max(3, head.length - 2)));
  const start = hits.length === 1 || at < 0 ? hits[0] : hits.find((h) => h > at) ?? hits[0];
  return [use.ex.slice(0, start), use.ex.slice(start, start + use.prep.length), use.ex.slice(start + use.prep.length)];
}

/** Everything the trainer may ask: uses with checked wrong options. */
export function questionPool(words) {
  return words.flatMap((w) => w.uses.map((u) => ({ id: `${w.en}|${w.pos}|${u.form}`, word: w, use: u, parts: splitExample(u, w.en) })))
    .filter((x) => x.parts && x.use.not?.length);
}

const shuffle = (list, rand) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/**
 * One round: first the uses answered wrongly last time, then new ones up to the learner's level, then the rest.
 * `log` is theory.preps: { [question id]: [right answers in a row, day of the last answer] }.
 */
export function pickQuestions(words, { log = {}, level = 'B1', size = 10, today = '', rand = Math.random } = {}) {
  const max = Math.max(0, LEVELS.indexOf(level));
  const rank = (x) => {
    const seen = log[x.id];
    if (seen) return seen[0] === 0 ? 0 : seen[1] === today ? 9 : 3 + Math.min(5, seen[0]);
    return LEVELS.indexOf(x.word.level) <= max ? 1 : 2;
  };
  const ranked = shuffle(questionPool(words), rand).map((x) => ({ ...x, rank: rank(x) })).sort((a, b) => a.rank - b.rank);
  const perWord = new Map();
  const out = [];
  for (const x of ranked) {
    const n = perWord.get(x.word) ?? 0;
    if (n >= 2) continue; // two uses of one word show the contrast, more would crowd out the others
    perWord.set(x.word, n + 1);
    out.push(x);
    if (out.length === size) break;
  }
  return shuffle(out, rand).map((x) => ({ ...x, options: shuffle([x.use.prep, ...x.use.not.slice(0, 3)], rand) }));
}

export const answered = (log, id, ok, today) => ({ ...log, [id]: [ok ? (log?.[id]?.[0] ?? 0) + 1 : 0, today] });

/** How many uses are known: at least two right answers in a row. */
export const knownCount = (words, log = {}) => questionPool(words).filter((x) => (log[x.id]?.[0] ?? 0) >= 2).length;
