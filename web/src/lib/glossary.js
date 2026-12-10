// Hover glossary data layer (spec/v3-plan.md F2): form → headword, short definition, popover entry.
// Lookup order for a token: exact headword (search index) → forms.json (went → go) → a simple
// English lemmatiser (used when forms.json is not built yet). Everything is lazy and cached.
import { getForms, getGloss, getSearch, getDetails, resolveWord, rowObject } from './data.js';

/** Irregular forms (top ≈150) → lemma. Used only when forms.json does not know the word. */
export const IRREGULAR = {
  was: 'be', were: 'be', been: 'be', being: 'be', am: 'be', is: 'be', are: 'be',
  had: 'have', has: 'have', did: 'do', does: 'do', done: 'do', doing: 'do',
  went: 'go', gone: 'go', goes: 'go', going: 'go',
  said: 'say', says: 'say', made: 'make', makes: 'make', making: 'make',
  took: 'take', taken: 'take', takes: 'take', taking: 'take',
  came: 'come', comes: 'come', coming: 'come',
  saw: 'see', seen: 'see', sees: 'see', seeing: 'see',
  knew: 'know', known: 'know', knows: 'know', got: 'get', gotten: 'get', gets: 'get', getting: 'get',
  gave: 'give', given: 'give', gives: 'give', giving: 'give',
  found: 'find', finds: 'find', thought: 'think', thinks: 'think',
  told: 'tell', tells: 'tell', became: 'become', becomes: 'become',
  left: 'leave', leaves: 'leave', leaving: 'leave', felt: 'feel', feels: 'feel',
  brought: 'bring', brings: 'bring', began: 'begin', begun: 'begin', begins: 'begin', beginning: 'begin',
  kept: 'keep', keeps: 'keep', held: 'hold', holds: 'hold', wrote: 'write', written: 'write', writes: 'write', writing: 'write',
  stood: 'stand', stands: 'stand', heard: 'hear', hears: 'hear', let: 'let', meant: 'mean', means: 'mean',
  set: 'set', met: 'meet', meets: 'meet', ran: 'run', runs: 'run', running: 'run',
  paid: 'pay', pays: 'pay', sat: 'sit', sits: 'sit', sitting: 'sit', spoke: 'speak', spoken: 'speak', speaks: 'speak',
  lay: 'lie', lain: 'lie', led: 'lead', leads: 'lead', read: 'read', grew: 'grow', grown: 'grow', grows: 'grow',
  lost: 'lose', loses: 'lose', losing: 'lose', fell: 'fall', fallen: 'fall', falls: 'fall',
  sent: 'send', sends: 'send', built: 'build', builds: 'build', understood: 'understand', understands: 'understand',
  drew: 'draw', drawn: 'draw', draws: 'draw', broke: 'break', broken: 'break', breaks: 'break',
  spent: 'spend', spends: 'spend', cut: 'cut', cuts: 'cut', cutting: 'cut',
  rose: 'rise', risen: 'rise', rises: 'rise', drove: 'drive', driven: 'drive', drives: 'drive',
  bought: 'buy', buys: 'buy', wore: 'wear', worn: 'wear', wears: 'wear', chose: 'choose', chosen: 'choose', chooses: 'choose',
  sought: 'seek', threw: 'throw', thrown: 'throw', throws: 'throw', caught: 'catch', catches: 'catch',
  dealt: 'deal', won: 'win', wins: 'win', winning: 'win', forgot: 'forget', forgotten: 'forget', forgets: 'forget',
  ate: 'eat', eaten: 'eat', eats: 'eat', drank: 'drink', drunk: 'drink', drinks: 'drink',
  slept: 'sleep', sleeps: 'sleep', taught: 'teach', teaches: 'teach', sold: 'sell', sells: 'sell',
  flew: 'fly', flown: 'fly', flies: 'fly', swam: 'swim', swum: 'swim', sang: 'sing', sung: 'sing',
  hid: 'hide', hidden: 'hide', shook: 'shake', shaken: 'shake', woke: 'wake', woken: 'wake',
  fought: 'fight', hung: 'hang', hit: 'hit', hurt: 'hurt', lent: 'lend', lit: 'light',
  shot: 'shoot', shut: 'shut', stole: 'steal', stolen: 'steal', swore: 'swear', tore: 'tear', torn: 'tear',
  bit: 'bite', bitten: 'bite', blew: 'blow', blown: 'blow', dug: 'dig', fed: 'feed', forgave: 'forgive',
  froze: 'freeze', frozen: 'freeze', rang: 'ring', rung: 'ring', rode: 'ride', ridden: 'ride', sank: 'sink',
  spoiled: 'spoil', stuck: 'stick', swept: 'sweep', wept: 'weep', bent: 'bend', bled: 'bleed', bound: 'bind',
  men: 'man', women: 'woman', children: 'child', people: 'person', feet: 'foot', teeth: 'tooth', mice: 'mouse',
  geese: 'goose', lives: 'life', wives: 'wife', knives: 'knife', leaves_: 'leaf', halves: 'half', wolves: 'wolf',
  better: 'good', best: 'good', worse: 'bad', worst: 'bad', more: 'much', most: 'much', less: 'little', least: 'little',
  further: 'far', farther: 'far', elder: 'old', eldest: 'old', me: 'I', my: 'I', mine: 'I', myself: 'I', us: 'we', our: 'we',
  him: 'he', his: 'he', her: 'she', them: 'they', their: 'they', its: 'it',
};
delete IRREGULAR.leaves_;

