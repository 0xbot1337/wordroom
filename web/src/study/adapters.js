// Collection adapters: turn level rows, phrasal entries, image materials and custom words into
// one StudyItem shape, and their rich data into one Details shape. Every study component works
// with these shapes only, so it does not care which collection a word came from.
//
// StudyItem:
//   { key: 'words:A1:you', collection: 'words', id: 'A1:you', en, ru, pos (code), posLabel?,
//     level ('A1'… or null), lsrc, tag? (badge text for phrasal/images), band (distractor group),
//     ipa (main IPA, no slashes), audio (clip hash or null), ex, exRu, variants: [],
//     sentenceHint?, sentenceAnswer?, sentenceParts?, practiceForms?, examples? (inline),
//     details: () => Promise<Details | null> }
//
// Details (normalised from ARCHITECTURE §2.5 and the old lexicon shape):
//   { ipa: {uk, us} | null, senses: [{pos, def, ru, ex:[{en, ru}]}],
//     examples: [{en, ru, src, sid, author, ruSid, ruAuthor, cloze?}],
//     synonyms, antonyms, family, related, collocations: string[], confusing: string,
//     register: string[], forms: [{label, value, base?}], srcs: string[],
//     phrasal?: {structure, particle, usage: string[], senses: [[ru, en, ruEx]]},
//     studyNote?, symbol?, comparisons?: [{kind, title, members: [{key, id, en, ru}]}], tags? }
import { getLevel, getDetails, getPhrasal, getImages, getColloc, resolveWord, findLemma } from '../lib/data.js';
import { regularForms } from './cloze.js';
import { getItem, itemsOf, settings } from '../lib/store.js';
import { POS, posFromRu } from '../lib/labels.js';

export const COLLECTIONS = ['words', 'phrasal', 'images', 'custom', 'colloc'];

export const keyOf = (c, id) => `${c}:${id}`;

/** 'words:A1:you' → { c: 'words', id: 'A1:you' }. */
export function parseKey(key) {
  const s = String(key ?? '');
  const i = s.indexOf(':');
  return i < 0 ? { c: 'words', id: s } : { c: s.slice(0, i), id: s.slice(i + 1) };
}

const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()) : []);

// ---------------------------------------------------------------- details normalisation
const FORM_LABELS = {
  plural: 'Множественное число',
  past: 'Прошедшее время',
  pp: 'Причастие прошедшего времени',
  ing: 'Форма на -ing',
  third: 'He / she / it',
  comparative: 'Сравнительная степень',
  superlative: 'Превосходная степень',
};
const FORM_ORDER = Object.keys(FORM_LABELS);

/** Forms object ({past, pp…}) or old list ([['Базовая','go'], ['Past simple','went']]) → [{label, value, base?}]. */
export function normalizeForms(forms) {
  if (!forms) return [];
  if (typeof forms === 'string') return forms.trim() ? [{ label: 'Формы', value: forms.trim() }] : [];
  if (Array.isArray(forms)) {
    return forms
      .filter((f) => Array.isArray(f) && f[1])
      .map(([label, value]) => (label === 'Базовая' ? { label: 'Базовая форма', value: String(value), base: true } : { label: String(label), value: String(value) }));
  }
  const keys = Object.keys(forms).sort((a, b) => (FORM_ORDER.indexOf(a) + 1 || 99) - (FORM_ORDER.indexOf(b) + 1 || 99));
  return keys.filter((k) => forms[k]).map((k) => ({ key: k, label: FORM_LABELS[k] ?? k, value: String(forms[k]) }));
}

/** IPA in any stored shape → { uk, us } or null. */
export function normalizeIpa(ipa, fallback = '') {
  const clean = (s) => String(s ?? '').replace(/^[/[]+|[/\]]+$/g, '').trim();
  if (ipa && typeof ipa === 'object' && !Array.isArray(ipa)) {
    const uk = clean(ipa.uk);
    const us = clean(ipa.us);
    if (uk || us) return { uk: uk || us, us: us || uk };
  }
  if (Array.isArray(ipa) && ipa.length) {
    const main = clean(ipa[0]);
    if (main) return { uk: main, us: main };
  }
  if (typeof ipa === 'string' && clean(ipa)) return { uk: clean(ipa), us: clean(ipa) };
  const f = clean(fallback);
  return f ? { uk: f, us: f } : null;
}

