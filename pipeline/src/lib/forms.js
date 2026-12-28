// forms.json (inflections and spelling variants → headword id) and gloss.json (short English definitions), spec §1.5.
import { senseOk } from './sources-load.js';

const LOWER = /^[a-z][a-z'-]*$/;

function regularForms(e) {
  const w = e.en.toLowerCase();
  if (!/^[a-z]+$/.test(w)) return [];
  const out = [];
  if (e.pos === 'noun') out.push(/(s|sh|ch|x|z)$/.test(w) ? w + 'es' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : w + 's');
  else if (e.pos === 'verb') {
    const dbl = /^[^aeiou]*[aeiou][bdgmnprt]$/.test(w) && w.length <= 4;
    out.push(/(s|sh|ch|x|z|o)$/.test(w) ? w + 'es' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : w + 's');
    out.push(/e$/.test(w) ? w + 'd' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ied' : dbl ? w + w.slice(-1) + 'ed' : w + 'ed');
    out.push(/ie$/.test(w) ? w.slice(0, -2) + 'ying' : /[^e]e$/.test(w) ? w.slice(0, -1) + 'ing' : dbl ? w + w.slice(-1) + 'ing' : w + 'ing');
  } else if (e.pos === 'adj' && w.length <= 7) {
    out.push(/e$/.test(w) ? w + 'r' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ier' : w + 'er');
    out.push(/e$/.test(w) ? w + 'st' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'iest' : w + 'est');
  }
  return out;
}

export function buildForms({ entries, en, lemmaForms, freq, inDict, corpus, log = () => {} }) {
  const head = new Set(entries.map((e) => e.en.toLowerCase()));
  const best = new Map(); // form -> entry
  const better = (a, b) => (a.zipf || 0) > (b.zipf || 0) || ((a.zipf || 0) === (b.zipf || 0) && a.d < b.d);
  const put = (form, e) => {
    const f = form.toLowerCase().replace(/’/g, "'");
    if (!LOWER.test(f) || head.has(f) || f === e.en.toLowerCase()) return;
    const cur = best.get(f);
    if (!cur || better(e, cur)) best.set(f, e);
  };
  for (const e of entries) {
    const lw = e.en.toLowerCase();
    if (/\s/.test(lw)) continue;
    for (const f of lemmaForms.get(lw) || []) put(f, e);
    for (const v of e.variants || []) put(v, e);
    for (const f of Object.values(e.details?.forms || {})) if (typeof f === 'string' && !/\s/.test(f)) put(f, e);
  }
  // regular inflections of words that have no recorded forms, when the form is a real token
  const known = (f) => (freq.get(f) ?? 0) >= 2.3 || corpus.count(f) >= 2;
  for (const e of entries) {
    if (/\s/.test(e.en) || e.d >= 10) continue;
    for (const f of regularForms(e)) if (!best.has(f) && known(f)) put(f, e);
  }
  // spelling variants (colour → color) from Wiktionary alt-of
  for (const [alt, ls] of en.altOf) {
    if (/\s/.test(alt) || alt !== alt.toLowerCase()) continue;
    for (const l of ls) { const e = inDict(l); if (e) put(alt, e); }
  }
  // forms of the other spelling (neighbours, apologised), where nothing better claims them. Only for true
  // spelling pairs: broach has senses of its own, so «broached» is not a brooch
  const onlySpelling = (w) => !(en.byWord.get(w) || []).some((r) => r.s.some((s) => senseOk(s) && !/\bspelling of\b/i.test(s.g || '')));
  for (const e of entries) {
    for (const v of e.variants || []) {
      if (v.length < 4 || !(onlySpelling(v) || onlySpelling(e.en.toLowerCase()))) continue;
      for (const f of lemmaForms.get(v.toLowerCase()) || []) if (!best.has(f) && (freq.get(f) ?? 0) >= 2.3) put(f, e);
    }
  }
  const out = {};
  for (const f of [...best.keys()].sort()) out[f] = best.get(f).id;
  log(`  forms: ${Object.keys(out).length} forms → headwords`);
  return out;
}

const cut = (t, n) => (t.length <= n ? t : t.slice(0, t.lastIndexOf(' ', n - 1)).replace(/[,;:\s(]+$/, '') + '…');

export function buildGloss({ entries, collocRows = [], extra = {}, log = () => {} }) {
  const out = {};
  for (const e of entries) {
    const senses = e.details?.senses || [];
    const first = senses.find((s) => s.def);
    if (!first) continue;
    let def = first.def;
    if (def.length > 90) {
      const short = senses.slice(0, 3).find((s) => s.def && s.def.length <= 90 && s.pos === first.pos);
      def = short && short.def.length >= 12 ? short.def : cut(first.def.replace(/\s*\([^)]*\)/g, ''), 90);
    }
    out[e.id] = def;
  }
  for (const r of collocRows) if (r.def) out[r.id] = r.def;
  Object.assign(out, extra);
  log(`  gloss: ${Object.keys(out).length} definitions`);
  return Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
}
