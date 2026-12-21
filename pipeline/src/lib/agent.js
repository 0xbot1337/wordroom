// LLM-annotated data (spec/v3-plan.md §1.8). The build writes work lists to
// pipeline/agent-data/requests/<kind>-<NNN>.json ({kind, instructions, items}) and reads the committed answers
// from pipeline/agent-data/results/*.json ({kind, items}: one result per request item, same order, same key).
// Results are indexed by kind + key, so the build is deterministic and works with no or partial results.
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PIPELINE_DIR } from '../sources.js';

export const AGENT_DIR = join(PIPELINE_DIR, 'agent-data');
export const REQUESTS_DIR = join(AGENT_DIR, 'requests');
export const RESULTS_DIR = process.env.WORDROOM_RESULTS_DIR || join(AGENT_DIR, 'results');
export const LEVEL_CODES = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export const COLLOC_PATTERNS = ['adj+noun', 'verb+noun', 'noun+noun', 'verb+prep', 'adv+adj', 'verb+adv', 'noun+prep', 'prep+noun', 'phrase', 'idiom'];

const CYR = /[а-яё]/i;
const LATIN = /[a-z]/i;
const STRESS = /[̀́]/;
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;

const COMMON = [
  'Output: one JSON file {"kind": "<same kind>", "items": [...]} with exactly one result object per request item, in the same order, each with the same "key" as its request item. No comments, no extra keys at the top level.',
  'Russian: natural, short and learner-friendly (the learners are Russian-speaking students of English, levels A1–C2). Use the dictionary form a Russian dictionary would give. No transliteration, no stress marks (no ´), no English words inside Russian fields, no quotes around the translation, no trailing full stop in short translations.',
  'Several Russian variants are separated by "; " (semicolon + space), the most common/most useful first, at most 3 variants; do not put explanations in parentheses unless they are needed to tell senses apart (then keep them short, e.g. «бросить (привычку)»).',
  'Junk items (not real English, a proper name, a misspelling, offensive or sexual content, a fragment that makes no sense on its own) get "ru": null — keep the item with its key, add nothing else.',
];