/** One example in the new or the old shape → {en, ru, src, sid, author, ruSid, ruAuthor, cloze?}. */
export function normalizeExample(e) {
  if (!e || !e.en) return null;
  const sid = e.sid ?? e.id ?? null;
  const out = {
    en: String(e.en),
    ru: e.ru ? String(e.ru) : '',
    src: e.src ?? (sid ? 'tatoeba' : null),
    sid,
    author: e.author ?? null,
    ...(Number.isInteger(e.s) ? { s: e.s } : {}),
    ruSid: e.ruSid ?? e.ruId ?? null,
    ruAuthor: e.ruAuthor ?? e.authorRu ?? null,
  };
  if (e.cloze) out.cloze = e.cloze;
  return out;
}

function normalizeSenses(senses) {
  if (!Array.isArray(senses)) return [];
  return senses
    .filter((s) => s && (s.def || s.ru))
    .map((s) => ({
      pos: s.pos ?? '',
      def: s.def ?? '',
      ru: s.ru ?? '',
      ex: (s.ex || []).filter((x) => x?.en).map((x) => ({ en: x.en, ru: x.ru ?? '' })),
      ...(s.lv ? { lv: s.lv } : {}),
      ...(s.syn?.length ? { syn: list(s.syn) } : {}),
    }));
}

/** [{ en, ru, note? }] lists of the word page. */
function noteList(v) {
  return Array.isArray(v) ? v.filter((x) => x && typeof x.en === 'string' && x.en.trim()).map((x) => ({ en: x.en, ru: x.ru ?? '', note: x.note ?? '' })) : [];
}

/** Rich word entry (§2.5) or an old lexicon entry → Details. */
export function normalizeDetails(raw, { ipa: rowIpa = '' } = {}) {
  if (!raw) return null;
  return {
    ipa: normalizeIpa(raw.ipa, rowIpa),
    senses: normalizeSenses(raw.senses),
    referenceSenses: normalizeSenses(raw.referenceSenses),
    examples: (raw.examples || []).map(normalizeExample).filter(Boolean),
    synonyms: list(raw.synonyms),
    antonyms: list(raw.antonyms),
    family: list(raw.family),
    related: list(raw.related),
    collocations: list(raw.collocations),
    // v3: [{ en, ru, id? }] (spec §1.3); the UI falls back to `collocations` while it exists
    coll: Array.isArray(raw.coll) ? raw.coll.filter((x) => x && typeof x.en === 'string' && x.en.trim()) : [],
    confusing: typeof raw.confusing === 'string' ? raw.confusing : '',
    // enrich (pipeline/src/lib/enrich.js): Russian of listed words, sound-alikes, easily confused words, usage tip
    relRu: raw.relRu && typeof raw.relRu === 'object' ? raw.relRu : {},
    soundalike: noteList(raw.soundalike),
    similar: noteList(raw.similar),
    tip: typeof raw.tip === 'string' ? raw.tip : '',
    register: list(raw.register),
    forms: normalizeForms(raw.forms),
    srcs: list(raw.srcs),
  };
}

// ---------------------------------------------------------------- words
/** Level-file row (§2.4) → StudyItem. `level` defaults to the row's level or the id prefix. */
export function adaptWord(row, { level } = {}) {
  const lvl = row.level ?? level ?? String(row.id).split(':')[0];
  const item = {
    key: keyOf('words', row.id),
    collection: 'words',
    id: row.id,
    en: row.en,
    ru: row.ru ?? '',
    pos: row.pos ?? '',
    level: /^[ABC][12]$/.test(lvl) ? lvl : null,
    lsrc: row.lsrc ?? null,
    fine: row.fine ?? null,
    band: lvl,
    ipa: row.ipa ?? '',
    audio: row.audio ?? null,
    ex: row.ex ?? '',
    exRu: row.exRu ?? '',
    variants: Array.isArray(row.variants) ? row.variants : [],
    topic: row.topic ?? null,
    cl: row.cl ?? null,
    rank: row.rank ?? null,
  };
  item.details = () =>
    Promise.resolve(row.details !== undefined ? row.details : getDetails(row.id)).then((d) => normalizeDetails(d, { ipa: item.ipa }));
  return item;
}

