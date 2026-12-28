// Gap-fill sentences (port of the old app.js `sentenceForms` / `cloze`, spec/legacy-app.md §7.4).
//
// Samples, in order: the item's own example (level row `ex` / phrasal `example` / image `example`), then
// the dictionary examples. The learner's own sentence (notes.personalExample) is not a sample: nobody has
// checked it, and a gap in it would teach its mistakes.
// The first sample that works wins:
//   - the item's own example of a phrasal entry with `sentenceParts` → split exercise
//     ("I'll ___ you ___ the setup process.", answer "walk through");
//   - a sample with an authored `cloze` (image materials) → that cloze;
//   - otherwise the first whole-word match of any form of the headword (longest form first,
//     ' and ’ interchangeable) is blanked.
// Fix of old bug 2: samples are deduplicated by text, but an authored cloze on a duplicate is kept.
import { normalize } from '../lib/normalize.js';
import { glosses } from './text.js';

const unique = (list) => [...new Set(list.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()))];

/**
 * Regular English inflections of a one-word headword, used only when the dictionary has no
 * forms for it: decide → decides, decided, deciding; stop → stops, stopped, stopping.
 */
export function regularForms(en) {
  const w = String(en ?? '').trim();
  if (!/^[a-z]+$/i.test(w) || w.length < 3) return [];
  const out = [];
  const vowel = /[aeiou]/i;
  if (/[^aeiou]y$/i.test(w)) out.push(`${w.slice(0, -1)}ies`, `${w.slice(0, -1)}ied`);
  else if (/(s|x|z|ch|sh)$/i.test(w)) out.push(`${w}es`, `${w}ed`);
  else out.push(`${w}s`, w.endsWith('e') ? `${w}d` : `${w}ed`);
  if (w.endsWith('ie')) out.push(`${w.slice(0, -2)}ying`);
  else if (w.endsWith('e') && !w.endsWith('ee')) out.push(`${w.slice(0, -1)}ing`);
  else out.push(`${w}ing`);
  // consonant doubling for short CVC words: stop → stopped, stopping
  if (w.length <= 4 && /[^aeiou][aeiou][^aeiouwxy]$/i.test(w) && vowel.test(w)) {
    const last = w[w.length - 1];
    out.push(`${w}${last}ed`, `${w}${last}ing`);
  }
  return out;
}

/**
 * Every form the gap may contain: headword, phrasal sentenceAnswer, spelling variants,
 * image practiceForms, and dictionary inflections (only when the base form is the headword).
 */
