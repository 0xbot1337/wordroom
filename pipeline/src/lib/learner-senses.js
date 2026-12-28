// pipeline/senses.txt: senses of frequent words written for learners. They replace the senses of the sources, which
// open with a card game for «bank» and with a church ceremony for «office».
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { linkSenses } from './sense-link.js';

const FILE = fileURLToPath(new URL('../../senses.txt', import.meta.url));
const POS = new Set(['noun', 'verb', 'adj', 'adv', 'prep', 'det', 'pron', 'conj', 'num', 'modal', 'interj']);
const LEVEL = /^(A1|A2|B1|B2|C1|C2)$/;

/** Map id → [{ pos, lv, def, ru, ex: [{ en, ru, src }], syn? }] */
export function parseSenses(text) {
  const out = new Map();
  let list = null;
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const bad = (why) => { throw new Error(`senses.txt:${i + 1}: ${why}`); };
    if (line.startsWith('= ')) {
      const id = line.slice(2).trim();
      if (out.has(id)) bad(`${id} twice`);
      out.set(id, (list = []));
      return;
    }
    const [pos, lv, def, ru, en, exRu, syn = ''] = line.split('|').map((x) => x.trim());
    if (!list) bad('a sense before a word');
    if (!POS.has(pos) || !LEVEL.test(lv) || !def || !/[а-яё]/i.test(ru ?? '') || !en || !exRu) bad('fields');
    const syns = syn.split(',').map((x) => x.trim()).filter(Boolean);
    list.push({ pos, lv, def: def[0].toUpperCase() + def.slice(1), ru, ex: [{ en, ru: exRu, src: 'wordroom' }], ...(syns.length ? { syn: syns } : {}) });
  });
  return out;
}

export const loadSenses = () => parseSenses(readFileSync(FILE, 'utf8'));
const first = (ru) => ru.split(';')[0].trim();
const norm = (s) => s.toLowerCase().replace(/ё/g, 'е');

/** Before the other steps: the translation and the example on the card follow the first sense. */
export function applyHeadlines(entries, senses = loadSenses()) {
  let changed = 0;
  for (const e of entries) {
    const list = senses.get(e.id);
    if (!list) continue;
    // Rare meanings (B2 and higher) stay in the list of senses, not in the headline.
    const same = list.filter((s) => s.pos === list[0].pos && s.lv < 'B2');
    if (e.pos !== list[0].pos || norm(first(e.ru)) !== norm(first(list[0].ru))) {
      e.pos = list[0].pos;
      e.ru = [...new Set([first(list[0].ru), ...same.slice(1, 3).map((s) => first(s.ru))])].join('; ');
      changed += 1;
    }
    e.ex = list[0].ex[0].en;
    e.exRu = list[0].ex[0].ru;
  }
  return changed;
}

/** At the end: senses of the list, then every entry gets its examples, synonyms and collocations tied to senses. */
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
/** How far the words of a definition are above the learner's level: 0 is easy, 1 and more needs a dictionary. */
export function hardness(def, level, levelOf) {
  const words = (def.toLowerCase().match(/[a-z]{3,}/g) ?? []);
  if (!words.length) return 0;
  const own = LEVELS.indexOf(level);
  const over = words.map((w) => { const l = levelOf(w); return Math.max(0, (l ? LEVELS.indexOf(l) : 5) - own - 1); });
  return over.reduce((n, x) => n + x, 0) / Math.sqrt(words.length) / 1.6;
}

/**
 * The definition of the first sense in words the learner of this level can read: when the sources give several
 * definitions of the same meaning, the easiest is taken; one that is still hard is marked (`hard`).
 */
export function easeDefinition(entry, levelOf) {
  const senses = entry.details.senses, head = senses[0];
  if (!head?.def) return 'none';
  const gloss = norm(first(head.ru ?? ''));
  const same = senses.map((s, i) => ({ s, i })).filter(({ s }) => s.def && s.pos === head.pos && gloss && norm(first(s.ru ?? '')) === gloss);
  const best = same.map((x) => ({ ...x, h: hardness(x.s.def, entry.level, levelOf) })).sort((a, b) => a.h - b.h || a.i - b.i)[0];
  const now = hardness(head.def, entry.level, levelOf);
  let result = 'kept';
  if (best && best.i > 0 && best.h < now - 0.25) { senses.unshift(...senses.splice(best.i, 1)); result = 'easier'; }
  for (const s of senses) { delete s.hard; if (s.def && !s.lv && hardness(s.def, entry.level, levelOf) >= 1) s.hard = 1; }
  return result;
}

export function finishSenses(entries, { formsOf, ruOf, levelOf = () => null, log = () => {}, senses = loadSenses() } = {}) {
  const pos = new Map();
  for (const e of entries) {
    const k = e.en.toLowerCase();
    if (!pos.has(k)) pos.set(k, new Set());
    pos.get(k).add(e.pos);
    for (const s of e.details?.senses ?? []) pos.get(k).add(s.pos);
  }
  const posOf = (w) => pos.get(w.toLowerCase()) ?? null;
  const missing = new Set(senses.keys());
  let moved = 0, tied = 0, split = 0, easier = 0, hard = 0;
  for (const e of entries) {
    const d = e.details;
    if (!d) continue;
    const mine = senses.get(e.id);
    if (mine) {
      missing.delete(e.id);
      d.senses = mine.map(({ syn, ...s }) => ({ ...s, ex: s.ex.map((x) => ({ ...x })) }));
      d.examples = [{ en: e.ex, ru: e.exRu, src: 'wordroom' }, ...(d.examples ?? []).filter((x) => x.en !== e.ex)].slice(0, 7);
    }
    if (!mine && d.senses?.length) { const how = easeDefinition(e, levelOf); if (how === 'easier') easier += 1; if (d.senses[0].hard) hard += 1; }
    const r = linkSenses(e, { forms: formsOf(e), posOf });
    if (mine) {
      // The list knows the synonyms of its senses; other synonyms have no sense and are left out.
      mine.forEach((s, i) => { if (i && s.syn) d.senses[i].syn = [...s.syn]; else delete d.senses[i].syn; });
      if (mine[0].syn) d.synonyms = [...mine[0].syn]; else delete d.synonyms;
      for (const w of mine.flatMap((s) => s.syn ?? [])) if (!d.relRu?.[w]) { const ru = ruOf(w); if (ru) (d.relRu ??= {})[w] = ru.split(';').slice(0, 2).join(';').trim(); }
    }
    // The card must not show a sentence for another sense than the first when it has a better one.
    const card = d.examples?.find((x) => x.en === e.ex);
    if (card?.s > 0) {
      const better = d.examples.find((x) => x.s === 0 && x.ru && x.en.split(' ').length >= 4 && x.en.length <= 110);
      if (better) { e.ex = better.en; e.exRu = better.ru; }
    }
    moved += r.moved; tied += r.tied; split += r.split;
  }
  if (missing.size) throw new Error(`senses.txt: no such words: ${[...missing].join(', ')}`);
  log(`  senses: ${senses.size} words by hand, first sense changed in ${moved}, ${tied} examples tied, ${split} synonyms moved to their sense, ${easier} easier definitions, ${hard} still hard`);
}