// ---------------------------------------------------------------- phrasal
const PHRASAL_POS = 'phrasal';

/** Phrasal entry from phrasal.json (+ the whole file for lexicon/notes/groups) → StudyItem. */
export function adaptPhrasal(entry, data = {}) {
  const lex = data.lexicon?.[entry.id] ?? {};
  const group = entry.groups?.[0] ?? null;
  const tag = group ? (data.groups?.particles?.[group]?.[0] ?? data.groups?.verbs?.[group]?.[0] ?? null) : null;
  const item = {
    key: keyOf('phrasal', entry.id),
    collection: 'phrasal',
    id: entry.id,
    en: entry.en,
    ru: entry.ru ?? '',
    pos: PHRASAL_POS,
    level: null,
    lsrc: null,
    tag,
    band: group,
    groups: entry.groups ?? [],
    ipa: normalizeIpa(lex.ipa)?.us ?? '',
    audio: null,
    ex: entry.example ?? '',
    exRu: entry.exampleRu ?? '',
    variants: Array.isArray(entry.variants) ? entry.variants : [],
    sentenceHint: entry.sentenceHint ?? null,
    sentenceAnswer: entry.sentenceAnswer ?? null,
    sentenceParts: Array.isArray(entry.sentenceParts) ? entry.sentenceParts : null,
  };
  item.details = () => Promise.resolve(phrasalDetails(entry, data));
  return item;
}

/** Details for a phrasal entry: old lexicon + phrase notes (structure, particle, usage, senses). */
export function phrasalDetails(entry, data = {}) {
  const lex = data.lexicon?.[entry.id] ?? {};
  const d = normalizeDetails(lex) ?? normalizeDetails({});
  const notes = data.notes ?? {};
  const grammar = notes.grammar?.[entry.en] ?? [];
  const verb = String(entry.en).split(' ')[0];
  d.phrasal = {
    structure: entry.structure ?? grammar[0] ?? '',
    particle: entry.particleNote ?? grammar[1] ?? '',
    usage: list(notes.usage?.[entry.en]),
    senses: Array.isArray(notes.senses?.[entry.en]) ? notes.senses[entry.en] : Array.isArray(notes.senses?.[verb]) ? notes.senses[verb] : [],
  };
  return d;
}

// ---------------------------------------------------------------- images
/** Image-material entry (+ the whole images.json for comparisons/decks) → StudyItem. */
export function adaptImage(entry, data = {}) {
  const lex = entry.lexical ?? {};
  const code = posFromRu(entry.pos);
  const item = {
    key: keyOf('images', entry.id),
    collection: 'images',
    id: entry.id,
    en: entry.en,
    ru: entry.ru ?? '',
    pos: code,
    posLabel: entry.pos && !POS[entry.pos] ? String(entry.pos) : undefined,
    level: null,
    lsrc: null,
    tag: entry.tags?.[0] ?? null,
    band: entry.groups?.[0] ?? null,
    groups: entry.groups ?? [],
    tags: entry.tags ?? [],
    ipa: normalizeIpa(lex.ipa)?.us ?? '',
    audio: null,
    ex: entry.example ?? '',
    exRu: entry.exampleRu ?? '',
    variants: Array.isArray(entry.variants) ? entry.variants : [],
    practiceForms: Array.isArray(entry.practiceForms) ? entry.practiceForms : null,
    examples: (lex.examples || []).map(normalizeExample).filter(Boolean),
    symbol: entry.symbol ?? null,
  };
  item.details = () => Promise.resolve(imageDetails(entry, data));
  return item;
}