// Per kind: batch size, file prefix, instructions for the worker, and the result checker.
export const KINDS = {
  word: {
    batch: 250,
    instructions: [
      'Task: translate English dictionary headwords into Russian for a learner dictionary.',
      'Request item: {"key", "en" (the headword), "pos" (part of speech: noun, verb, adj, adv, phrase, …), "defs" (its main English definitions, most important first), "ex"? (an English example)}.',
      'Result item: {"key": same key, "ru": "1–3 Russian translations separated by \'; \'" or null, "level"?: "A1"|"A2"|"B1"|"B2"|"C1"|"C2"}.',
      '"ru" translates the MAIN sense (the first definition) for the given part of speech: a verb gets a Russian infinitive (imperfective first if both are common: «отказываться; отказаться» is fine), an adjective gets a masculine adjective, a noun gets a noun in the nominative singular (plural only for plural-only words). Keep it to the words a Russian learner dictionary would show — max ~40 characters in total.',
      '"level" (optional but wanted): your estimate of the CEFR level at which a learner usually meets this word (A1 = very basic everyday words … C2 = rare/specialised).',
      'Return "ru": null when the headword is not a real current English word, is only a proper name, an abbreviation nobody would study, a non-English word, a pure inflected form (e.g. "taller"), offensive/sexual slang, or when no Russian translation is possible.',
      ...COMMON,
    ],
    check(item, req, e) {
      if (item.ru !== null) {
        ruField(item.ru, e, 'ru', 60);
        if (isStr(item.ru) && item.ru.split('; ').length > 3) e('ru has more than 3 variants');
      }
      if (item.level !== undefined && item.level !== null && !LEVEL_CODES.includes(item.level)) e('level must be A1..C2');
    },
  },
  colloc: {
    batch: 250,
    instructions: [
      'Task: translate English collocations (typical word combinations) into Russian for learners.',
      'Request item: {"key", "en" (the collocation, e.g. "make a decision"), "head" (its main word), "headRu"? (Russian of the main word), "pattern" (adj+noun, verb+noun, noun+noun, verb+prep, adv+adj, verb+adv, noun+prep, prep+noun, phrase, idiom), "ex"? (an English example that already has a translation)}.',
      'Result item: {"key": same key, "ru": "Russian equivalent" or null, "ex"?: "English example sentence", "exRu"?: "its Russian translation"}.',
      '"ru": the natural Russian equivalent of the whole combination as a Russian speaker would say it («принять решение» for "make a decision", «сильный дождь» for "heavy rain"), not a word-by-word calque; 1–2 variants separated by "; ", max ~50 characters.',
      'Only when the request item has NO "ex": also give "ex" — one short, natural, everyday English sentence (5–12 words, A2–B1 vocabulary where possible, no names like Tom/Mary) that contains the collocation exactly (inflection allowed), and "exRu" — its natural Russian translation. When "ex" is given, do not return ex/exRu.',
      'Return "ru": null for combinations that are not a real collocation (a random word pair, a fragment of a longer phrase, a wrong part of speech), or are offensive.',
      ...COMMON,
    ],
    check(item, req, e) {
      if (item.ru !== null) ruField(item.ru, e, 'ru', 70);
      exPair(item, e, !!req?.ex);
    },
  },
  'colloc-gen': {
    batch: 60,
    instructions: [
      'Task: for each English head word, list the most useful collocations a learner should know.',
      'Request item: {"key", "head" (the word), "pos" (its part of speech: noun, verb or adj), "ru" (its Russian translation), "level" (its CEFR level), "have" (collocations we already have for it — you may repeat a few of them if they are among the most useful, but prefer adding missing ones)}.',
      'Result item: {"key": same key, "items": [{"en", "ru", "pattern", "ex", "exRu"}, …]} with 4–10 collocations, the most useful first (high frequency, everyday, typical for exams and conversation). Use an empty "items" array only for a head word that has no useful collocations.',
      '"en": the collocation in its citation form, lowercase except proper names, with the head word in it: "make a decision", "heavy rain", "pay attention to", "fall asleep", "on purpose" — keep articles/prepositions that are part of the pattern, use "your"/"someone"/"something" for open slots ("lose your temper", "remind someone of something"). 2–5 words. No full sentences, no single words, no phrasal verbs on their own (a phrasal verb with its typical object is fine: "turn off the light").',
      '"pattern": one of adj+noun, verb+noun, noun+noun, verb+prep, adv+adj, verb+adv, noun+prep, prep+noun, phrase, idiom.',
      '"ru": the natural Russian equivalent of the whole combination (not a calque), 1–2 variants separated by "; ".',
      '"ex": one short natural English sentence (5–12 words) using the collocation (inflection allowed), simple vocabulary, no names like Tom/Mary; "exRu": its natural Russian translation.',
      'Do not invent rare or literary combinations; do not repeat the same collocation with only the article changed.',
      ...COMMON.filter((x) => !x.startsWith('Junk')),
    ],
    check(item, req, e) {
      if (!Array.isArray(item.items)) { e('items must be an array'); return; }
      if (item.items.length > 12) e('items: at most 12 collocations');
      const seen = new Set();
      item.items.forEach((c, i) => {
        const ee = (m) => e(`items[${i}].${m}`);
        if (!c || typeof c !== 'object') { ee('must be an object'); return; }
        if (!isStr(c.en) || CYR.test(c.en) || !LATIN.test(c.en)) ee('en must be English text');
        else {
          const n = c.en.trim().split(/\s+/).length;
          if (n < 2 || n > 6) ee(`en "${c.en}" must have 2–6 words`);
          if (c.en.length > 50) ee('en too long');
          if (seen.has(c.en.toLowerCase())) ee(`duplicate collocation "${c.en}"`);
          seen.add(c.en.toLowerCase());
        }
        ruField(c.ru, ee, 'ru', 70);
        if (!COLLOC_PATTERNS.includes(c.pattern)) ee(`pattern must be one of ${COLLOC_PATTERNS.join(', ')}`);
        enSentence(c.ex, ee, 'ex');
        ruField(c.exRu, ee, 'exRu', 220, true);
      });
    },
  },
  phrasal: {
    batch: 40,
    instructions: [
      'Task: annotate English phrasal verbs for Russian-speaking learners.',
      'Request item: {"key", "en" (the phrasal verb, e.g. "turn off"), "senses" ([{"def", "ex"?}] — English Wiktionary senses, most common first; may be incomplete or include rare senses), "examples"? (real English sentences that contain it)}.',
      'Result item: {"key": same key, "ru": "main Russian translations, 1–3 variants separated by \'; \'", "senses": [{"def", "ru", "ex"?, "exRu"?}], "separable": true | false | "both", "example": "English sentence", "exampleRu": "its Russian translation", "level": "A1".."C2", "particleMeaning"?: "short Russian note"} — or {"key", "ru": null} for junk.',
      '"senses": the 1–4 most common senses for a learner (drop rare/technical/vulgar ones): "def" = a short simple English definition (max 90 characters, may be your own wording), "ru" = Russian for that sense (1–2 variants), optional "ex"/"exRu" = a short example for that sense and its translation.',
      '"separable": true when an object can go between the verb and the particle ("turn the light off", "turn it off"), false when it cannot ("look after the kids", never "look the kids after") or the verb takes no object, "both" when it depends on the sense.',
      '"example": one short natural everyday sentence (5–12 words) with the most common sense — prefer one of the given "examples" if it is good and short; no names like Tom/Mary unless taken from the given examples. "exampleRu": its natural Russian translation.',
      '"level": the CEFR level at which learners usually learn this phrasal verb (A2 for "get up", B1 for "give up", B2 for "put up with", C1/C2 for rare ones).',
      '"particleMeaning" (optional): what the particle adds here, in Russian, max ~80 characters («OFF — отключение, прекращение»).',
      'Return {"key", "ru": null} for items that are not real phrasal verbs (a verb + a preposition used literally, e.g. "go to"), are archaic/very rare, or are vulgar.',
      ...COMMON.filter((x) => !x.startsWith('Junk')),
    ],
    check(item, req, e) {
      if (item.ru === null) return;
      ruField(item.ru, e, 'ru', 80);
      if (!Array.isArray(item.senses) || !item.senses.length || item.senses.length > 5) e('senses must have 1–5 items');
      else item.senses.forEach((s, i) => {
        const ee = (m) => e(`senses[${i}].${m}`);
        if (!isStr(s?.def) || CYR.test(s.def) || s.def.length > 120) ee('def must be English, ≤ 120 chars');
        ruField(s?.ru, ee, 'ru', 80);
        if (s?.ex !== undefined) enSentence(s.ex, ee, 'ex');
        if (s?.exRu !== undefined) ruField(s.exRu, ee, 'exRu', 220, true);
      });
      if (![true, false, 'both'].includes(item.separable)) e('separable must be true, false or "both"');
      enSentence(item.example, e, 'example');
      ruField(item.exampleRu, e, 'exampleRu', 220, true);
      if (!LEVEL_CODES.includes(item.level)) e('level must be A1..C2');
      if (item.particleMeaning !== undefined && item.particleMeaning !== null) ruField(item.particleMeaning, e, 'particleMeaning', 120, true);
    },
  },
  // Full word-page enrichment (requests by src/enrich-requests.js; merged by lib/enrich.js). The request file's
  // "instructions" field is the worker's contract; this checker enforces its shape.
  enrich: {
    batch: 20,
    instructions: ['See the "instructions" field of the request file.', ...COMMON],
    check(item, req, e) {
      if (item.skip === true) return;
      const n = req?.senses?.length ?? 0;
      if (!Array.isArray(item.senses) || item.senses.length !== n) { e(`senses must be an array of ${n} objects aligned with the request senses`); }
      else item.senses.forEach((s, i) => {
        const se = (m) => e(`senses[${i}].${m}`);
        if (!s || typeof s !== 'object') { se('must be an object'); return; }
        ruField(s.ru, se, 'ru', 90);
        if (s.ex != null || s.exRu != null) { enSentence(s.ex, se, 'ex'); ruField(s.exRu, se, 'exRu', 240, true); }
      });
      const list = (name, min, max, { pos = false, note = false } = {}) => {
        const v = item[name];
        if (!Array.isArray(v)) { e(`${name} must be an array`); return; }
        if (v.length < min) e(`${name}: at least ${min} expected`);
        if (v.length > max) e(`${name}: at most ${max}`);
        v.forEach((x, i) => {
          const xe = (m) => e(`${name}[${i}].${m}`);
          if (!x || typeof x !== 'object') { xe('must be {en, ru}'); return; }
          if (!isStr(x.en) || CYR.test(x.en) || x.en.length > 60) xe('en must be a short English word/phrase');
          if (req && isStr(x.en) && x.en.toLowerCase() === String(req.en).toLowerCase()) xe('en must differ from the headword');
          ruField(x.ru, xe, 'ru', 80);
          if (pos && !isStr(x.pos)) xe('pos missing');
          if (note && x.note != null) ruField(x.note, xe, 'note', 220, true);
        });
      };
      if (!Array.isArray(item.examples)) e('examples must be an array');
      else item.examples.forEach((x, i) => { const xe = (m) => e(`examples[${i}].${m}`); enSentence(x?.en, xe, 'en'); ruField(x?.ru, xe, 'ru', 240, true); });
      list('synonyms', 0, 10); list('antonyms', 0, 6); list('family', 0, 10, { pos: true });
      list('soundalike', 0, 5, { note: true }); list('similar', 0, 5, { note: true }); list('coll', 0, 10);
      if (item.tip != null) ruField(item.tip, e, 'tip', 260, true);
      if (item.hard != null && typeof item.hard !== 'boolean') e('hard must be true/false');
    },
  },
  // Wordroom 1 words re-checked for a correct first meaning (requests by src/legacy-ru-requests.js).
  'legacy-ru': {
    batch: 250,
    instructions: ['See the "instructions" field of the request file.', ...COMMON],
    check(item, req, e) { if (item.ru === null || item.ru === undefined) e('ru must be a string (return the current translation when it is fine)'); else ruField(item.ru, e, 'ru', 120); },
  },
  'collocation-list': {
    batch: 250,
    instructions: [
      'Task: translate short English word combinations shown on a learner dictionary page into Russian.',
      'Request item: {"key", "en" (the combination, e.g. "strong coffee", "give up smoking"), "word" (the dictionary word it belongs to), "wordRu" (Russian of that word)}.',
      'Result item: {"key": same key, "ru": "natural Russian equivalent" or null}.',
      '"ru": how a Russian speaker would say the whole combination («крепкий кофе», «бросить курить»), 1–2 variants separated by "; ", max ~50 characters. Keep the meaning of "word" that fits the combination.',
      ...COMMON,
    ],
    check(item, req, e) { if (item.ru !== null) ruField(item.ru, e, 'ru', 70); },
  },
  example: {
    batch: 250,
    instructions: [
      'Task: translate English example sentences from a learner dictionary into Russian.',
      'Request item: {"key", "en" (the example: a sentence or a short phrase), "word" (the dictionary word it illustrates), "wordRu" (Russian of that word)}.',
      'Result item: {"key": same key, "ru": "Russian translation" or null}.',
      '"ru": a natural, faithful Russian translation of the whole example, using a translation of "word" that fits the context; keep a phrase a phrase and a sentence a sentence (with its final punctuation). Address "you" as «ты» unless the context is clearly formal or plural.',
      'Return "ru": null for examples that are broken, offensive, sexual, or make no sense without their source.',
      ...COMMON.filter((x) => !x.startsWith('Several')),
    ],
    check(item, req, e) { if (item.ru !== null) ruField(item.ru, e, 'ru', 300, true); },
  },
};

