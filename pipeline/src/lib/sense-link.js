// Ties the parts of an entry to its meanings: which sense an example shows, which sense the headline translation
// names, which synonyms and collocations belong to which sense. Runs on finished entries, when every Russian text is final.
// Output: the headline sense first; `s` (index of the sense) on examples and collocations; synonyms of the other
// senses and parts of speech move from details.synonyms to senses[i].syn.
import { posIn } from './example-pos.js';

const SHORT = new Set(['его', 'ему', 'ими', 'они', 'она', 'оно', 'это', 'эта', 'эти', 'тот', 'как', 'что', 'кто', 'где', 'для', 'или', 'при', 'про', 'без', 'над', 'под', 'чем', 'так', 'уже', 'был', 'быть', 'если', 'есть', 'его', 'кого', 'чего', 'кому', 'чему', 'либо', 'нибудь', 'чья', 'свой', 'себя', 'очень', 'более']);
const STOP = new Set('the a an of to in on at for with and or by is are was were be been being it its that this these those which who whom whose as from into up out about not no one ones someone something somebody anything any some such other than used usually especially etc very more most his her their our your my he she they we you i me him us them do does did have has had can could will would may might must when where while if but so all also only often how what there then person thing way make made part kind type'.split(' '));

const stem = (w) => (w.length <= 4 ? w : w.slice(0, Math.max(4, Math.ceil(w.length * 0.62))));
/** Stems of the Russian content words; what stands in brackets explains and is left out. */
export const ruStems = (s) => [...new Set((String(s ?? '').replace(/\([^)]*\)/g, ' ').toLowerCase().replace(/ё/g, 'е').match(/[а-я]{3,}/g) ?? []).filter((w) => !SHORT.has(w)).map(stem))];
const near = (a, b) => a === b || (a.length >= 4 && b.startsWith(a)) || (b.length >= 4 && a.startsWith(b));
const enStem = (w) => w.replace(/(?:ies|es|s|ing|ed)$/, '');
const enWords = (s, skip) => new Set((String(s ?? '').toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((w) => !STOP.has(w)).map(enStem).filter((w) => w.length > 2 && !skip.has(w)));

/** Which glosses of the headline no sense of the same part of speech covers: «термин» of term. */
export function uncovered(entry, d = entry.details) {
  const same = (d?.senses ?? []).filter((s) => s.pos === entry.pos).flatMap((s) => ruStems(s.ru));
  return String(entry.ru ?? '').split(';').map((g) => g.trim()).filter((g) => { const st = ruStems(g); return st.length && !st.some((x) => same.some((y) => near(x, y))); });
}

/** Scores of one Russian text (with its English) against every sense. */
function scorer(entry, senses, forms) {
  const skip = new Set([...forms].map(enStem));
  const ru = senses.map((s) => ruStems(s.ru));
  const en = senses.map((s) => enWords([s.def, ...(s.ex ?? []).map((x) => x.en)].join(' '), skip));
  // A stem found in several senses tells them apart less.
  const share = (x) => ru.filter((list) => list.some((y) => near(x, y))).length || 1;
  return ({ en: text, ru: tr }) => {
    const t = ruStems(tr), words = enWords(text, skip), pos = text.includes(' ') ? posIn(text, forms) : null;
    return senses.map((s, i) => {
      if ((s.ex ?? []).some((x) => x.en === text)) return 9;
      if (pos && ((pos === 'verb') !== (s.pos === 'verb'))) return 0;
      const hits = ru[i].filter((x) => t.some((y) => near(x, y)));
      const own = [...words].filter((w) => en[i].has(w)).length;
      return hits.reduce((n, x) => n + 2 / share(x), 0) + Math.min(1.2, own * 0.4);
    });
  };
}

/** Index of the clear winner, or -1. */
function winner(scores, { min = 1, gap = 0.35 } = {}) {
  const order = scores.map((n, i) => [n, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  return order[0]?.[0] >= min && order[0][0] - (order[1]?.[0] ?? 0) >= gap ? order[0][1] : -1;
}

/** Changes `entry.details` in place. posOf(en) → Set of the parts of speech the dictionary knows for a word, or null. */
export function linkSenses(entry, { forms = new Set([entry.en.toLowerCase()]), posOf = () => null } = {}) {
  const d = entry.details;
  const senses = d?.senses;
  if (!senses?.length) return { moved: false, tied: 0, split: 0 };
  let moved = false;
  if (senses.length > 1) {
    const main = String(entry.ru ?? '').split(';').map(ruStems);
    // Only the translation decides: the examples alone made «the colour of a pumpkin» the main meaning of pumpkin.
    const total = senses.map((s) => {
      if (s.pos !== entry.pos || !s.def) return -1;
      const st = ruStems(s.ru);
      return main.reduce((n, g, k) => n + (g.some((x) => st.some((y) => near(x, y))) ? (k ? 1 : 3) : 0), 0);
    });
    const best = total.reduce((b, n, i) => (n > total[b] ? i : b), 0);
    if (best > 0 && total[best] >= total[0] + 2) { senses.unshift(...senses.splice(best, 1)); moved = true; }
  }
  const score = scorer(entry, senses, forms);
  let tied = 0, split = 0;
  for (const e of d.examples ?? []) {
    delete e.s;
    const i = senses.length === 1 ? 0 : winner(score(e));
    if (i >= 0) { e.s = i; tied += 1; }
  }
  for (const c of d.coll ?? []) {
    delete c.s;
    const i = senses.length === 1 ? 0 : winner(score(c));
    if (i >= 0) c.s = i;
  }
  for (const s of senses) delete s.syn;
  const keep = [];
  for (const w of d.synonyms ?? []) {
    const pos = posOf(w), st = ruStems(d.relRu?.[w]);
    const fits = senses.map((s, i) => {
      if (pos && !pos.has(s.pos)) return 0;
      const own = ruStems(s.ru);
      return st.filter((x) => own.some((y) => near(x, y))).length ? 2 - i * 0.01 : 0;
    });
    const at = fits.reduce((b, n, i) => (n > fits[b] ? i : b), 0);
    if (fits[at] > 0 && at > 0) { (senses[at].syn ??= []).push(w); split += 1; }
    else if (fits[at] > 0 || !pos || pos.has(entry.pos)) keep.push(w);
    else {
      // The dictionary knows it only as another part of speech: it belongs to the first sense of that kind, or nowhere.
      const other = senses.find((s) => pos.has(s.pos));
      if (other) (other.syn ??= []).push(w);
      split += 1;
    }
  }
  if (keep.length) d.synonyms = keep; else delete d.synonyms;
  return { moved, tied, split };
}
