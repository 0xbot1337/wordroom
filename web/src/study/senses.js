// The meanings of a word as separate things to learn: which can be practised, what the learner knows of each.
// Progress: item.sense = { [key]: [right, wrong, day] }, the key is the first translation of the sense, so a rebuilt
// dictionary that changes the order of the senses keeps the results.
import { normalize } from '../lib/normalize.js';
import { dayKey } from '../lib/date.js';
import { formsPattern, sentenceForms } from './cloze.js';
import { firstAlternative } from '../lib/normalize.js';

export const senseKey = (s) => normalize(firstAlternative(s?.ru ?? '')).slice(0, 60);

/** All synonyms of the entry: those of the first sense and those kept with the other senses. */
export const allSynonyms = (details) => [...new Set([...(details?.synonyms ?? []), ...(details?.senses ?? []).flatMap((s) => s.syn ?? [])])];

/** Examples of one sense: its own, then the sentences of the entry tied to it. */
export function examplesOf(details, i) {
  const seen = new Set(), out = [];
  for (const x of [...(details?.senses?.[i]?.ex ?? []), ...(details?.examples ?? []).filter((e) => e.s === i)]) {
    if (!x?.en || seen.has(x.en)) continue;
    seen.add(x.en); out.push(x);
  }
  return out;
}

/**
 * Senses with a sentence of their own and a translation unlike the others: [{ i, key, ru, pos, ex }]. Only the meanings
 * worth learning: written by hand (`lv`) or named in the headline translation. Rare shades from the big dictionaries
 * stay on the word page: as options they are guesswork («камера» against «келья» for cell).
 */
export function practicableSenses(item, details) {
  const re = formsPattern(sentenceForms(item, details));
  if (!re) return [];
  const taken = new Set(), out = [];
  const head = new Set(String(item?.ru ?? '').split(/[;,]/).map(normalize).filter(Boolean));
  const stem = (p) => p.split(' ').filter((w) => w.length > 3).map((w) => w.slice(0, Math.max(4, w.length - 3)));
  (details?.senses ?? []).forEach((s, i) => {
    const key = senseKey(s);
    const parts = String(s.ru ?? '').split(/[;,]/).map(normalize).filter(Boolean);
    if (!key || (!s.lv && !parts.some((p) => head.has(p)))) return;
    const marks = [...parts, ...parts.flatMap(stem)];
    if (marks.some((p) => taken.has(p))) return;
    const ex = examplesOf(details, i).find((x) => /\s\S+\s/.test(x.en) && re.test(x.en));
    if (!ex) return;
    marks.forEach((p) => taken.add(p));
    out.push({ i, key, ru: s.ru, pos: s.pos, ex });
  });
  return out.length > 1 ? out : [];
}

/** 'new' | 'shaky' | 'known' and the numbers for one sense. */
export function senseState(progressItem, key) {
  const [right = 0, wrong = 0, day = null] = progressItem?.sense?.[key] ?? [];
  return { right, wrong, day, state: !right && !wrong ? 'new' : right >= 2 && right > wrong ? 'known' : 'shaky' };
}

/** Patch of the progress item after an answer about a sense. */
export const senseResult = (key, correct, now = new Date()) => (prev) => {
  const [r = 0, w = 0] = prev.sense?.[key] ?? [];
  // A mistake takes back part of what was learnt: two right answers in a row are needed again.
  return { sense: { ...(prev.sense ?? {}), [key]: [correct ? r + 1 : Math.max(0, r - 1), correct ? w : Math.min(9, w + 1), dayKey(now)] } };
};

/** The sense to ask next: never asked first, then the shakiest, then the oldest. */
export function nextSense(list, progressItem, skip = null) {
  const order = { new: 0, shaky: 1, known: 2 };
  return [...list].filter((s) => s.key !== skip).map((s) => ({ s, st: senseState(progressItem, s.key) }))
    .sort((a, b) => order[a.st.state] - order[b.st.state] || String(a.st.day ?? '').localeCompare(String(b.st.day ?? '')) || a.s.i - b.s.i)[0]?.s ?? null;
}