function ruField(v, e, name, max, sentence = false) {
  if (!isStr(v)) { e(`${name} must be a non-empty string`); return; }
  if (!CYR.test(v)) e(`${name} "${v}" has no Cyrillic`);
  if (LATIN.test(v) && !sentence) e(`${name} "${v}" contains Latin letters`);
  if (STRESS.test(v)) e(`${name} "${v}" has stress marks`);
  if (v.length > max) e(`${name} is ${v.length} chars (max ${max})`);
  if (v !== v.trim()) e(`${name} has leading/trailing spaces`);
}
function enSentence(v, e, name) {
  if (!isStr(v)) { e(`${name} must be a non-empty English string`); return; }
  if (CYR.test(v)) e(`${name} must be English`);
  if (v.length > 200) e(`${name} too long`);
}
function exPair(item, e, given) {
  if (item.ex === undefined && item.exRu === undefined) return;
  if (given) { e('ex/exRu must be omitted when the request gives ex'); return; }
  enSentence(item.ex, e, 'ex');
  ruField(item.exRu, e, 'exRu', 220, true);
}

// Checks one result file against its request: -> list of error strings.
// Small editorial corrections for the frozen batches. Keep raw agent files intact.
const fixes=new Map([
  ['B1:diaper',['synonyms',s=>s.replace('Br. E','брит.')]],
  ['B1:dishwasher',['synonyms',s=>s.replace('Br. E','брит.')]],
  ['B1:campsite',['synonyms',s=>s.replace('Br. E','брит.')]],
  ['B2:dissertation',['coll',s=>s.replace('диссертация на степень PhD','диссертация на соискание степени доктора философии')]],
  ['C2:manifold',['senses',s=>s.replace('полигональная сетка (3D-модель)','замкнутая полигональная сетка (трёхмерная модель)')]],
]);
export function editEnrichment(item,rq){
  const fix=fixes.get(item?.key);
  if(fix){
    const [field,edit]=fix;
    if(Array.isArray(item[field]))return {...item,[field]:item[field].map(x=>typeof x?.ru==='string'?{...x,ru:edit(x.ru)}:x)};
  }
  if(item?.key==='C2:sharp tongue' && Array.isArray(item.senses)){
    return {...item,senses:item.senses.map((s,i)=>rq?.senses?.[i]?.def==='a bitter or critical manner of speaking' && s && !s.ex
      ? {...s,ex:'Her sharp tongue often gets her into trouble.',exRu:'Из-за своего острого языка она часто попадает в неприятности.'}:s)};
  }
  return item;
}