/** Details for an image entry: inline lexical data + study note, symbol, comparisons. */
export function imageDetails(entry, data = {}) {
  const d = normalizeDetails(entry.lexical ?? {}) ?? normalizeDetails({});
  d.studyNote = entry.studyNote ?? '';
  d.symbol = entry.symbol ?? '';
  d.tags = entry.tags ?? [];
  if (entry.structure || entry.particleNote) d.phrasal = { structure: entry.structure ?? '', particle: entry.particleNote ?? '', usage: [], senses: [] };
  const byId = data.__byId ?? (data.entries ? indexEntries(data) : null);
  const decks = new Map((data.decks || []).map((dk) => [dk.id.replace(/^photo:/, ''), dk]));
  d.comparisons = (entry.comparisons || [])
    .map((ix) => data.comparisons?.[ix])
    .filter(Boolean)
    .map((cmp) => ({
      kind: cmp.kind,
      title: decks.get(String(cmp.source))?.title ?? '',
      members: (cmp.members || [])
        .filter((mid) => mid !== entry.id)
        .map((mid) => byId?.get(mid))
        .filter(Boolean)
        .map((m) => ({ key: keyOf('images', m.id), id: m.id, en: m.en, ru: m.ru })),
    }))
    .filter((cmp) => cmp.members.length);
  return d;
}

function indexEntries(data) {
  if (!data.__byId) Object.defineProperty(data, '__byId', { value: new Map(data.entries.map((e) => [e.id, e])), enumerable: false });
  return data.__byId;
}

// ---------------------------------------------------------------- custom words
/** Custom word progress item (`p:custom:<uuid>`) → StudyItem. Details are borrowed from the dictionary word with the same headword. */
export function adaptCustom(p) {
  const code = POS[p.pos] ? p.pos : posFromRu(p.pos);
  const item = {
    key: keyOf('custom', p.id),
    collection: 'custom',
    id: p.id,
    en: p.en ?? '',
    ru: p.ru ?? '',
    pos: p.kind === 'phrasal' ? PHRASAL_POS : code,
    level: /^[ABC][12]$/.test(p.level ?? '') ? p.level : null,
    lsrc: null,
    tag: 'Моё слово',
    band: p.level ?? null,
    ipa: '',
    audio: null,
    ex: p.example ?? '',
    exRu: p.exampleRu ?? '',
    variants: [],
  };
  item.details = async () => {
    const row = item.en ? await findLemma(item.en).catch(() => null) : null;
    if (!row?.id) return null;
    return normalizeDetails(await getDetails(row.id).catch(() => null));
  };
  return item;
}

// ---------------------------------------------------------------- collocations
/** Common irregular words: base → other forms («make a decision» ↔ «made a decision»). */
const IRREGULAR = {
  make: ['made'], take: ['took', 'taken'], have: ['had', 'has'], give: ['gave', 'given'], get: ['got', 'gotten'],
  do: ['did', 'done', 'does'], go: ['went', 'gone', 'goes'], come: ['came'], see: ['saw', 'seen'], say: ['said'],
  keep: ['kept'], pay: ['paid'], catch: ['caught'], break: ['broke', 'broken'], run: ['ran'], write: ['wrote', 'written'],
  tell: ['told'], meet: ['met'], hold: ['held'], leave: ['left'], lose: ['lost'], bring: ['brought'], buy: ['bought'],
  spend: ['spent'], find: ['found'], feel: ['felt'], think: ['thought'], hear: ['heard'], win: ['won'],
  speak: ['spoke', 'spoken'], sit: ['sat'], stand: ['stood'], teach: ['taught'], drive: ['drove', 'driven'],
  fall: ['fell', 'fallen'], grow: ['grew', 'grown'], draw: ['drew', 'drawn'], sell: ['sold'], send: ['sent'],
  build: ['built'], begin: ['began', 'begun'], choose: ['chose', 'chosen'], drink: ['drank', 'drunk'],
  eat: ['ate', 'eaten'], fly: ['flew', 'flown'], forget: ['forgot', 'forgotten'], know: ['knew', 'known'],
  lead: ['led'], mean: ['meant'], rise: ['rose', 'risen'], show: ['showed', 'shown'], sleep: ['slept'],
  steal: ['stole', 'stolen'], swim: ['swam', 'swum'], throw: ['threw', 'thrown'], wake: ['woke', 'woken'],
  wear: ['wore', 'worn'], be: ['is', 'are', 'was', 'were', 'been', 'being'], lay: ['laid'], ride: ['rode', 'ridden'],
  hang: ['hung'], hide: ['hid', 'hidden'], shake: ['shook', 'shaken'], sing: ['sang', 'sung'], strike: ['struck'],
  child: ['children'], man: ['men'], woman: ['women'], person: ['people'], foot: ['feet'], tooth: ['teeth'],
};
const WILDCARDS = new Set(['sb', 'sth', 'someone', 'somebody', 'something', "one's", 'oneself']);
const RE_SPECIAL = /[.*+?^${}()|[\]\\]/g;

