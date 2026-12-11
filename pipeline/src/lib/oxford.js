// The Oxford 3000/5000 word list (pipeline/cache/oxford3000-5000.html), used ONLY as a level signal:
// headword + part of speech + CEFR level. No definitions, audio links or any other Oxford content is read or shipped.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE_DIR } from '../sources.js';

export const OXFORD_PATH = join(CACHE_DIR, 'oxford3000-5000.html');
const POS = {
  noun: 'noun', verb: 'verb', adjective: 'adj', adverb: 'adv', pronoun: 'pron', preposition: 'prep', determiner: 'det',
  number: 'num', 'ordinal number': 'num', conjunction: 'conj', exclamation: 'interj', 'modal verb': 'modal',
  'auxiliary verb': 'verb', 'linking verb': 'verb', 'indefinite article': 'det', 'definite article': 'det', 'infinitive marker': 'particle',
};

// -> Map(lowercase headword -> [{head, pos, level, ox3000: bool}]) (empty when the file is missing)
export function loadOxford(path = OXFORD_PATH) {
  const out = new Map();
  if (!existsSync(path)) return out;
  const html = readFileSync(path, 'utf8');
  const re = /<li data-hw="([^"]+)"([^>]*)>([\s\S]*?)<\/li>/g;
  for (const m of html.matchAll(re)) {
    const head = m[1].replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').trim();
    const lvl = (m[2].match(/data-ox5000="([abc][12])"/) || m[2].match(/data-ox3000="([abc][12])"/))?.[1];
    if (!head || !lvl) continue;
    const posRaw = m[3].match(/class="pos">([^<]*)</)?.[1]?.trim() || '';
    const row = { head, pos: POS[posRaw] || 'noun', level: lvl.toUpperCase(), ox3000: /data-ox3000=/.test(m[2]) };
    const k = head.toLowerCase();
    if (!out.has(k)) out.set(k, []);
    out.get(k).push(row);
  }
  return out;
}

// The level of a lemma (optionally for one part of speech): the lowest level among matching rows.
export function oxfordLevel(ox, lemma, pos = null) {
  const rows = ox.get(String(lemma).toLowerCase());
  if (!rows) return null;
  const lv = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const pick = (rs) => rs.reduce((best, r) => (best == null || lv.indexOf(r.level) < lv.indexOf(best) ? r.level : best), null);
  if (pos) {
    const same = rows.filter((r) => r.pos === pos || (pos === 'modal' && r.pos === 'verb') || (pos === 'phrasal' && r.pos === 'verb'));
    if (same.length) return pick(same);
  }
  return pick(rows);
}
