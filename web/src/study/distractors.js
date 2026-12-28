// Distractors for multiple-choice exercises.
// Rules:
//   - the options must be worth reading: same part of speech and the same shape of the translation (an infinitive among
//     infinitives), close in topic, not the other words of this lesson when there is a choice (`avoid`): four new words
//     whose translations return in every task are guessed by elimination;
//   - never a synonym of the answer (dictionary synonyms + the learner's own list, both ways when known);
//   - never an option whose meaning overlaps the answer's (any shared Russian gloss or its stem), so the prompt
//     has exactly one right answer;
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

/** Opposites with a translation: «начать» against «бросить» checks the meaning, not the memory of a list. */
export const opposites = (details) => (details?.antonyms ?? []).filter((w) => details.relRu?.[w]).map((en) => ({ key: `ant:${en}`, en, ru: details.relRu[en] }));

/** Grammatical shape of a translation: an option of another shape gives itself away. */
export function shapeOf(ru) {
  const w = String(ru ?? '').split(/[;,(]/)[0].trim().toLowerCase().split(/\s+/).find((x) => x.length > 2) ?? '';
  if (/(ть|ться|ти|тись|чь|чься)$/.test(w)) return 'verb';
  if (/(ый|ий|ой|ая|яя|ое|ее|ые|ие)$/.test(w) && w.length > 4) return 'adj';
  return 'other';
}

// «Срок службы» and «срок» are too close to stand side by side.
const stems = (list) => new Set(list.flatMap((g) => g.split(/\s+/)).filter((w) => w.length > 4).map((w) => w.slice(0, Math.max(4, w.length - 3))));
const particle = (en) => String(en).toLowerCase().split(/\s+/);
/** Phrasal verbs with the same verb or the same particle: give up and take off for take up. */
const sameFamily = (a, b) => { const x = particle(a.en), y = particle(b.en); return x.length > 1 && y.length > 1 && (x[0] === y[0] || x[1] === y[1]); };

/**
 * Picks up to `count` distractors for `answer` from `pool` (StudyItems).
 *   pickDistractors(item, collection.items, { field: 'ru', synonyms: allSynonyms(details), avoid: keys of the lesson, rng })
 */
export function pickDistractors(answer, pool = [], { count = 3, field = 'ru', synonyms = [], near = [], meanings = [], avoid = null, rng = Math.random } = {}) {
  if (!answer) return [];
  const answerEn = normalize(answer.en);
  const syn = new Set([...(synonyms || [])].map(normalize).filter(Boolean));
  const answerGlosses = new Set([answer.ru, ...meanings].flatMap(glosses));
  const answerStems = stems([...answerGlosses]);
  const taken = new Set([normalize(optionText(answer, field))]);
  const takenEn = new Set([answerEn]);
  const takenGlosses = new Set(answerGlosses);
  const shape = shapeOf(answer.ru);

  const tiers = new Map();
  for (const it of pool) {
    if (!it || it.key === answer.key || !it.en) continue;
    // Smaller is better. Part of speech and shape weigh more than topic, topic more than level.
    const score = (it.pos && it.pos === answer.pos ? 0 : 16) + (shapeOf(it.ru) === shape ? 0 : 8) + (avoid?.has(it.key) ? 32 : 0)
      + ((answer.cl != null && it.cl === answer.cl) || sameFamily(answer, it) ? 0 : 2) + (it.band != null && it.band === answer.band ? 0 : 1);
    if (!tiers.has(score)) tiers.set(score, []);
    tiers.get(score).push(it);
  }
  const out = [];
  for (const tier of [near.slice(0, 2), ...[...tiers.keys()].sort((a, b) => a - b).map((k) => tiers.get(k))]) {
    for (const it of shuffle(tier, rng)) {
      if (out.length >= count) return out;
      const en = normalize(it.en);
      if (takenEn.has(en) || syn.has(en)) continue;
      if (Array.isArray(it.synonyms) && it.synonyms.map(normalize).includes(answerEn)) continue;
      const text = normalize(optionText(it, field));
      if (!text || taken.has(text)) continue;
      const g = glosses(it.ru);
      if (g.some((x) => takenGlosses.has(x))) continue;
      if (!it.near && [...stems(g)].some((s) => answerStems.has(s))) continue;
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
export function buildOptions(answer, pool, { field = 'ru', synonyms = [], near = [], meanings = [], avoid = null, rng = Math.random, count = 3 } = {}) {
  const distractors = pickDistractors(answer, pool, { field, synonyms, near, meanings, avoid, rng, count });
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
