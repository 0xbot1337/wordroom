// Semantic relations for the map (spec/v3-plan.md §1.4): rel.json.
// { types: [...], adj: { <wordId>: [[typeIndex, <wordId>, weight0to1], …] } } — targets are headwords only.
// Sources: Open English WordNet (hypernyms, hyponyms, meronyms, holonyms), Datamuse rel_trg associations,
// collocations, and the synonyms / antonyms / word family we already have. At most CAP edges per word, strongest first.
import { LEXFILE_RU } from './oewn.js';

export const REL_TYPES = ['hyper', 'hypo', 'part', 'whole', 'assoc', 'syn', 'ant', 'colloc', 'family'];
const T = Object.fromEntries(REL_TYPES.map((t, i) => [t, i]));
const POS_OEWN = { noun: 'noun', verb: 'verb', adj: 'adj', adv: 'adv', phrasal: 'verb', modal: 'verb' };

// function words and ordinals are never useful as related words
const FUNC = new Set(`a an the and or but nor so yet of in on at by for with about against between into through during before after above below to from up down out off over under again further then once here there when where why how all any both each few more most other some such no not only own same than too very can will just don should now as if is am are was were be been being have has had do does did i me my we our you your he him his she her it its they them their this that these those what which who whom whose first second third fourth fifth sixth seventh eighth ninth tenth next last high low together away back around along across behind beyond within without upon onto toward towards via per among whether either neither one two three`.split(/\s+/));
export function buildRelations({ entries, oewn, datamuse, collocRows, inDict, log = () => {}, cap = 24, maxBytes = 3_000_000 }) {
  const t0 = Date.now();
  const edges = new Map(); // "a|b|type" -> weight
  const add = (a, b, type, w) => {
    if (!a || !b || a === b) return;
    if (FUNC.has(String(b).split(':').slice(1).join(':').toLowerCase()) && (type === 'colloc' || type === 'part' || type === 'whole' || type === 'hyper' || type === 'hypo' || type === 'assoc')) return;
    const k = a + '|' + b + '|' + type;
    if (!(edges.get(k) >= w)) edges.set(k, w);
  };
  const byId = new Map(entries.map((e) => [e.id, e]));
  const synWords = (synId, limit = 6) => {
    const s = oewn.synsets.get(synId);
    if (!s) return [];
    const out = [];
    for (const m of s.members) { const e = inDict(m); if (e && !out.includes(e)) out.push(e); if (out.length >= limit) break; }
    return out;
  };
  for (const e of entries) {
    if (e.multi && e.d >= 10) continue;
    if (e.en.length < 2) continue;
    const ow = oewn.lemmas.get(e.en) || oewn.lemmas.get(e.en.toLowerCase());
    if (ow) {
      const poses = [POS_OEWN[e.pos] || e.pos, ...Object.keys(ow)].filter((p, i, a) => ow[p] && a.indexOf(p) === i).slice(0, 2);
      for (const p of poses) {
        ow[p].senses.slice(0, 3).forEach((s, si) => {
          const syn = oewn.synsets.get(s.synset);
          if (!syn) return;
          const sw = si === 0 ? 1 : si === 1 ? 0.7 : 0.5;
          for (const h of syn.hyper) synWords(h, 3).filter((t) => t.pos === e.pos).forEach((t, k) => add(e.id, t.id, 'hyper', sw * (k === 0 ? 0.9 : 0.6)));
          const hypos = (syn.hypo || []).flatMap((h) => synWords(h, 2)).filter((x, i, a) => a.indexOf(x) === i).sort((a, b) => (b.zipf || 0) - (a.zipf || 0)).slice(0, 10);
          hypos.forEach((t, k) => add(e.id, t.id, 'hypo', sw * (0.8 - k * 0.04)));
          for (const m of syn.mero || []) synWords(m, 2).filter((t) => t.pos === e.pos).forEach((t, k) => add(e.id, t.id, 'part', sw * (k === 0 ? 0.85 : 0.55)));
          for (const m of syn.holo || []) synWords(m, 2).filter((t) => t.pos === e.pos).forEach((t, k) => add(e.id, t.id, 'whole', sw * (k === 0 ? 0.85 : 0.55)));
          if (p === 'adj') for (const m of syn.sim || []) synWords(m, 3).forEach((t, k) => add(e.id, t.id, 'syn', sw * 0.5));
        });
      }
    }
    const d = e.details || {};
    for (const [field, type, w] of [['synonyms', 'syn', 0.8], ['antonyms', 'ant', 0.85], ['family', 'family', 0.6]]) {
      (d[field] || []).forEach((x, k) => { const t = inDict(x); if (t) add(e.id, t.id, type, Math.max(0.3, w - k * 0.04)); });
    }
  }
  // associations (Datamuse rel_trg, both directions)
  let nAssoc = 0;
  const maxScore = (list) => Math.max(1, ...list.map((x) => x[1] || 0));
  for (const [w, list] of datamuse?.rel_trg || []) {
    const a = inDict(w);
    if (!a || a.d >= 10) continue;
    const top = maxScore(list);
    let k = 0;
    for (const [t, sc] of list) {
      const b = inDict(t);
      if (!b || b === a || /\s/.test(t) && !b) continue;
      const wt = Math.min(0.95, 0.35 + 0.55 * (sc / top)) * (1 - k * 0.012);
      add(a.id, b.id, 'assoc', wt);
      add(b.id, a.id, 'assoc', wt * 0.8);
      nAssoc++; k++;
      if (k >= 20) break;
    }
  }
  // collocations: the head and each other word of the collocation
  for (const r of collocRows || []) {
    const parts = (r.parts || []).filter((id) => byId.has(id));
    const w = Math.min(0.9, 0.45 + Math.log10((r.n || 0) + 1) * 0.2);
    for (const a of parts) for (const b of parts) if (a !== b) add(a, b, 'colloc', w);
  }
  // cap per word, strongest first (stable order for equal weights)
  const adj = new Map();
  for (const [k, w] of edges) {
    const [a, b, type] = k.split('|');
    let l = adj.get(a);
    if (!l) adj.set(a, (l = []));
    l.push([T[type], b, w]);
  }
  const out = {};
  let total = 0;
  const ids = [...adj.keys()].sort();
  for (const a of ids) {
    const l = adj.get(a);
    // keep every type represented before the strongest fill up the cap
    l.sort((x, y) => y[2] - x[2] || x[0] - y[0] || (x[1] < y[1] ? -1 : 1));
    const seen = new Set();
    const picked = [];
    for (const x of l) { const k = x[0] + '|' + x[1]; if (!seen.has(k) && picked.length < cap) { seen.add(k); picked.push([x[0], x[1], Math.round(x[2] * 100) / 100]); } }
    out[a] = picked;
    total += picked.length;
  }
  // size guard: drop the weakest edges globally until the file fits
  let json = JSON.stringify({ types: REL_TYPES, adj: out });
  if (json.length > maxBytes) {
    const all = [];
    for (const a of ids) out[a].forEach((x, i) => all.push([x[2], a, i]));
    all.sort((p, q) => p[0] - q[0]);
    let drop = Math.ceil((json.length - maxBytes) / 20);
    const kill = new Map();
    for (const [, a, i] of all.slice(0, drop)) { let s = kill.get(a); if (!s) kill.set(a, (s = new Set())); s.add(i); }
    for (const [a, s] of kill) out[a] = out[a].filter((_, i) => !s.has(i));
    for (const a of ids) if (!out[a].length) delete out[a];
    json = JSON.stringify({ types: REL_TYPES, adj: out });
    total -= drop;
  }
  log(`  relations: ${Object.keys(out).length} words, ${total} edges (assoc pairs ${nAssoc}), ${(json.length / 1048576).toFixed(2)} MB (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  return { types: REL_TYPES, adj: out };
}
export { LEXFILE_RU };