export function checkResult(res, req) {
  const errs = [];
  if (!res || typeof res !== 'object' || Array.isArray(res)) return ['result must be an object {"kind", "items"}'];
  const K = KINDS[res.kind];
  if (!K) return [`unknown kind "${res.kind}"`];
  if (req && req.kind !== res.kind) errs.push(`kind "${res.kind}" differs from the request kind "${req.kind}"`);
  if (!Array.isArray(res.items)) return [...errs, 'items must be an array'];
  if (req) {
    if (res.items.length !== req.items.length) errs.push(`${res.items.length} result items, the request has ${req.items.length}`);
  }
  res.items.forEach((it, i) => {
    const pre = `items[${i}]${it && it.key != null ? ` (${it.key})` : ''}: `;
    const e = (m) => errs.push(pre + m);
    if (!it || typeof it !== 'object') { e('must be an object'); return; }
    const rq = req?.items?.[i];
    if (rq && it.key !== rq.key) e(`key ${JSON.stringify(it.key)} != request key ${JSON.stringify(rq.key)} (same order required)`);
    if (res.kind !== 'colloc-gen' && res.kind !== 'enrich' && it.ru === undefined) e('ru missing (use null for junk)');
    K.check(res.kind==='enrich'?editEnrichment(it,rq):it, rq, e);
  });
  return errs;
}

