// Distractors for multiple-choice exercises.
// Rules:
//   - preference tiers: same band (level / deck / particle group) and same part of speech →
//     same part of speech → same band → anything else;
//   - never a synonym of the answer (dictionary synonyms + the learner's own list, both ways when known);
//   - never an option whose meaning overlaps the answer's (any shared Russian gloss), so the prompt
//     has exactly one right answer — the old app's rule;
//   - never two options that look the same after normalize() (homographs like may / May, same text);
//   - never the same headword as the answer;
//   - `near`: words that sound or look like the answer (confusable) come before all of these.
import { normalize } from '../lib/normalize.js';
import { glosses, shuffle, translations } from './text.js';

/** The text an option shows for a field: 'ru' → up to three translations, 'en' → headword, 'exRu' → example translation. */
export function optionText(item, field = 'ru') {
  if (!item) return '';
  if (field === 'en') return item.en ?? '';
  if (field === 'exRu') return item.exRu ?? '';
  return translations(item,null,3).join('; ');
}

/**
 * Sound-alikes from the word entry as option items, for a word the learner has met before. Only `soundalike`:
 * `similar` holds near-synonyms, and one of them could be a second right answer. The build marks the pairs
 * (pipeline/src/lib/sound-alikes.js): `dup` shares a meaning with the word, `ear` can be told apart by ear.
 */
export function confusable(details, { audio = false } = {}) {
  return (details?.soundalike ?? [])
    .filter((x) => /^[a-z'-]+$/.test(x.en) && x.ru && (audio ? x.ear : !x.dup))
    .map((x) => ({ key: `near:${x.en}`, en: x.en, ru: x.ru, note: x.note, near: true }));
}

/**
 * Picks up to `count` distractors for `answer` from `pool` (StudyItems).
 *   pickDistractors(item, collection.items, { field: 'ru', synonyms: details.synonyms, rng })
 */
export function pickDistractors(answer, pool = [], { count = 3, field = 'ru', synonyms = [], near = [], meanings = [], rng = Math.random } = {}) {
  if (!answer) return [];
  const answerEn = normalize(answer.en);
  const syn = new Set([...(synonyms || [])].map(normalize).filter(Boolean));
  const answerGlosses = new Set([answer.ru, ...meanings].flatMap(glosses));
  const taken = new Set([normalize(optionText(answer, field))]);
  const takenEn = new Set([answerEn]);
  const takenGlosses = new Set(answerGlosses);

  const tiers = Array.from({length:8},()=>[]);
  for (const it of pool) {
    if (!it || it.key === answer.key || !it.en) continue;
    const t = (it.band != null && it.band === answer.band ? 0 : 2) + (it.pos && it.pos === answer.pos ? 0 : 1);
    const priority = it.familiar ? 0 : 4;
    tiers[priority + (t === 0 ? 0 : t === 2 ? 1 : t === 1 ? 2 : 3)].push(it);
  }
  // tier indexes above: 0 same band+pos, 1 same pos, 2 same band, 3 rest
  const out = [];
  for (const tier of [near.slice(0, 2), ...tiers]) {
    for (const it of shuffle(tier, rng)) {
      if (out.length >= count) return out;
      const en = normalize(it.en);
      if (takenEn.has(en) || syn.has(en)) continue;
      if (Array.isArray(it.synonyms) && it.synonyms.map(normalize).includes(answerEn)) continue;
      const text = normalize(optionText(it, field));
      if (!text || taken.has(text)) continue;
      const g = glosses(it.ru);
      if (g.some((x) => takenGlosses.has(x))) continue;
      out.push(it);
      taken.add(text);
      takenEn.add(en);
      g.forEach((x) => takenGlosses.add(x));
    }
    if (out.length >= count) break;
  }
  return out;
}

/**
 * Options for a choice exercise: [{ key, text, correct, item }] in random order (answer included).
 * Fewer than 4 when the pool is small.
 */
export function buildOptions(answer, pool, { field = 'ru', synonyms = [], near = [], meanings = [], rng = Math.random, count = 3 } = {}) {
  const distractors = pickDistractors(answer, pool, { field, synonyms, near, meanings, rng, count });
  const opts = [answer, ...distractors].map((it) => ({ key: it.key, text: field==='ru' ? translations(it,null,3,rng).join('; ') : optionText(it, field), correct: it.key === answer.key, item: it }));
  return shuffle(opts, rng);
}

/**
 * Options for «hear a sentence → choose its translation»: the answer's example translation and
 * translations of other items' examples (different text, other words).
 */
export function buildSentenceOptions(answer, pool, { translation, rng = Math.random, count = 3 } = {}) {
  const right = translation ?? answer.exRu;
  if (!right) return [];
  const taken = new Set([normalize(right)]);
  const out = [];
  const candidates = shuffle(pool.filter((it) => it && it.key !== answer.key && it.exRu), rng);
  // same band first: sentences of the same level read alike
  candidates.sort((a, b) => Number(b.band === answer.band) - Number(a.band === answer.band));
  for (const it of candidates) {
    if (out.length >= count) break;
    const t = normalize(it.exRu);
    if (taken.has(t)) continue;
    taken.add(t);
    out.push({ key: it.key, text: it.exRu, correct: false, item: it });
  }
  return shuffle([{ key: answer.key, text: right, correct: true, item: answer }, ...out], rng);
}
