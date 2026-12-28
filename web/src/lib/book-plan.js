// «Подготовить меня к этой книге»: how hard the book is now and what fifty words change. Pure.
import { LEVELS } from './labels.js';

/**
 * rows: [[word id, level, times]] of the book, progress: Map of the learner's items.
 * → { unique, known, after, words: ids to learn first, unknown }. Shares are of running words, 0…100.
 */
export function bookPlan(rows, progress, level, take = 50) {
  const own = LEVELS.indexOf(level);
  let all = 0, known = 0;
  const rest = [];
  for (const row of rows) {
    const [id, l, n] = row, status = progress.get(`words:${id}`)?.status;
    all += n;
    if (status && status !== 'new' ? true : LEVELS.indexOf(l) < own) known += n;
    else if (!status) rest.push(row);
  }
  rest.sort((a, b) => b[2] - a[2]);
  const words = rest.slice(0, take), gain = words.reduce((s, r) => s + r[2], 0), pct = (x) => (all ? Math.round((x / all) * 100) : 0);
  return { unique: rows.length, known: pct(known), after: pct(known + gain), words, unknown: rest.length };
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