// All committed results -> { get(kind, key), size(kind), files }. Items that fail the per-kind check are ignored.
import {requestSenses} from './sense-match.js';
export function loadResults(log = () => {}) {
  const byKind = new Map();
  const files = [];
  let bad = 0;
  if (existsSync(RESULTS_DIR)) {
    for (const f of readdirSync(RESULTS_DIR).filter((x) => x.endsWith('.json')).sort()) {
      let res;
      try { res = JSON.parse(readFileSync(join(RESULTS_DIR, f), 'utf8')); } catch { log(`  agent results: ${f} is not valid JSON, skipped`); continue; }
      const K = KINDS[res?.kind];
      if (!K || !Array.isArray(res.items)) { log(`  agent results: ${f} has no known kind/items, skipped`); continue; }
      let req = null;
      try { req = JSON.parse(readFileSync(join(REQUESTS_DIR, f), 'utf8')); } catch { /* request file may be gone */ }
      files.push(f);
      let m = byKind.get(res.kind);
      if (!m) byKind.set(res.kind, (m = new Map()));
      res.items.forEach((it, i) => {
        if (!it || typeof it !== 'object' || it.key == null) { bad++; return; }
        const rq = req?.items?.find?.((x) => x.key === it.key) ?? req?.items?.[i];
        if(res.kind==='enrich')it=editEnrichment(it,rq);
        const errs = [];
        K.check(it, rq && rq.key === it.key ? rq : null, (msg) => errs.push(msg));
        if (errs.length) { bad++; return; }
        if (res.kind==='enrich') it[requestSenses]=rq?.key===it.key ? rq.senses : [];
        m.set(String(it.key), it);
      });
    }
  }
  const counts = Object.fromEntries([...byKind].map(([k, m]) => [k, m.size]));
  if (files.length) log(`  agent results: ${files.length} files, ${JSON.stringify(counts)}${bad ? `, ${bad} invalid items ignored` : ''}`);
  return {
    files,
    counts,
    get: (kind, key) => byKind.get(kind)?.get(String(key)),
    has: (kind, key) => !!byKind.get(kind)?.has(String(key)),
    size: (kind) => byKind.get(kind)?.size || 0,
  };
}

