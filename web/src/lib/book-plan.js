// «Подготовить меня к этой книге»: how hard the book is now and what fifty words change. Pure.
import { LEVELS } from './labels.js';

/**
 * rows: [[word id, level, times]] of the book, progress: Map of the learner's items.
 * → { unique, known, after, words: ids to learn first, unknown }. Shares are of running words, 0…100.
 */
const functionWords = new Set('a an the and or but so to of for in on at as is am are was were be been being have has had do does did this that these those it its i me my you your he him his she her we us our they them their'.split(' '));
export function bookPlan(rows, progress, level, take = 50, lemma = null) {
  const own = LEVELS.indexOf(level);
  let all = 0, known = 0;
  const rest = [];
  for (const row of rows) {
    const [id, l, n] = row, status = progress.get(`words:${id}`)?.status;
    all += n;
    if (['learning','review','known'].includes(status) || (!status && LEVELS.indexOf(l) >= 0 && LEVELS.indexOf(l) < own)) known += n;
    else if (!status || status === 'new') rest.push(row);
  }
  // Always include every token in coverage. Offer meaningful words first for chapter preparation.
  const offer = lemma ? rest.filter(([id])=>!functionWords.has(lemma(id)?.toLowerCase())) : rest;
  offer.sort((a, b) => b[2] - a[2]);
  const words = offer.slice(0, take), gain = words.reduce((s, r) => s + r[2], 0), pct = (x) => (all ? Math.round((x / all) * 100) : 0);
  return { unique: rows.length, known: pct(known), after: pct(known + gain), words, unknown: offer.length };
}
/** Days to read the book at `speed` words a minute. */
export const readingDays = (words, speed, minutes = 20) => Math.max(1, Math.ceil(words / (speed * minutes)));
/** The learner's own speed from the journal, or a guess by level. */
export function readingSpeed(days, level) {
  let words = 0, ms = 0;
  for (const row of Object.values(days ?? {})) if (row?.reading) { words += row.reading[0] ?? 0; ms += row.reading[1] ?? 0; }
  const own = ms > 300_000 ? words / (ms / 60_000) : 0;
  return own >= 30 && own <= 400 ? Math.round(own) : { A1: 60, A2: 75, B1: 95, B2: 115, C1: 135, C2: 150 }[level] ?? 90;
}
