// What an explanation is made of: the whole right sentence, how a word was built, where the proof stands in the text. Pure.
import { GAP_JOIN, answerText, gapNumber } from '../model.js';

const GAP = /_{2,}/;
/** Words of a sentence around a numbered gap of a text, with the gaps filled as «(n)». */
function gapSentence(text, no) {
  const at = text.search(new RegExp(`\\(${no}\\)`));
  if (at < 0) return null;
  const para = text.slice(text.lastIndexOf('\n', at) + 1, (text.indexOf('\n', at) + 1 || text.length + 1) - 1), here = at - (text.lastIndexOf('\n', at) + 1);
  const start = Math.max(0, ...[...para.slice(0, here).matchAll(/[.!?]['"”’)]?\s+(?=[A-Z"“'‘(])/g)].map((m) => m.index + m[0].length));
  const rest = para.slice(here), stop = /[.!?]['"”’)]?(?=\s+[A-Z"“'‘(]|\s*$)/.exec(rest);
  return para.slice(start, here + (stop ? stop.index + stop[0].length : rest.length)).trim();
}

/**
 * The sentence with the right answer: [{ s, mark: null | 'new' | 'gone' }]. Error tasks show the corrected part, tasks
 * with an extra word the crossed out word. Null when the answer is not a piece of a sentence (reading, dialogues).
 */
