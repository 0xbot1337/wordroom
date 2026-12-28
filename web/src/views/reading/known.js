// How much of a text the learner knows already, roughly: running words that are studied or marked as known, plus the
// words of the levels below the learner's own. Names and words outside the dictionary are not counted.
import { getForms, getLessonFile, getSearch } from '../../lib/data.js';
import { cleanToken, resolveToken } from '../../lib/glossary.js';
import { LEVELS } from '../../lib/labels.js';

/** Dictionary rows of a text: [[id, level, times]], the same word once. */
export function wordsOf(paragraphs, { search, forms = null }) {
  const rows = new Map();
  for (const raw of paragraphs.join(' ').split(/[^A-Za-z'’-]+/)) {
    const token = cleanToken(raw.replace(/^['’-]+|['’-]+$/g, ''));
    if (!token || !/[a-z]/i.test(token)) continue;
    const hit = resolveToken(token, { search, forms });
    const row = hit?.row ?? hit;
    if (!row?.id || !row.level) continue;
    const known = rows.get(row.id);
    if (known) known[2] += 1; else rows.set(row.id, [row.id, row.level, 1]);
  }
  return [...rows.values()];
}

/** Percent from 0 to 100, or null for a text without dictionary words. `progress`: Map of learner's items. */
export function knownShare(rows, progress, level) {
  const own = LEVELS.indexOf(level);
  let all = 0, known = 0;
  for (const [id, l, n] of rows) {
    all += n;
    const status = progress.get(`words:${id}`)?.status;
    if (status && status !== 'new' ? true : LEVELS.indexOf(l) < own) known += n;
  }
  return all ? Math.round((known / all) * 100) : null;
}

export const fitOf = (share) => (share >= 95 ? 'легко' : share >= 85 ? 'в самый раз' : share >= 70 ? 'с усилием' : 'трудно');

/** Map text id → rows for all texts of the shelf that are in the level files given. */
export async function shelfWords(files) {
  const [search, forms, ...texts] = await Promise.all([getSearch(), getForms().catch(() => null), ...files.map((f) => getLessonFile(f).catch(() => []))]);
  return new Map(texts.flat().map((t) => [t.id, wordsOf(t.paragraphs ?? [], { search, forms })]));
}
