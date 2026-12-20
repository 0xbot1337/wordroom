// Writes pipeline/agent-data/requests/enrich-NNNN.json: every dictionary word with what its page already has, for LLM
// workers that complete the page (Russian for every sense, sense examples, more examples, synonyms, antonyms,
// word family, sound-alikes, easily confused words, collocations, a usage tip). Merged by lib/enrich.js.
// Usage: node pipeline/src/enrich-requests.js [--force]   (existing request files are kept unless --force)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA = join(ROOT, 'web/public/data');
const OUT = join(ROOT, 'pipeline/agent-data/requests');
const BATCH = 20;
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const force = process.argv.includes('--force');

const m = JSON.parse(readFileSync(join(DATA, 'manifest.json'), 'utf8'));
const details = {};
for (const lv of Object.keys(m.files.details)) for (const f of m.files.details[lv]) Object.assign(details, JSON.parse(readFileSync(join(DATA, f), 'utf8')));
const rows = [];
for (const lv of LEVELS) {
  if (!m.files.levels[lv]) continue;
  const { words } = JSON.parse(readFileSync(join(DATA, m.files.levels[lv]), 'utf8'));
  words.forEach((w, ix) => rows.push({ w, lv, ix }));
}
rows.sort((a, b) => LEVELS.indexOf(a.lv) - LEVELS.indexOf(b.lv) || (a.w.d ?? 0) - (b.w.d ?? 0) || a.ix - b.ix);

const cut = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s || undefined);
const items = [];
for (const { w, lv } of rows) {
  const d = details[w.id] || {};
  const senses = (d.senses || []).slice(0, 8).map((s) => ({ pos: s.pos, def: cut(s.def, 160), ru: s.ru || null, ...(s.ex?.[0]?.en ? { ex: cut(s.ex[0].en, 160) } : {}) }));
  if (!senses.length) senses.push({ pos: w.pos, def: null, ru: w.ru || null });
  const exWithRu = (d.examples || []).filter((x) => x.ru).length;
  const have = {
    syn: d.synonyms || [], ant: d.antonyms || [], fam: d.family || [],
    coll: (d.coll || []).map((c) => c.en).slice(0, 12),
  };
  items.push({ key: w.id, en: w.en, pos: w.pos, level: w.fine || lv, ru: w.ru, senses, examples: exWithRu, have });
}

const INSTRUCTIONS = `You complete word pages of an English learner's dictionary for Russian-speaking students (levels A1–C2). Each request item: {"key", "en" (headword), "pos", "level", "ru" (main Russian translation), "senses": [{"pos", "def" (English definition, may be null), "ru" (Russian, may be null), "ex"? (English example of that sense)}], "examples" (how many translated examples the page already has), "have": {"syn", "ant", "fam", "coll"} (what the page already lists)}.

Return one result item per request item, same order, same "key":
{"key",
 "senses": [ one object per request sense, SAME ORDER and SAME COUNT: {"ru": "Russian translation of THIS sense (1–3 variants separated by \\"; \\", keep the given ru if it is right, fix it if wrong)", "ex": "English example sentence for THIS sense", "exRu": "its Russian translation"} ] — if the request sense has "ex", keep that English sentence as "ex" and translate it; otherwise write a new natural example (6–14 words) for that sense,
 "examples": [{"en", "ru"}] — NEW natural everyday example sentences with the headword (any inflection) and their Russian translations: 3–4 when the page has fewer than 3 translated examples, else 1–2; cover different main senses; 6–16 words; level-appropriate vocabulary; no names Tom/Mary,
 "synonyms": [{"en", "ru"}] — 3–8 real synonyms or near-synonyms for the main sense(s), most useful first (include good ones from "have.syn", drop wrong ones),
 "antonyms": [{"en", "ru"}] — 0–5 real opposites (empty array when the word has none, e.g. most nouns),
 "family": [{"en", "pos", "ru"}] — 2–8 real words of the same root/word family (derivatives, compounds: happy → happiness, unhappy, happily), each with part of speech; empty only when none exist,
 "soundalike": [{"en", "ru", "note"}] — 0–4 words that SOUND or are SPELT similarly and are easy to mix up (homophones, near-homophones, paronyms: quiet/quite, accept/except, desert/dessert); "note" = a short Russian hint how to tell them apart,
 "similar": [{"en", "ru", "note"}] — 0–4 words close in MEANING that learners confuse (make/do, say/tell, borrow/lend), "note" = a short Russian explanation of the difference,
 "coll": [{"en", "ru"}] — 4–8 frequent useful collocations/phrases with the headword not already in "have.coll", with natural Russian equivalents (not calques),
 "tip": "one short Russian usage tip (grammar pattern, preposition, typical mistake, register) or null",
 "hard": true only if you were unsure about this word (rare/technical sense, unclear headword) — it will be re-checked by a stronger model; otherwise false}

Rules: every "en" is real current English; every "ru" is natural, short Russian (dictionary form: verbs in the infinitive, adjectives masculine, nouns nominative singular), no transliteration, no stress marks, no Latin letters inside short "ru" fields. Do not repeat the headword itself in the lists. Prefer fewer, correct items over many doubtful ones. For function words (articles, auxiliaries, pronouns, prepositions) lists may be short or empty, but senses/examples/tip are still required. For junk headwords (not real English, a proper name, offensive) return {"key", "skip": true} only.`;

mkdirSync(OUT, { recursive: true });
let n = 0, written = 0;
for (let i = 0; i < items.length; i += BATCH) {
  const file = join(OUT, `enrich-${String(n++).padStart(4, '0')}.json`);
  if (existsSync(file) && !force) continue;
  writeFileSync(file, JSON.stringify({ kind: 'enrich', instructions: INSTRUCTIONS, items: items.slice(i, i + BATCH) }, null, 1));
  written++;
}
const byLevel = {};
for (const { lv } of rows) byLevel[lv] = (byLevel[lv] || 0) + 1;
console.log(`enrich: ${items.length} words in ${n} files (${written} written)`, byLevel);
// File ranges per level group (for running the workers level by level).
let idx = 0; const ranges = {};
for (const lv of LEVELS) { const c = byLevel[lv] || 0; ranges[lv] = [Math.floor(idx / BATCH), Math.floor((idx + c - 1) / BATCH)]; idx += c; }
console.log('file ranges', JSON.stringify(ranges));
