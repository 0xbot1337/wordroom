// Which part of speech a sentence uses the headword as, by the words next to it: «He proposed to me» is no example of
// the adjective «proposed». Only sure patterns count, everything else is null.
import { agrees } from './suitable.js';

const SUBJECT = new Set(['i', 'he', 'she', 'we', 'they', 'who']);
const MODAL = new Set(["can", "can't", "cannot", "could", "couldn't", "will", "won't", "would", "wouldn't", "should", "shouldn't", "must", "mustn't", "might", "don't", "doesn't", "didn't", "let's", "i'll", "we'll", "he'll", "she'll", "they'll", "you'll", "i'd", "we'd"]);
const HAVE = new Set(['have', 'has', 'had', "i've", "we've", "they've", "you've", "haven't", "hasn't", "hadn't"]);
const DET = new Set(['a', 'an', 'the', 'my', 'your', 'his', 'her', 'its', 'our', 'their', 'this', 'these', 'those', 'some', 'any', 'every', 'each', 'no', 'another']);
const OBJECT = new Set([...DET, 'me', 'him', 'us', 'them', 'it', 'that']);
const AFTER_NOUN = new Set(['is', 'was', 'are', 'were', 'has', 'had', 'of', 'in', 'on', 'at', 'for', 'to', 'with', 'from', 'between', 'about', 'and', 'will', 'can', 'which', 'when']);
const ADVERB = new Set(['never', 'always', 'often', 'also', 'just', 'already', 'really', 'soon', 'finally', 'quickly', 'suddenly']);

const tokens = (s) => String(s).replace(/[’]/g, "'").match(/[A-Za-z]+(?:['-][A-Za-z]+)*|[.,!?;:"]/g) ?? [];

/** 'verb' | 'noun' | null for the first of `forms` found in the sentence. */
export function posIn(sentence, forms) {
  const list = tokens(sentence).map((t) => t.toLowerCase());
  const at = list.findIndex((t) => forms.has(t));
  if (at < 0) return null;
  let p = at - 1;
  while (ADVERB.has(list[p])) p -= 1;
  const prev = list[p] ?? '', next = list[at + 1] ?? '.', word = list[at];
  const past = /(ed|en|t|n)$/.test(word);
  if (at === 0 && OBJECT.has(next) && !/(ed|ing|s)$/.test(word)) return 'verb';
  if (SUBJECT.has(prev) && !['being', 'all', 'both'].includes(word)) return 'verb';
  if (MODAL.has(prev)) return 'verb';
  if (HAVE.has(prev) && past && (OBJECT.has(next) || ['to', '.', 'in'].includes(next)) && /ed$/.test(word)) return 'verb';
  if (prev === 'to' && OBJECT.has(next)) return 'verb';
  const be = /^(is|are|was|were|be|been|being|am|i'm|get|gets|got|feel|felt|look|looked|seem|seemed)$/.test(prev);
  if (/ed$/.test(word) && !be && !DET.has(prev) && at > 0 && (OBJECT.has(next) || (next === 'to' && ['me', 'him', 'her', 'us', 'them'].includes(list[at + 2])))) return 'verb';
  if (['is', 'are', 'was', 'were', "i'm", "he's", "she's", 'am'].includes(prev) && /ing$/.test(word) && OBJECT.has(next)) return 'verb';
  if (DET.has(list[at - 1]) && !/ing$/.test(word) && (AFTER_NOUN.has(next) || /^[.,!?;:]$/.test(next))) return 'noun';
  return null;
}

const NOT = { noun: ['verb'], adj: ['verb'], verb: ['noun'] };
/** Does the sentence surely use the word as another part of speech than the card teaches? */
export const otherPos = (entry, sentence, forms) => { const found = posIn(sentence, forms); return Boolean(found && NOT[entry.pos]?.includes(found)); };

/** The forms of a headword that a sentence may hold. */
export function formsOf(entry) {
  const list = Object.values(entry.details?.forms ?? {}).flat().flatMap((f) => String(f?.value ?? f).replace(/\s*\([^)]*\)/g, '').split(/\s*\/\s*/));
  const w = entry.en.toLowerCase(), e = w.endsWith('e') ? w.slice(0, -1) : w;
  return new Set([w, ...list.map((x) => x.toLowerCase()), ...(entry.pos === 'adj' ? [] : [`${w}s`, `${e}ed`, `${e}ing`, `${w}es`])]);
}

/**
 * Examples of the taught part of speech first; the others go when two good ones stay. A card sentence of another part
 * of speech is replaced. Returns the words where the other part of speech is the usual one: their translation or
 * part of speech needs an editor (overrides.json).
 */
export function sortExamplesByPos(entries, log = () => {}) {
  const st = { moved: 0, dropped: 0, cards: 0 };
  const suspects = [];
  for (const e of entries) {
    if (!NOT[e.pos] || /\s/.test(e.en)) continue;
    const forms = formsOf(e), d = e.details ?? {};
    const other = (x) => otherPos(e, x.en, forms);
    const list = d.examples ?? [];
    const bad = list.filter(other), good = list.filter((x) => !other(x));
    if (bad.length > good.length && bad.length > 1) suspects.push([e.en, e.pos, e.ru, bad.length, list.length, bad[0].en]);
    if (bad.length) {
      const keep = good.length >= 2 ? good : [...good, ...bad];
      if (good.length >= 2) st.dropped += bad.length; else st.moved += bad.length;
      d.examples = keep;
    }
    if (e.ex && other({ en: e.ex })) {
      const next = [...good, ...(d.senses ?? []).filter((s) => s.pos === e.pos).flatMap((s) => s.ex ?? [])].find((x) => x.ru && x.en.length <= 110 && !other(x) && (posIn(x.en, forms) === e.pos || agrees(e.ru ?? '', x.ru)));
      if (next) { e.ex = next.en; e.exRu = next.ru; st.cards++; }
    }
  }
  log(`  examples of another part of speech: ${JSON.stringify(st)}, words to check: ${suspects.length}`);
  return suspects;
}
