// Collocations (spec/v3-plan.md §1.3). Candidates from four sources, merged and ranked:
//   (a) pattern mining over the whole Tatoeba English corpus (POS from our dictionary, lemmatised; count + logDice),
//   (b) Datamuse rel_jjb / rel_jja (cache only; the build never calls the API),
//   (c) English Wiktionary multiword entries and derived terms that have Russian translations,
//   (d) LLM generation (`colloc-gen` answers) for frequent A1–B2 heads.
// Russian comes from Wiktionary, or from `colloc` / `colloc-gen` answers; candidates without Russian are requested
// (`colloc` kind) and not shipped until answered.
import { isSensitive, mentionsTomMary, cleanMarkup } from './util.js';
import { senseOk } from './sources-load.js';
import { COLLOC_PATTERNS } from './agent.js';
import { comboD, fineOf, groupOf } from './fine.js';
import { normCand } from './russian.js';
import { readRows } from './expansion.js';
import { LEVELS } from './util.js';
import { slug } from './phrasal.js';

export const PATTERN_RU = {
  'adj+noun': 'прилагательное + существительное', 'verb+noun': 'глагол + существительное', 'noun+noun': 'существительное + существительное',
  'verb+prep': 'глагол + предлог', 'adv+adj': 'наречие + прилагательное', 'verb+adv': 'глагол + наречие', 'noun+prep': 'существительное + предлог',
  'prep+noun': 'предлог + существительное', phrase: 'устойчивое выражение', idiom: 'идиома',
};
const NOUN = 1, VERB = 2, ADJ = 3, ADV = 4, PREP = 5;
const POSN = { noun: NOUN, verb: VERB, adj: ADJ, adv: ADV, prep: PREP };
const DETS = new Map(Object.entries({ a: 'a', an: 'a', the: 'the', my: 'your', your: 'your', his: 'your', her: 'your', our: 'your', their: 'your' }));
const PREPS = new Set('to for at of about with from on in into by after over under through between without against during before'.split(' '));
const NO_PREP_AFTER_NOUN = new Set(['to', 'of']); // "reason to", "lot of": handled by the sources, too noisy here
const FUNC_START = new Set('the a an this that these those it he she they we i you there what who how my your his her its our their'.split(' '));
const FUNC_HEAD = new Set('the a an to of in on at for with by from be is are was were am do does did have has had will would can could'.split(' '));
const SENT_RE = /\b(?:is|are|was|were|am|do|does|did|will|would|can|could|has|have|had)\b/;
const STOP_ADV = new Set('not very so too just only also even still always never often already here there now then again ever much more most quite really once soon almost maybe perhaps rather far away back up down out off yet as how when where why what well enough'.split(' '));
const WEAK_VERB = new Set('be am is are was were been being have has had having do does did done doing will would can could shall should may might must'.split(' '));
// function words and pronouns never take part in collocation mining (me, one, each other, no one, is a)
const BAN = new Set(('i me my mine myself you your yours yourself he him his himself she her hers herself it its itself we us our ours ourselves they them their theirs themselves ' +
  'who whom whose what which that this these those there here each other another one ones no none some any all both either neither many much more most few less several ' +
  'such same own only even also just very so too quite rather enough ever never always often once twice again still yet already however then than as if because while until unless').split(' '));
const FUNC_POS = new Set(['pron', 'det', 'conj', 'num', 'interj', 'modal', 'particle']);
const TO_INF = new Set('go come want need try like love start begin hope plan decide forget remember expect learn seem tend ought get have be used promise refuse agree manage choose prefer hate wish'.split(' '));
const MIN_C = 3, MIN_LD = 6.5;
const MIN_LD_NN = 8; // noun + noun compounds are noisy

const posSet = (e) => {
  const s = new Set();
  const add = (p) => { if (POSN[p]) s.add(POSN[p]); };
  add(e.pos);
  for (const x of e.details?.senses || []) add(x.pos);
  return s;
};