export function sentenceOf(item, passage = null, topic = '') {
  if (item.type === 'error') return item.parts.flatMap((s, i) => [...(i ? [{ s: ' ' }] : []), ...(i === item.answer ? [{ s, mark: 'gone' }, { s: ' ' }, { s: item.fix, mark: 'new' }] : [{ s }])]);
  const answer = answerText({ ...item, answers: item.answers?.slice(0, 1) });
  let text = item.q ?? '';
  const no = passage?.text && !GAP.test(text) ? gapNumber(text) : null;
  if (no != null) {
    const s = gapSentence(passage.text, no);
    if (!s) return null;
    text = s.replace(new RegExp(`\\(${no}\\)\\s*\\p{L}*_*`, 'u'), '___').replace(/\((\d{1,2})\)\s*\p{L}*_{2,}/gu, '($1) …');
  }
  text = text.replace(/(_{2,})\s*\([A-Z][A-Z' -]+\)/g, '$1'); // the base of the word is no longer needed
  if (GAP.test(text)) {
    if (/^[—–-]/.test(text.trim()) && /\n|—.*—/s.test(text)) return null; // a dialogue is short enough as it is
    const gaps = text.split(GAP), fills = gaps.length > 2 ? answer.split(answer.includes(GAP_JOIN) ? GAP_JOIN : /\s*\/\s*/) : [answer];
    if (fills.length !== gaps.length - 1) return null;
    return gaps.flatMap((s, i) => [{ s: fills[i - 1] === '–' ? s.replace(/^\s/, '') : s }, ...(i < fills.length && !['–', '—'].includes(fills[i]) ? [{ s: i === 0 && !s.trim() ? fills[i][0].toUpperCase() + fills[i].slice(1) : fills[i], mark: 'new' }] : [])]);
  }
  if (topic.startsWith('b9')) {
    // The crossed out word: only when it stands in the sentence exactly once, otherwise the place is unknown.
    const re = new RegExp(`(?<![\\p{L}'])${answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}'])`, 'giu'), hits = [...text.matchAll(re)];
    if (hits.length === 1) return [{ s: text.slice(0, hits[0].index) }, { s: hits[0][0], mark: 'gone' }, { s: text.slice(hits[0].index + hits[0][0].length) }];
  }
  return null;
}
export const plainOf = (bits) => bits.filter((b) => b.mark !== 'gone').map((b) => b.s).join('').replace(/\s+/g, ' ').trim();

const PREFIXES = ['under', 'over', 'inter', 'dis', 'mis', 'non', 'pre', 'un', 'in', 'im', 'il', 'ir', 're', 'en'];
const SUFFIXES = [
  ['ically', 'adv'], ['fully', 'adv'], ['lessly', 'adv'], ['ously', 'adv'], ['ly', 'adv'], ['fulness', 'noun'], ['lessness', 'noun'], ['iveness', 'noun'], ['ations', 'noun'], ['ation', 'noun'], ['itions', 'noun'], ['ition', 'noun'],
  ['ssion', 'noun'], ['sions', 'noun'], ['sion', 'noun'], ['tions', 'noun'], ['tion', 'noun'], ['ions', 'noun'], ['ion', 'noun'], ['ments', 'noun'], ['ment', 'noun'], ['ness', 'noun'], ['ships', 'noun'], ['ship', 'noun'], ['ities', 'noun'], ['ity', 'noun'], ['ety', 'noun'], ['ty', 'noun'],
  ['ances', 'noun'], ['ance', 'noun'], ['ences', 'noun'], ['ence', 'noun'], ['hood', 'noun'], ['dom', 'noun'], ['ism', 'noun'], ['ists', 'noun'], ['ist', 'noun'], ['ians', 'noun'], ['ian', 'noun'], ['ers', 'noun'], ['ors', 'noun'], ['er', 'noun'], ['or', 'noun'], ['ure', 'noun'],
  ['ful', 'adj'], ['less', 'adj'], ['ous', 'adj'], ['able', 'adj'], ['ible', 'adj'], ['ical', 'adj'], ['ic', 'adj'], ['ive', 'adj'], ['ish', 'adj'], ['ary', 'adj'], ['al', 'adj'], ['ant', 'adj'], ['ent', 'adj'], ['y', 'adj'],
  ['ize', 'verb'], ['ise', 'verb'], ['ify', 'verb'], ['ate', 'verb'], ['en', 'verb'], ['ing', null], ['ed', null], ['th', 'noun'], ['s', null],
];
const NEGATIVE = new Set(['un', 'in', 'im', 'il', 'ir', 'dis', 'mis', 'non']);
export const PART = { adv: 'наречие', noun: 'существительное', adj: 'прилагательное', verb: 'глагол' };

/** How a word was made: { base, prefix, stem, suffix, part, negative, changes: [Russian text] } or null when it is another root (long → length is fine, go → went is not). */
export function wordParts(base, answer) {
  const from = String(base ?? '').toLowerCase().trim(), to = String(answer ?? '').toLowerCase().trim();
  if (!from || !to || /\s/.test(to) || from === to) return null;
  let rest = to, prefix = '';
  const starts = (a, b) => { let n = 0; while (n < a.length && a[n] === b[n]) n++; return n; };
  if (starts(from, to) < Math.min(3, from.length)) {
    prefix = PREFIXES.find((p) => to.startsWith(p) && starts(from, to.slice(p.length)) >= Math.min(2, from.length)) ?? '';
    if (!prefix) return null;
    rest = to.slice(prefix.length);
  }
  const same = starts(from, rest);
  if (same < Math.min(2, from.length)) return null;
  let suffix = '', part = null;
  if (rest !== from) {
    const fits = SUFFIXES.filter(([x]) => rest.endsWith(x) && rest.length - x.length >= same - 2 && rest.length - x.length >= 2), stemOf = ([x]) => rest.slice(0, -x.length);
    // «connections» is connect + ions, not connec + tions: the cut that leaves the base whole, or changed by a rule, wins.
    const usual = (s) => [from.replace(/e$/, ''), from.replace(/y$/, 'i'), from + from.at(-1)].includes(stemOf(s));
    const s = fits.find((x) => stemOf(x) === from) ?? fits.find(usual) ?? fits[0];
    if (s) [suffix, part] = s;
  }
  const stem = suffix ? rest.slice(0, -suffix.length) : rest, changes = [];
  if (suffix && stem !== from) {
    if (stem === from.slice(0, -1) && from.endsWith('e')) changes.push('Последняя **e** выпала.');
    else if (from.endsWith('y') && stem === `${from.slice(0, -1)}i`) changes.push('**Y** после согласной стала **i**.');
    else if (stem === from + from.at(-1)) changes.push(`Последняя согласная удвоилась: **${stem.slice(-2)}**.`);
    else changes.push(`Основа изменилась: **${from}** → **${stem}**.`);
  }
  return { base: from, answer: to, prefix, stem, suffix, part, negative: NEGATIVE.has(prefix) || /^less/.test(suffix), changes };
}

const clean = (s) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ');
/**
 * Where the text proves the answer: the longest English phrase of the explanation that stands in it word for word:
 * { paragraph: 1…, paragraphs, before, quote, after } or null.
 */
export function proofOf(item, passage) {
  if (!passage?.text) return null;
  const paras = String(passage.text).split(/\n{2,}/), phrases = [
    ...String(item.why ?? '').matchAll(/\*\*([^*]+)\*\*/g), ...String(item.why ?? '').matchAll(/[A-Za-z][A-Za-z'’,;\- ]{12,}[A-Za-z]/g),
  ].flatMap((m) => (m[1] ?? m[0]).split(/\s*(?:\.{3}|…)\s*/)).map((s) => s.trim().replace(/[.,;:]$/, '')).filter((s) => s.split(' ').length >= 2).sort((a, b) => b.length - a.length);
  for (const phrase of phrases) {
    for (const [i, p] of paras.entries()) {
      const at = clean(p).indexOf(clean(phrase));
      if (at < 0 || clean(p).length !== p.length) continue;
      const start = Math.max(0, p.slice(0, at).search(/[^.!?]*$/)), tail = p.slice(at + phrase.length), stop = tail.search(/[.!?]/);
      return { paragraph: i + 1, paragraphs: paras.length, before: p.slice(start, at).trimStart(), quote: p.slice(at, at + phrase.length), after: stop < 0 ? tail : tail.slice(0, stop + 1) };
    }
  }
  return null;
}

/** Other words of the same family met in the tasks: for «Семья слова». */
export function familyOf(pool, base, answer) {
  const from = String(base ?? '').toLowerCase(), out = new Set();
  for (const q of pool) if (baseOf(q.item)?.toLowerCase() === from) for (const a of q.item.answers ?? []) if (a.toLowerCase() !== String(answer).toLowerCase() && !/\s/.test(a)) out.add(a.toLowerCase());
  return [...out].slice(0, 6);
}
/** The word to change: a field of the task or «образуй нужное слово от REGULAR». */
export const baseOf = (item) => item.base ?? /от ([A-Z][A-Z' -]+)\b/.exec(item.q ?? '')?.[1] ?? null;