/** Surface forms of one word of a collocation (irregular table, regular inflections, plural). */
function wordForms(tok) {
  const t = tok.toLowerCase();
  const out = new Set([t, ...(IRREGULAR[t] ?? []), ...regularForms(t)]);
  if (/^[a-z]{3,}$/.test(t)) out.add(`${t}s`);
  return [...out];
}

/**
 * Gap-fill for a collocation inside its example: every word of the phrase may be inflected
 * («make a decision» → «made a decision»); one extra word may sit between two words
 * («make a difficult decision»). Returns { parts, answer, split: false } or null.
 */
export function collocCloze(en, ex) {
  const text = String(ex ?? '');
  const toks = String(en ?? '').split(/\s+/).filter(Boolean);
  if (!text || !toks.length) return null;
  const esc = (s) => s.replace(RE_SPECIAL, '\\$&').replace(/['’]/g, "['’]");
  const word = (tok) => (WILDCARDS.has(tok.toLowerCase())
    ? "[\\p{L}'’-]+"
    : `(?:${wordForms(tok).sort((a, b) => b.length - a.length).map(esc).join('|')})`);
  const body = (sep) => toks.map(word).join(sep);
  for (const sep of ['\\s+', "(?:\\s+[\\p{L}'’-]+)?\\s+"]) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}'’-])${body(sep)}(?![\\p{L}\\p{N}'’-])`, 'iu');
    const m = re.exec(text);
    if (m) return { parts: [text.slice(0, m.index), text.slice(m.index + m[0].length)], answer: m[0], split: false };
  }
  return null;
}

/** colloc.json → { rows: [object], patterns } (rows by the file's `fields`; a missing file → empty). */
export function collocRows(data) {
  if (!data?.rows) return { rows: [], patterns: {} };
  const fields = data.fields ?? ['id', 'en', 'ru', 'head', 'level', 'fine', 'pattern', 'ex', 'exRu', 'n'];
  const rows = data.rows
    .map((r) => {
      if (!Array.isArray(r)) return r;
      const o = {};
      fields.forEach((f, i) => { o[f] = r[i]; });
      return o;
    })
    .filter((r) => r?.id && r.en);
  return { rows, patterns: data.patterns ?? {} };
}

/** Collocation row (object) → StudyItem. `patterns` is the file's pattern → Russian name map. */
export function adaptColloc(row, { patterns = {} } = {}) {
  // the gap sentence is built on first use: thousands of rows are adapted, few of them are practised
  let examples = null;
  const exampleList = () => {
    if (!examples) {
      const cloze = row.ex ? collocCloze(row.en, row.ex) : null;
      examples = row.ex ? [{ en: row.ex, ru: row.exRu ?? '', ...(cloze ? { cloze } : {}) }] : [];
    }
    return examples;
  };
  const item = {
    key: keyOf('colloc', row.id),
    collection: 'colloc',
    id: row.id,
    en: row.en,
    ru: row.ru ?? '',
    pos: 'colloc',
    posLabel: 'коллокация',
    level: /^[ABC][12]$/.test(row.level ?? '') ? row.level : null,
    fine: row.fine ?? null,
    lsrc: null,
    tag: patterns[row.pattern] ?? null,
    band: row.pattern ?? null,
    pattern: row.pattern ?? null,
    headId: row.head ?? null,
    n: row.n ?? 0,
    ipa: '',
    audio: null,
    ex: row.ex ?? '',
    exRu: row.exRu ?? '',
    variants: [],
    get examples() { return exampleList(); },
  };
  item.details = () => {
    const d = normalizeDetails({
      senses: [{ def: '', ru: row.ru ?? '', ex: row.ex ? [{ en: row.ex, ru: row.exRu ?? '' }] : [] }],
      examples: exampleList(),
    });
    d.headId = row.head ?? null;
    return Promise.resolve(d);
  };
  return item;
}

// ---------------------------------------------------------------- collections
/**
 * A study collection: { id, items, byKey, get(key) }. Sessions take their items and the
 * distractor pool from it; missing keys are resolved on demand (resolveItem).
 */
export function makeCollection(items = [], { id = 'mixed' } = {}) {
  const byKey = new Map();
  for (const it of items) if (it?.key && !byKey.has(it.key)) byKey.set(it.key, it);
  const all = [...byKey.values()];
  return { id, items: all, byKey, get: (key) => byKey.get(key) ?? null };
}

/** Joins collections (e.g. words of two levels + phrasal) into one. */
export function mergeCollections(...cols) {
  return makeCollection(cols.flatMap((c) => c?.items ?? []), { id: cols.length === 1 ? cols[0]?.id ?? 'mixed' : 'mixed' });
}

/**
 * Loads a whole collection:
 *   loadCollection('words', { levels: ['A1', 'A2'] })   (default: the learner's level)
 *   loadCollection('phrasal') · loadCollection('images') · loadCollection('custom')
 */
export async function loadCollection(c, { levels } = {}) {
  if (c === 'words') {
    const ls = levels?.length ? levels : [settings.peek().level || 'A1'];
    const files = await Promise.all(ls.map((l) => getLevel(l)));
    return makeCollection(files.flatMap((f, i) => (f.words || []).map((w) => adaptWord(w, { level: ls[i] }))), { id: 'words' });
  }
  if (c === 'phrasal') {
    const data = await getPhrasal();
    return makeCollection((data.entries || []).map((e) => adaptPhrasal(e, data)), { id: 'phrasal' });
  }
  if (c === 'images') {
    const data = await getImages();
    indexEntries(data);
    return makeCollection((data.entries || []).map((e) => adaptImage(e, data)), { id: 'images' });
  }
  if (c === 'custom') {
    return makeCollection(itemsOf('custom').filter((p) => p.en).map(adaptCustom), { id: 'custom' });
  }
  if (c === 'colloc') {
    const { rows, patterns } = collocRows(await getColloc());
    return makeCollection(rows.map((r) => adaptColloc(r, { patterns })), { id: 'colloc' });
  }
  throw new Error(`Unknown collection: ${c}`);
}

/** One StudyItem by key: from `collection` when it has it, otherwise from the data files / store. */
export async function resolveItem(key, collection = null) {
  const hit = collection?.get?.(key);
  if (hit) return hit;
  const { c, id } = parseKey(key);
  if (c === 'words') {
    const w = await resolveWord(id);
    return w ? adaptWord(w) : null;
  }
  if (c === 'phrasal') {
    const data = await getPhrasal();
    const e = (data.entries || []).find((x) => x.id === id);
    return e ? adaptPhrasal(e, data) : null;
  }
  if (c === 'images') {
    const data = await getImages();
    const e = indexEntries(data).get(id);
    return e ? adaptImage(e, data) : null;
  }
  if (c === 'custom') {
    const p = getItem('custom', id);
    return p?.en ? adaptCustom(p) : null;
  }
  if (c === 'colloc') {
    const { rows, patterns } = collocRows(await getColloc());
    const r = rows.find((x) => x.id === id);
    return r ? adaptColloc(r, { patterns }) : null;
  }
  return null;
}

/**
 * Resolves many keys. Returns Map(key → StudyItem); keys that cannot be resolved are left out.
 * A network error is rethrown only when nothing at all could be resolved.
 */
export async function resolveItems(keys, collection = null) {
  const out = new Map();
  let lastError = null;
  await Promise.all(
    [...new Set(keys)].map(async (key) => {
      try {
        const it = await resolveItem(key, collection);
        if (it) out.set(key, it);
      } catch (err) {
        lastError = err;
      }
    }),
  );
  if (!out.size && lastError) throw lastError;
  return out;
}