export function sentenceForms(item, details = null) {
  if (!item) return [];
  const forms = details?.forms ?? [];
  const base = forms.find((f) => f.base)?.value;
  const inflections = !base || normalize(base) === normalize(item.en)
    ? forms.flatMap((f) => String(f.value).replace(/\s*\([^)]*\)/g, '').split(/\s*\/\s*/))
    : [];
  const guessed = forms.length ? [] : regularForms(item.en);
  return unique([item.en, item.sentenceAnswer, ...(item.variants ?? []), ...(item.practiceForms ?? []), ...inflections, ...guessed]);
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Regex matching any form as a whole word (case-insensitive, ' and ’ interchangeable). */
export function formsPattern(forms) {
  const alt = forms
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((f) => escapeRe(f).replace(/['’]/g, "['’]"))
    .join('|');
  if (!alt) return null;
  return new RegExp(`(?<![\\p{L}\\p{N}'’-])(?:${alt})(?![\\p{L}\\p{N}'’-])`, 'iu');
}

/** Day number used to rotate review samples (same sentence all day, a different one tomorrow). */
export function rotationSeed(id, date) {
  const day = Math.floor(Date.parse(`${date}T12:00:00Z`) / 86_400_000) || 0;
  return day + [...String(id)].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
}

/** Candidate sentences in order (deduplicated by text; an authored cloze on a duplicate is merged in). */
export function clozeSamples(item, { details = null } = {}) {
  const original = item.ex ? [{ en: item.ex, ru: item.exRu ?? '', original: true }] : [];
  const examples = (details?.examples?.length ? details.examples : item.examples) ?? [];
  const byText = new Map();
  for (const s of [...original, ...examples]) {
    if (!s?.en) continue;
    const prev = byText.get(s.en);
    if (!prev) byText.set(s.en, { ...s });
    else {
      if (s.cloze && !prev.cloze) prev.cloze = s.cloze;
      if (!prev.ru && s.ru) prev.ru = s.ru;
      if (!prev.sid && s.sid) Object.assign(prev, { src: s.src, sid: s.sid, author: s.author, ruSid: s.ruSid, ruAuthor: s.ruAuthor });
    }
  }
  return [...byText.values()];
}

const ruWords = (text) => String(text ?? '').toLowerCase().replace(/ё/g, 'е').match(/[а-я]+/g) ?? [];
/** «внедрять» → «внедр»: enough to know the word again in «внедрить», «внедрила». */
const ruStem = (w) => w.slice(0, w.length <= 4 ? Math.max(3, w.length - 1) : w.length <= 6 ? w.length - 2 : w.length < 10 ? w.length - 3 : w.length - 4);
const inRussian = (gloss, words) => {
  const parts = ruWords(gloss.replace(/\([^)]*\)/g, '')).filter((w) => w.length > 2);
  return parts.length > 0 && parts.every((p) => words.some((w) => w.startsWith(ruStem(p))));
};

/**
 * Which translation of the word the sentence shows: { ru, pos, main }, or null when its Russian text does not
 * tell. «Школа планирует внедрить изменения» → { ru: 'внедрять', pos: 'verb' }, not «инструмент».
 */
export function senseOfSample(item, details, sample) {
  const words = ruWords(sample?.ru);
  if (!words.length) return null;
  for (const ru of glosses(item?.ru)) if (inRussian(ru, words)) return { ru, pos: item.pos, main: true };
  for (const s of details?.senses ?? []) {
    for (const ru of glosses(s.ru)) if (inRussian(ru, words)) return { ru, pos: s.pos || item.pos, main: false };
  }
  return null;
}

/**
 * Builds the gap-fill exercise or returns null.
 *   buildCloze(item, { details, rotate: '2026-12-07' })
 * → { parts: ['She wants to ', ' smoking.'], answer: 'give up', sample: {en, ru, …}, split: false, sense }
 * Sentences with the meaning on the card come first, then other known meanings (sense says which).
 * `parts.length - 1` gaps; for split exercises the answer parts are typed in order, separated by a space.
 */
export function buildCloze(item, { details = null, rotate = null } = {}) {
  if (!item) return null;
  let samples = clozeSamples(item, { details });
  const senses = new Map(samples.map((s) => [s, senseOfSample(item, details, s)]));
  const rank = (s) => (senses.get(s)?.main ? 0 : senses.get(s) ? 1 : 2);
  if (rotate && samples.length > 1) {
    const offset = rotationSeed(item.id, rotate) % samples.length;
    samples = [...samples.slice(offset), ...samples.slice(0, offset)];
  }
  // Only words with several meanings need the choice; the rotation order stays inside each group.
  if ((details?.senses?.length ?? 0) > 1) samples = [0, 1, 2].flatMap((n) => samples.filter((s) => rank(s) === n));
  const re = formsPattern(sentenceForms(item, details));
  for (const sample of samples) {
    if (sample.original && item.sentenceParts?.length > 1 && item.sentenceAnswer) {
      return { parts: item.sentenceParts, answer: item.sentenceAnswer, sample, split: true, sense: senses.get(sample) };
    }
    if (sample.cloze?.parts && sample.cloze.answer) {
      return { parts: sample.cloze.parts, answer: sample.cloze.answer, sample, split: Boolean(sample.cloze.split) || sample.cloze.parts.length > 2, sense: senses.get(sample) };
    }
    if (!re) continue;
    const m = re.exec(sample.en);
    if (!m) continue;
    return { parts: [sample.en.slice(0, m.index), sample.en.slice(m.index + m[0].length)], answer: m[0], sample, split: false, sense: senses.get(sample) };
  }
  return null;
}

/** True when the item can get a sentence exercise without its details (used to plan a session). */
export const hasSentence = (item, opts = {}) => Boolean(buildCloze(item, opts));

/**
 * Last-resort sentence for a word with no usable example (old plan step 4):
 * «The English word for «улучшать» is “improve”.»
 */
export function fallbackCloze(item) {
  const ru = String(item.ru ?? '').split(';')[0].trim();
  return {
    parts: [`The English word for «${ru}» is “`, '”.'],
    answer: item.en,
    sample: { en: `The English word for «${ru}» is “${item.en}”.`, ru: `По-английски «${ru}» — «${item.en}».` },
    split: false,
    fallback: true,
  };
}

/** Whole sentence with the answer filled in, as segments: [{text, gap: bool}]. */
export function filledSegments(cloze) {
  if (!cloze) return [];
  const answers = cloze.parts.length > 2 ? splitAnswer(cloze.answer, cloze.parts.length - 1) : [cloze.answer];
  const out = [];
  cloze.parts.forEach((p, i) => {
    if (p) out.push({ text: p, gap: false });
    if (i < cloze.parts.length - 1) out.push({ text: answers[i] ?? '', gap: true });
  });
  return out;
}

/** "walk through" over 2 gaps → ['walk', 'through']; extra words go to the last gap. */
export function splitAnswer(answer, gaps) {
  const words = String(answer ?? '').trim().split(/\s+/);
  if (gaps <= 1) return [words.join(' ')];
  const head = words.slice(0, gaps - 1);
  return [...head, words.slice(gaps - 1).join(' ')];
}
