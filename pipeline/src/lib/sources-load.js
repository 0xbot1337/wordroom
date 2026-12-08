// Loaders for the parsed open sources used by the full build.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { readLines, sourcePath, cleanMarkup } from './util.js';
import { EN_COMPACT } from '../extract-en.js';

export const WIKT_POS = {
  noun: 'noun', verb: 'verb', adj: 'adj', adv: 'adv', pron: 'pron', prep: 'prep', conj: 'conj', det: 'det', article: 'det',
  num: 'num', intj: 'interj', interj: 'interj', phrase: 'phrase', prep_phrase: 'phrase', particle: 'particle', contraction: 'phrase',
  postp: 'prep',
};

const BAD_SENSE = new Set(['obsolete', 'archaic', 'misspelling', 'abbreviation', 'initialism', 'acronym', 'offensive', 'slur', 'ethnic',
  'derogatory', 'vulgar', 'no-gloss', 'form-of', 'alt-of', 'error-lua-exec', 'dated', 'dialectal', 'nonstandard', 'proscribed', 'pejorative', 'rare']);
const RARE_CAT = /obsolete|archaic|offensive|vulgar|slur|ethnic/i;

const LENIENT_OK = new Set(['derogatory', 'dated', 'rare', 'pejorative', 'dialectal', 'nonstandard', 'abbreviation', 'initialism', 'acronym']);
export function senseOk(s, lenient = false) {
  if (!s.g || s.fo || s.ao) return false;
  if ((s.t || []).some((t) => BAD_SENSE.has(t) && !(lenient && LENIENT_OK.has(t)))) return false;
  if ((s.cat || []).some((c) => RARE_CAT.test(c))) return false;
  if (/^(Alternative|Obsolete|Archaic|Misspelling|Synonym) (form|spelling|of)\b/i.test(s.g)) return false;
  if (!lenient && /^(Abbreviation|Initialism|Acronym|Clipping) of\b/i.test(s.g)) return false;
  return true;
}

export const FORM_SENSE = (s) => !!(s.fo || (s.t || []).includes('form-of'));

export async function loadEnwikt(log) {
  const byWord = new Map();
  const formOf = new Map(); // form -> Set(lemma)
  const altOf = new Map(); // alt spelling -> Set(lemma)
  const addTo = (m, k, v) => { if (k === v) return; let s = m.get(k); if (!s) m.set(k, (s = new Set())); s.add(v); };
  let n = 0;
  for await (const line of readLines(EN_COMPACT)) {
    if (!line) continue;
    const r = JSON.parse(line);
    n++;
    r.P = WIKT_POS[r.pos] || null;
    for (const s of r.s) {
      for (const l of s.fo || []) addTo(formOf, r.w, l);
      if (s.ao && !(s.t || []).some((t) => t === 'obsolete' || t === 'archaic' || t === 'misspelling')) for (const l of s.ao) addTo(altOf, r.w, l);
    }
    if (r.P && r.s.some(senseOk)) {
      for (const [form, tags] of r.f || []) {
        if (tags.some((t) => /^(plural|past|participle|third-person|comparative|superlative|gerund|present)$/.test(t)) && !tags.some((t) => /obsolete|archaic|dialectal|nonstandard|rare|alternative/.test(t))) addTo(formOf, form, r.w);
      }
    }
    let a = byWord.get(r.w);
    if (!a) byWord.set(r.w, (a = []));
    a.push(r);
  }
  log(`  en-wikt compact: ${n} records, ${byWord.size} words, ${formOf.size} forms, ${altOf.size} alt spellings`);
  return { byWord, formOf, altOf };
}

export async function loadRuwikt() {
  const byWord = new Map(); // word -> Map(pos -> [records])
  for await (const line of readLines(sourcePath('kaikki-ruwikt'))) {
    if (!line) continue;
    const o = JSON.parse(line);
    if (o.lang_code && o.lang_code !== 'en') continue;
    const P = WIKT_POS[o.pos] || (o.pos === 'abbrev' || o.pos === 'name' ? null : null);
    if (!P) continue;
    const rec = {
      senses: (o.senses || []).filter((s) => s.glosses?.[0] && !(s.tags || []).includes('form-of') && !(s.tags || []).includes('no-gloss'))
        .map((s) => ({ g: s.glosses[0], tags: [...(s.tags || []), ...(s.raw_tags || [])], ex: (s.examples || []).filter((e) => e.text && e.translation).map((e) => ({ en: e.text, ru: e.translation })) })),
      syn: (o.synonyms || []).map((x) => [x.word, x.sense_index || 0]).filter((x) => x[0]),
      ant: (o.antonyms || []).map((x) => [x.word, x.sense_index || 0]).filter((x) => x[0]),
      ipa: (o.sounds || []).map((x) => x.ipa).filter(Boolean),
    };
    let m = byWord.get(o.word);
    if (!m) byWord.set(o.word, (m = new Map()));
    if (!m.has(P)) m.set(P, []);
    m.get(P).push(rec);
  }
  return byWord;
}

export async function loadSimple() {
  const byWord = new Map(); // word -> Map(pos -> [{g, ex[], syn[], ant[]}])
  for await (const line of readLines(sourcePath('kaikki-simple'))) {
    if (!line) continue;
    const o = JSON.parse(line);
    const P = WIKT_POS[o.pos];
    if (!P || !o.word) continue;
    let m = byWord.get(o.word);
    if (!m) byWord.set(o.word, (m = new Map()));
    const list = m.get(P) || [];
    for (const s of o.senses || []) {
      const g = cleanMarkup(s.glosses?.[s.glosses.length - 1]);
      if (!g || s.form_of || (s.tags || []).includes('form-of')) continue;
      if (/^(The |An? )?(plural|past tense|past participle|present participle|third[- ]person|comparative|superlative) (form )?of\b/i.test(g)) continue;
      list.push({ g, ex: (s.examples || []).map((e) => e.text).filter((t) => t && t.length <= 140), syn: (s.synonyms || []).map((x) => x.word).filter(Boolean), ant: (s.antonyms || []).map((x) => x.word).filter(Boolean) });
    }
    m.set(P, list);
  }
  return byWord;
}

const WD_POS = { Noun: 'noun', Verb: 'verb', Adjective: 'adj', Adverb: 'adv', Pronoun: 'pron', Preposition: 'prep', Conjunction: 'conj', Numeral: 'num', Interjection: 'interj', Phrase: 'phrase', Determiner: 'det', Article: 'det', Particle: 'particle', Idiom: 'phrase', Proverb: 'phrase' };
export function loadWikdict() {
  const db = new DatabaseSync(sourcePath('wikdict'), { readOnly: true });
  const byWord = new Map(); // word -> [{pos, sense, trans[], score, imp}]
  for (const r of db.prepare('SELECT lexentry, sense, written_rep, trans_list, score, importance FROM translation').iterate()) {
    const posName = String(r.lexentry).split('__')[1];
    const pos = WD_POS[posName];
    if (!pos) continue;
    let a = byWord.get(r.written_rep);
    if (!a) byWord.set(r.written_rep, (a = []));
    a.push({ pos, sense: r.sense || '', trans: String(r.trans_list).split(' | '), score: r.score, imp: r.importance });
  }
  db.close();
  return byWord;
}

export function loadLemmatization() {
  const formToLemma = new Map();
  for (const line of readFileSync(sourcePath('lemmatization'), 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
    const [lemma, form] = line.split('\t');
    if (!lemma || !form || lemma === form) continue;
    let s = formToLemma.get(form);
    if (!s) formToLemma.set(form, (s = new Set()));
    s.add(lemma);
  }
  return formToLemma;
}