// Collects request items during the build; write() replaces the request files (only with --write-requests).
export class RequestList {
  constructor() { this.items = new Map(); this.seen = new Set(); }
  // prio: lower = more important (written first); items with a result already are skipped by the caller
  add(kind, item, prio = 0) {
    if (!KINDS[kind]) throw new Error('unknown request kind ' + kind);
    const k = kind + '\u0000' + item.key;
    if (this.seen.has(k)) return false;
    this.seen.add(k);
    let a = this.items.get(kind);
    if (!a) this.items.set(kind, (a = []));
    a.push({ prio, item });
    return true;
  }
  count(kind) { return this.items.get(kind)?.length || 0; }
  counts() { return Object.fromEntries(Object.keys(KINDS).map((k) => [k, this.count(k)])); }
  // caps: {kind: max items}. Files whose results exist are kept; new files are numbered after them.
  write({ caps = {}, log = () => {} } = {}) {
    mkdirSync(REQUESTS_DIR, { recursive: true });
    const answered = new Set(existsSync(RESULTS_DIR) ? readdirSync(RESULTS_DIR).filter((f) => f.endsWith('.json')) : []);
    const kept = [];
    for (const f of readdirSync(REQUESTS_DIR).filter((x) => x.endsWith('.json'))) {
      if (answered.has(f) || f.startsWith('enrich-')) kept.push(f); else unlinkSync(join(REQUESTS_DIR, f)); // enrich files come from src/enrich-requests.js
    }
    const written = [];
    for (const [kind, K] of Object.entries(KINDS)) {
      const list = (this.items.get(kind) || []).slice().sort((a, b) => a.prio - b.prio || (String(a.item.key) < String(b.item.key) ? -1 : 1));
      const items = list.slice(0, caps[kind] ?? Infinity).map((x) => x.item);
      let n = Math.max(0, ...kept.map((f) => f.match(/^(.+)-(\d{3})\.json$/)).filter((m) => m && m[1] === kind).map((m) => +m[2]));
      for (let i = 0; i < items.length; i += K.batch) {
        n++;
        const name = `${kind}-${String(n).padStart(3, '0')}.json`;
        const body = { kind, instructions: K.instructions.join('\n'), items: items.slice(i, i + K.batch) };
        writeFileSync(join(REQUESTS_DIR, name), JSON.stringify(body, null, 1) + '\n');
        written.push({ file: `pipeline/agent-data/requests/${name}`, kind, count: body.items.length });
      }
      if (list.length > items.length) log(`  requests ${kind}: ${list.length} candidates, capped at ${items.length}`);
    }
    writeFileSync(join(AGENT_DIR, 'requests-index.json'), JSON.stringify(written, null, 1) + '\n');
    log(`  requests written: ${written.length} files (${Object.entries(KINDS).map(([k]) => `${k} ${written.filter((w) => w.kind === k).length}`).join(', ')}); kept ${kept.length} answered`);
    return written;
  }
}