const VOWELS = /[aeiou]/;

/** Lowercase, straight apostrophes, possessive/clitic stripped: «Children's» → «children». */
export function cleanToken(raw) {
  let w = String(raw ?? '').trim().toLowerCase().replace(/[’‘ʼ`´]/g, "'").replace(/^['-]+|['-]+$/g, '');
  w = w.replace(/'(s|d|ll|re|ve|m)$/, '');
  if (w === "can't") return 'can';
  if (w === "won't") return 'will';
  if (w === "ain't") return 'be';
  w = w.replace(/n't$/, '');
  return w;
}

/**
 * Possible headwords for an inflected form, most likely first (the word itself is not included).
 * Pure; the caller keeps the first candidate that exists in the dictionary.
 */
export function lemmaCandidates(word) {
  const w = cleanToken(word);
  const out = [];
  const add = (x) => { if (x && x !== w && x.length > 1 && !out.includes(x)) out.push(x); };
  if (IRREGULAR[w]) add(IRREGULAR[w]);
  if (w.length < 3) return out;
  // noun plural / verb 3rd person
  if (w.endsWith('ies') && w.length > 4) add(`${w.slice(0, -3)}y`);
  if (/(ches|shes|sses|xes|zes|oes)$/.test(w)) add(w.slice(0, -2));
  if (w.endsWith('ves')) { add(`${w.slice(0, -3)}f`); add(`${w.slice(0, -3)}fe`); }
  if (w.endsWith('s') && !w.endsWith('ss')) add(w.slice(0, -1));
  // past tense / participle
  if (w.endsWith('ied') && w.length > 4) add(`${w.slice(0, -3)}y`);
  if (w.endsWith('ed') && w.length > 3) {
    const stem = w.slice(0, -2);
    if (/([^aeiou])\1$/.test(stem)) add(stem.slice(0, -1)); // stopped → stop
    add(stem);
    add(`${stem}e`); // liked → like
  }
  // -ing
  if (w.endsWith('ing') && w.length > 4) {
    const stem = w.slice(0, -3);
    if (/([^aeiou])\1$/.test(stem)) add(stem.slice(0, -1)); // running → run
    add(stem);
    add(`${stem}e`); // making → make
    if (stem.endsWith('y') === false && w.endsWith('ying')) add(`${w.slice(0, -4)}ie`); // lying → lie
  }
  // comparatives
  if (w.endsWith('ier') || w.endsWith('iest')) add(`${w.slice(0, w.endsWith('ier') ? -3 : -4)}y`);
  if (w.endsWith('er') && w.length > 4) {
    const stem = w.slice(0, -2);
    if (/([^aeiou])\1$/.test(stem)) add(stem.slice(0, -1));
    add(stem); add(`${stem}e`);
  }
  if (w.endsWith('est') && w.length > 5) {
    const stem = w.slice(0, -3);
    if (/([^aeiou])\1$/.test(stem)) add(stem.slice(0, -1));
    add(stem); add(`${stem}e`);
  }
  if (w.endsWith('ly') && w.length > 4) { add(w.slice(0, -2)); if (w.endsWith('ily')) add(`${w.slice(0, -3)}y`); }
  return out.filter((x) => VOWELS.test(x) || x.length > 2);
}

/** Collection of an item id: «pv-…» phrasal, «c:…» collocation, otherwise a dictionary word. */
export function collectionOfId(id) {
  const s = String(id ?? '');
  if (s.startsWith('pv-')) return 'phrasal';
  if (s.startsWith('c:')) return 'colloc';
  return 'words';
}

/**
 * Pure resolver used by lookup(): { search, forms } → { id, row, via } or null.
 * `search` is the object from getSearch(); `forms` is the form → id map or null.
 */
export function resolveToken(token, { search, forms = null }) {
  const w = cleanToken(token);
  if (!w || !search) return null;
  const hit = search.byLemma.get(w);
  if (hit) return { id: hit[search.col.id], row: rowObject(hit, search.fields), via: 'exact', lemma: hit[search.col.en] };
  const viaForm = (key) => {
    const id = forms?.[key];
    const row = id ? search.byId.get(id) : null;
    return row ? { id, row: rowObject(row, search.fields), via: 'forms', lemma: row[search.col.en] } : null;
  };
  const f = viaForm(w);
  if (f) return f;
  for (const cand of lemmaCandidates(w)) {
    const h = search.byLemma.get(cand);
    if (h) return { id: h[search.col.id], row: rowObject(h, search.fields), via: 'lemmatiser', lemma: h[search.col.en] };
    const g = viaForm(cand);
    if (g) return g;
  }
  return null;
}

/** Note shown under the lemma when the tapped word is an inflected form: «went → go». */
export function formNote(token, lemma) {
  const w = cleanToken(token);
  return w && lemma && w !== String(lemma).toLowerCase() ? `${w} → ${lemma}` : '';
}

/** First usable definition of details: senses[0].def. */
export function firstDefinition(details) {
  const s = details?.senses?.find((x) => x?.def) ?? null;
  return s ? String(s.def) : '';
}

const optional = (loader) => loader().catch(() => null);
const cache = new Map();

/**
 * Popover entry for a token (cached per token):
 * { token, known, id, collection, lemma, note, ipa, pos, level, fine, lsrc, def, ru, audio } — `known` false for
 * words the dictionary does not have. Never throws: a missing data file only makes the entry poorer.
 */
export function lookup(token) {
  const key = cleanToken(token);
  if (cache.has(key)) return cache.get(key);
  const p = (async () => {
    let search = null;
    try { search = await getSearch(); } catch { search = null; }
    const forms = await optional(getForms);
    const hit = resolveToken(key, { search, forms });
    if (!hit) return { token: key, known: false };
    const { id, row } = hit;
    const entry = {
      token: key, known: true, id, collection: collectionOfId(id), lemma: hit.lemma, note: formNote(key, hit.lemma),
      ipa: '', pos: row.pos ?? '', level: row.level ?? null, fine: row.fine ?? null, lsrc: row.lsrc ?? null,
      def: '', ru: row.ru ?? '', audio: null,
    };
    const gloss = await optional(getGloss);
    if (gloss?.[id]) entry.def = String(gloss[id]);
    if (entry.collection === 'words') {
      try {
        const word = await resolveWord(id);
        if (word) { entry.ipa = word.ipa ?? ''; entry.audio = word.audio ?? null; if (!entry.fine) entry.fine = word.fine ?? null; }
      } catch { /* the popover works without IPA */ }
      if (!entry.def) {
        try { entry.def = firstDefinition(await getDetails(id)); } catch { /* no definition */ }
      }
    }
    return entry;
  })();
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  return p;
}

/** Test helper. */
export const __clearGlossary = () => cache.clear();