// the example sentence must contain every content word of the collocation (loose stem match)
const SKIP_TOK = new Set(['a', 'an', 'the', 'someone', 'something', 'somebody', 'your', 'one', 'one\'s', 'sb', 'sth']);
function exHas(sentence, en) {
  const s = sentence.toLowerCase();
  return en.toLowerCase().split(/\s+/).filter((t) => !SKIP_TOK.has(t)).every((t) => { const p = t.slice(0, Math.max(3, t.length - 2)); return new RegExp('(^|[^a-z])' + p.replace(/[^a-z\x27]/g, '')).test(s); });
}
export async function buildColloc({ entries, en, corpus, lemmaForms, lemmatization, pairByText, datamuse, results, requests, lock, inDict, log = () => {}, caps = {} }) {
  const t0 = Date.now();
  // ---------- readings of corpus types ----------
  const dictE = entries.filter((e) => !/[\s-]/.test(e.en) && e.d < 10 && !FUNC_POS.has(e.pos) && !BAN.has(e.en.toLowerCase()) && !/^(форма|множественное|вспомогательный)/.test(e.ru || ''));
  const eIdx = new Map(); // lowercase lemma -> entry index
  dictE.forEach((e, i) => { if (!eIdx.has(e.en.toLowerCase())) eIdx.set(e.en.toLowerCase(), i); });
  const ePos = dictE.map(posSet);
  const formOwners = (w) => {
    const s = new Set([...(en.formOf.get(w) || []), ...(lemmatization.get(w) || [])].map((x) => x.toLowerCase()));
    s.delete(w);
    return s;
  };
  const reads = new Array(corpus.words.length); // type id -> [[entryIdx, posCode, isFormOfLemma]]
  let nRead = 0;
  corpus.words.forEach((w, id) => {
    const r = [];
    const own = eIdx.get(w);
    if (own !== undefined) for (const p of ePos[own]) r.push([own, p, 0]);
    for (const o of formOwners(w)) {
      const i = eIdx.get(o);
      if (i === undefined || i === own) continue;
      for (const p of ePos[i]) if (p === NOUN || p === VERB || p === ADJ) r.push([i, p, 1]);
    }
    if (r.length) { reads[id] = r; nRead++; }
  });
  log(`  colloc: ${dictE.length} dictionary words, readings for ${nRead} corpus types (${((Date.now() - t0) / 1000).toFixed(0)} s)`);

  // lemma frequencies for logDice (each token counts once for every entry among its readings)
  const lf = new Float64Array(dictE.length);
  for (let k = 0; k < corpus.toks.length; k++) { const r = reads[corpus.toks[k]]; if (r) { let last = -1; for (const x of r) if (x[0] !== last) { lf[x[0]]++; last = x[0]; } } }

  const { toks, starts, words } = corpus;
  const hasPos = (id, p) => reads[id]?.some((x) => x[1] === p);
  const readOf = (id, p) => reads[id]?.find((x) => x[1] === p);
  const infinitiveTo = (id) => { const r = reads[id]; return !!r && r.some((x) => x[1] === VERB) && !r.some((x) => x[1] === NOUN || x[1] === ADJ); };

  // one pass over the corpus; cb(pattern, e1, e2, mid, surf2, sentenceIndex)
  function scan(cb) {
    for (let i = 0; i < corpus.sents.length; i++) {
      const a = starts[i], b = starts[i + 1];
      for (let k = a; k < b - 1; k++) {
        const id0 = toks[k], id1 = toks[k + 1];
        const r0 = reads[id0];
        if (!r0) continue;
        const r1 = reads[id1];
        const w1 = words[id1];
        if (r1) {
          for (const x of r0) {
            for (const y of r1) {
              if (x[0] === y[0]) continue;
              if (x[1] === ADJ && y[1] === NOUN) cb('adj+noun', x[0], y[0], '', w1, i, y[2]);
              else if (x[1] === NOUN && y[1] === NOUN && !x[2] && !y[2]) cb('noun+noun', x[0], y[0], '', w1, i, y[2]);
              else if (x[1] === VERB && y[1] === NOUN && !WEAK_VERB.has(dictE[x[0]].en)) cb('verb+noun', x[0], y[0], '', w1, i, y[2]);
              else if (x[1] === ADV && y[1] === ADJ && !STOP_ADV.has(words[id0])) cb('adv+adj', x[0], y[0], '', w1, i, 0);
              else if (x[1] === VERB && y[1] === PREP && PREPS.has(w1) && !WEAK_VERB.has(dictE[x[0]].en)) {
                if (w1 === 'to' && (TO_INF.has(dictE[x[0]].en) || (k + 2 < b && infinitiveTo(toks[k + 2])))) continue;
                cb('verb+prep', x[0], y[0], '', w1, i, 0);
              } else if (x[1] === VERB && y[1] === ADV && !STOP_ADV.has(w1) && !PREPS.has(w1) && !WEAK_VERB.has(dictE[x[0]].en)) cb('verb+adv', x[0], y[0], '', w1, i, 0);
              else if (x[1] === NOUN && !x[2] && y[1] === PREP && PREPS.has(w1) && !NO_PREP_AFTER_NOUN.has(w1)) cb('noun+prep', x[0], y[0], '', w1, i, 0);
              else if (x[1] === PREP && y[1] === NOUN && !x[2] && !['to', 'of', 'with', 'from', 'about', 'for'].includes(words[id0])) cb('prep+noun', x[0], y[0], '', w1, i, y[2]);
            }
          }
        }
        // verb + determiner + noun
        const det = DETS.get(words[id1]);
        if (det && k + 2 < b) {
          const r2 = reads[toks[k + 2]];
          if (r2) for (const x of r0) if (x[1] === VERB && !WEAK_VERB.has(dictE[x[0]].en)) for (const y of r2) if (y[1] === NOUN && x[0] !== y[0]) cb('verb+noun', x[0], y[0], det, words[toks[k + 2]], i, y[2]);
        }
      }
    }
  }

  // ---------- pass 1: counts ----------
  const counts = new Map();
  scan((pat, e1, e2, mid, surf, si, plural) => {
    const key = pat + '|' + e1 + '|' + e2;
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  // a (pattern, e1, e2) key may be counted once per reading pair; logDice from lemma frequencies
  const kept = new Map();
  for (const [key, c] of counts) {
    if (c < MIN_C) continue;
    const [pat, a, b] = key.split('|');
    const e1 = dictE[+a], e2 = dictE[+b];
    const ld = 14 + Math.log2((2 * c) / (lf[+a] + lf[+b]));
    if (ld < (pat === 'noun+noun' ? MIN_LD_NN : MIN_LD)) continue;
    kept.set(key, { pat, e1, e2, c, ld, v: new Map(), ex: [] });
  }
  log(`  colloc: ${counts.size} pattern pairs, ${kept.size} kept (count ≥ ${MIN_C}, logDice ≥ ${MIN_LD}) (${((Date.now() - t0) / 1000).toFixed(0)} s)`);

  // Datamuse pairs are added to the "wanted" set so that their sentences are collected in pass 2 as well
  const dm = datamuse || { rel_jjb: new Map(), rel_jja: new Map() };
  const dmPairs = new Map(); // key -> {rank}
  const idxOf = (w) => eIdx.get(w);
  const okIdx = (i, p) => i !== undefined && ePos[i].has(p);
  const addDm = (a, b, rank, src) => { // a: adjective lemma, b: noun lemma
    const i = idxOf(a), j = idxOf(b);
    if (!okIdx(i, ADJ) || !okIdx(j, NOUN) || i === j) return;
    const key = 'adj+noun|' + i + '|' + j;
    const cur = dmPairs.get(key);
    if (!cur || rank < cur.rank) dmPairs.set(key, { rank, src });
  };
  for (const [noun, list] of dm.rel_jjb) list.slice(0, 7).forEach(([adj], r) => addDm(adj.toLowerCase(), noun.toLowerCase(), r, 'jjb'));
  for (const [adj, list] of dm.rel_jja) list.slice(0, 7).forEach(([noun], r) => addDm(adj.toLowerCase(), noun.toLowerCase(), r, 'jja'));
  for (const key of dmPairs.keys()) if (!kept.has(key)) { const [pat, a, b] = key.split('|'); kept.set(key, { pat, e1: dictE[+a], e2: dictE[+b], c: counts.get(key) || 0, ld: counts.has(key) ? 14 + Math.log2((2 * counts.get(key)) / (lf[+a] + lf[+b])) : 0, v: new Map(), ex: [] }); }
  log(`  colloc: datamuse adjective–noun pairs ${dmPairs.size}`);

  // ---------- Wiktionary multiword entries ----------
  const wikt = new Map(); // phrase -> {pat, ru, toks}
  const PHRASE_OK = /^[a-z]+( [a-z]+){1,3}$/;
  const tokPos = (t) => { const i = idxOf(t); return i === undefined ? null : ePos[i]; };
  for (const [w, recs] of en.byWord) {
    if (!PHRASE_OK.test(w) || inDict(w)) continue;
    const t = w.split(' ');
    if (t.some((x) => tokPos(x) === null && !DETS.has(x) && !PREPS.has(x) && !['it', 'one', 'some', 'no', 'not', 'in', 'on', 'up', 'out', 'off', 'over', 'back', 'all', 'as', 'so', 'than', 'and', 'or', 'your', 'to'].includes(x))) continue;
    const good = recs.filter((r) => r.P && r.s.some(senseOk));
    if (!good.length) continue;
    const trs = good.flatMap((r) => (r.tr || []).map((x) => x[0]));
    const ru = [];
    for (const x of trs) { const n = normCand(x); if (n && !ru.includes(n) && ru.length < 2) ru.push(n); }
    if (!ru.length) continue;
    const P = good[0].P;
    const idiomatic = good.some((r) => r.s.some((s) => (s.t || []).includes('idiomatic')));
    let pat = idiomatic ? 'idiom' : 'phrase';
    const k0 = tokPos(t[0]), k1 = tokPos(t[t.length - 1]);
    if (!idiomatic && t.length === 2 && k0 && k1) {
      if (P === 'noun' && k0.has(ADJ) && k1.has(NOUN)) pat = 'adj+noun';
      else if (P === 'noun' && k0.has(NOUN) && k1.has(NOUN)) pat = 'noun+noun';
      else if (P === 'verb' && k0.has(VERB) && k1.has(NOUN)) pat = 'verb+noun';
      else if (P === 'verb' && k0.has(VERB) && k1.has(PREP)) pat = 'verb+prep';
    } else if (!idiomatic && t.length === 3 && P === 'verb' && DETS.has(t[1]) && tokPos(t[0])?.has(VERB) && tokPos(t[2])?.has(NOUN)) pat = 'verb+noun';
    if (isSensitive(w, '')) continue;
    const g0 = cleanMarkup(good[0].s.find(senseOk)?.g || '').replace(/\s+/g, ' ');
    wikt.set(w, { pat, ru: ru.join('; '), toks: t, P, def: g0 && g0.length <= 90 ? g0 : '' });
  }
  // phrases: count + sentences over the corpus (first token inflected)
  const wsurf = new Map();
  const wv = (w) => { const t = w.split(' '); const f = new Set([t[0], ...(lemmaForms.get(t[0]) || [])]); return [...f].map((x) => [x, ...t.slice(1)].join(' ')); };
  for (const w of wikt.keys()) for (const s of wv(w)) if (!wsurf.has(s)) wsurf.set(s, w);
  const wcount = new Map(), wex = new Map();
  for (let i = 0; i < corpus.sents.length; i++) {
    const a = starts[i], b = starts[i + 1];
    for (let k = a; k < b - 1; k++) {
      let s = words[toks[k]];
      for (let n = 2; n <= 4 && k + n <= b; n++) {
        s += ' ' + words[toks[k + n - 1]];
        const w = wsurf.get(s);
        if (w) { wcount.set(w, (wcount.get(w) || 0) + 1); const l = wex.get(w) || []; if (l.length < 6 && corpus.sents[i].length <= 90) { l.push(i); wex.set(w, l); } }
      }
    }
  }
  for (const w of [...wikt.keys()]) if ((wcount.get(w) || 0) < 2 && !(wikt.get(w).toks.every((x) => (idxOf(x) !== undefined ? dictE[idxOf(x)].d < 7 : true)) && wikt.get(w).pat !== 'idiom')) wikt.delete(w);
  log(`  colloc: wiktionary multiword entries with Russian: ${wikt.size} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);

  // ---------- pass 2: citation forms and example sentences for the kept pairs ----------
  scan((pat, e1, e2, mid, surf, si, plural) => {
    const key = pat + '|' + e1 + '|' + e2;
    const o = kept.get(key);
    if (!o) return;
    const v = mid + '|' + surf;
    o.v.set(v, (o.v.get(v) || 0) + 1);
    if (o.ex.length < 6 && corpus.sents[si].length <= 90) o.ex.push(si);
  });

  // ---------- candidates ----------
  const cite = (o) => {
    let best = null, bc = -1;
    for (const [v, c] of o.v) if (c > bc) { bc = c; best = v; }
    const [mid, surf] = best ? best.split('|') : ['', null];
    const a = o.e1.en.toLowerCase(), b = o.e2.en.toLowerCase();
    const article = (w) => (/^[aeiou]/.test(w) ? 'an' : 'a');
    switch (o.pat) {
      case 'adj+noun': case 'noun+noun': return `${a} ${surf || b}`;
      case 'verb+noun': { const m = mid === 'a' ? article(surf || b) : mid; return `${a}${m ? ' ' + m : ''} ${surf || b}`; }
      default: return `${a} ${surf || b}`;
    }
  };
  const headOf = (pat, e1, e2) => (pat === 'verb+prep' || pat === 'verb+adv' ? e1 : pat === 'adv+adj' ? e2 : pat === 'noun+prep' ? e1 : e2);
  const cands = new Map(); // en -> candidate
  // Prefer a complete citation over a lemmatised hit (e.g. noun "lives" vs "live").
  const contains = (text, phrase) => (' ' + text.toLowerCase().replace(/[^a-z'-]+/g, ' ') + ' ').includes(' ' + phrase.toLowerCase() + ' ');
  const pairOf = (idxs, phrase) => {
    let fallback = null;
    for (const i of idxs) {
      const p = pairByText.get(corpus.sents[i]);
      if (!p?.ru || isSensitive(p.en, '') || p.en.length > 100) continue;
      if (contains(p.en, phrase)) return p;
      fallback ??= p;
    }
    return fallback;
  };
  const upsert = (c) => {
    const k = c.en.toLowerCase();
    const cur = cands.get(k);
    if (!cur) { cands.set(k, c); return; }
    cur.n = Math.max(cur.n, c.n);
    cur.ld = Math.max(cur.ld, c.ld);
    cur.ru = cur.ru || c.ru;
    cur.def = cur.def || c.def;
    if (!cur.pair || (c.pair && contains(c.pair.en, k) && !contains(cur.pair.en, k))) cur.pair = c.pair;
    if (c.ex && c.exRu && (!cur.ex || contains(c.ex, k))) {
      cur.ex = c.ex;
      cur.exRu = c.exRu;
    }
    cur.src = [...new Set([...cur.src, ...c.src])];
    cur.rank = Math.min(cur.rank, c.rank);
  };
  for (const [key, o] of kept) {
    const dmr = dmPairs.get(key);
    if (!o.v.size && !dmr) continue;
    const e1 = o.e1, e2 = o.e2;
    if (e1.d >= 10 || e2.d >= 10) continue;
    const text = o.v.size ? cite(o) : `${e1.en.toLowerCase()} ${e2.en.toLowerCase()}`;
    if (isSensitive(text, '')) continue;
    const head = headOf(o.pat, e1, e2);
    upsert({ en: text, pat: o.pat, head, parts: [e1, e2], n: o.c, ld: o.ld, pair: pairOf(o.ex, text), src: [o.c >= MIN_C && o.ld >= MIN_LD ? 'tatoeba' : null, dmr ? 'datamuse' : null].filter(Boolean), rank: dmr ? dmr.rank : 20 });
  }
  for (const [w, o] of wikt) {
    const parts = o.toks.map((x) => idxOf(x)).filter((i) => i !== undefined).map((i) => dictE[i]);
    if (!parts.length) continue;
    const pick = o.pat === 'verb+noun' || o.pat === 'adj+noun' || o.pat === 'noun+noun' ? parts.find((p) => p.pos === 'noun') : null;
    const head = pick || parts.slice().sort((x, y) => x.d - y.d)[0];
    upsert({ en: w, pat: o.pat, head, parts, n: wcount.get(w) || 0, ld: 0, pair: pairOf(wex.get(w) || [], w), ru: o.ru, def: o.def, src: ['wiktionary'], rank: 10 });
  }
  // LLM generation answers (colloc-gen) for heads
  let nGen = 0;
  for (const e of entries) {
    const g = results.get('colloc-gen', e.id);
    if (!g?.items) continue;
    for (const c of g.items) {
      if (!c?.en || !c.ru) continue;
      const toksEn = c.en.toLowerCase().split(/\s+/);
      const parts = toksEn.map((x) => idxOf(x)).filter((i) => i !== undefined).map((i) => dictE[i]);
      if (!parts.some((p) => p === e) && !toksEn.includes(e.en.toLowerCase())) parts.unshift(e);
      upsert({ en: c.en.trim(), pat: COLLOC_PATTERNS.includes(c.pattern) ? c.pattern : 'phrase', head: e, parts: parts.length ? parts : [e], n: 0, ld: 0, pair: null, ru: c.ru, ex: c.ex, exRu: c.exRu, src: ['llm'], rank: 5 });
      nGen++;
    }
  }
  // answers to `colloc` requests
  for (const c of cands.values()) {
    if (!c.ru) { const r = results.get('colloc', c.en); if (r?.ru) { c.ru = r.ru; if (r.ex && r.exRu) { c.ex = r.ex; c.exRu = r.exRu; } } else if (results.has('colloc', c.en)) c.rejected = true; }
  }
  log(`  colloc: ${cands.size} merged candidates (${nGen} from colloc-gen answers) (${((Date.now() - t0) / 1000).toFixed(0)} s)`);

  // ---------- rank, limit per head, level, ids ----------
  const score = (c) => c.ld + 0.6 * Math.log2(c.n + 1) + (c.src.includes('wiktionary') ? 2 : 0) + (c.src.includes('datamuse') ? 1.5 - c.rank * 0.1 : 0) + (c.src.includes('llm') ? 4 : 0);
  const byHead = new Map();
  for (const c of cands.values()) { if (c.rejected) continue; let a = byHead.get(c.head.id); if (!a) byHead.set(c.head.id, (a = [])); a.push(c); }
  const picked = [];
  for (const [, list] of byHead) {
    list.sort((x, y) => score(y) - score(x) || (x.en < y.en ? -1 : 1));
    list.slice(0, caps.collocPerHead ?? 7).forEach((c, i) => { c.hr = i; picked.push(c); });
  }
  const lockSec = lock['@colloc'] || (lock['@colloc'] = {});
  const usedIds = new Set(Object.values(lockSec));
  const rows = [];
  const noRu = [];
  for (const c of picked) {
    if (!c.ru) { noRu.push(c); continue; }
    let id = lockSec[c.en.toLowerCase()];
    if (!id) { id = 'c:' + slug(c.en); let n = 2; while (usedIds.has(id)) id = `c:${slug(c.en)}-${n++}`; lockSec[c.en.toLowerCase()] = id; usedIds.add(id); }
    const extra = c.n >= 50 ? 0 : c.n >= 10 ? 0.4 : c.n >= 3 ? 0.8 : 1.2;
    const d = comboD(c.parts.map((p) => p.d), extra);
    // Keep existing progress IDs when correcting the citation form.
    if (c.en === 'lot of') {
      c.en = 'a lot of';
      c.pat = 'phrase';
      c.pair = { en: 'We have a lot of time.', ru: 'У нас много времени.' };
    }
    if (c.en === 'live in') c.pair = { en: 'I live in a small town.', ru: 'Я живу в небольшом городе.' };
    const usePair = c.pair && (contains(c.pair.en, c.en) || !c.ex || !c.exRu);
    const ex = usePair ? c.pair.en : c.ex || '';
    const exRu = usePair ? c.pair.ru : c.exRu || '';
    c.id = id; c.d = d;
    rows.push({ id, en: c.en, ru: c.ru, head: c.head.id, level: groupOf(d), fine: fineOf(d), pattern: c.pat, ex, exRu, n: c.n, parts: c.parts.map((p) => p.id), d, src: c.src, def: c.def || '' });
  }
  // size cap: keep the best-ranked rows per head, then the lowest-d ones, so colloc.json stays within budget
  const maxRows = caps.collocRows ?? 8000;
  if (rows.length > maxRows) {
    const hrOf = new Map(picked.map((c) => [c.id, c.hr]));
    const rankedRows = rows.slice().sort((x, y) => (hrOf.get(x.id) + 0.6 * x.d) - (hrOf.get(y.id) + 0.6 * y.d) || (x.id < y.id ? -1 : 1));
    // Reserve room for advanced phrases before filling by overall rank.
    const keep = new Set(rankedRows.filter(r => r.level === 'C2' && r.ex).slice(0, Math.floor(maxRows / 50)).map(r => r.id));
    for (const row of rankedRows) {
      if (keep.size >= maxRows) break;
      keep.add(row.id);
    }
    for (let i = rows.length - 1; i >= 0; i--) if (!keep.has(rows[i].id)) rows.splice(i, 1);
  }
  // Append editorial phrases after the corpus cap to preserve previously learned ids.
  const lemmas = new Map(entries.map(e => [e.en.toLowerCase(), e]));
  const included = new Set(rows.map(r => r.en.toLowerCase()));
  const unknown = [];
  for (const [level, en, ru, ex, exRu, pattern, head] of [...readRows('pairs', 7), ...readRows('idioms', 7)]) {
    const k = en.toLowerCase();
    if (included.has(k)) continue;
    const word = lemmas.get(head.toLowerCase());
    if (!word) { unknown.push(`${head} (${en})`); continue; }
    let id = lockSec[k];
    if (!id) {
      id = 'c:' + slug(k);
      let i = 2;
      while (usedIds.has(id)) id = 'c:' + slug(k) + '-' + i++;
      lockSec[k] = id;
      usedIds.add(id);
    }
    const parts = k.split(/\s+/).map(w => lemmas.get(w)).filter(w => w && POSN[w.pos]).map(w => w.id);
    const d = 2 * LEVELS.indexOf(level) + (pattern === 'idiom' ? 1.2 : 0.6);
    rows.push({ id, en, ru, head: word.id, level, fine: fineOf(d), pattern, ex, exRu, n: 0,
      parts: [...new Set([word.id, ...parts])], d, src: ['wordroom'], def: '' });
    included.add(k);
  }
  if (unknown.length) throw new Error('Unknown phrase heads: ' + unknown.join(', '));
  rows.sort((x, y) => x.d - y.d || y.n - x.n || (x.en < y.en ? -1 : 1));
  // ---------- requests ----------
  const ranked = noRu.map((c) => ({ c, pr: c.head.d + (c.src.includes('tatoeba') ? 0 : 2) - score(c) * 0.05 })).sort((x, y) => x.pr - y.pr);
  let nReq = 0;
  for (const { c, pr } of ranked) {
    if (nReq >= (caps.colloc ?? 6500)) break;
    if (c.head.d >= 9) continue;
    const item = { key: c.en, en: c.en, head: c.head.en, pattern: c.pat, ...(c.pair ? { ex: c.pair.en } : {}) };
    requests.add('colloc', item, pr);
    nReq++;
  }
  log(`  colloc: ${rows.length} with Russian, ${noRu.length} without (${nReq} requested) (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  return { rows, byEn: new Map(rows.map((r) => [r.en.toLowerCase(), r])), stats: { rows: rows.length, noRu: noRu.length, requested: nReq } };
}

// colloc.json from the internal rows
export function collocJson(rows) {
  return {
    fields: ['id', 'en', 'ru', 'head', 'level', 'fine', 'pattern', 'ex', 'exRu', 'n'],
    rows: rows.map((r) => [r.id, r.en, r.ru, r.head, r.level, r.fine, r.pattern, r.ex || '', r.exRu || '', r.n]),
    patterns: PATTERN_RU,
  };
}
export { mentionsTomMary };
