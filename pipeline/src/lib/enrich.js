// Merges the LLM "enrich" answers (pipeline/agent-data/results/enrich-*.json, requests by src/enrich-requests.js)
// into word details. All batches went through an editorial pass, so their Russian wins over the sources.
//   senses[i].ru      — Russian of the sense the answer was written for (matched by its definition)
//   senses[i].ex      — an example (en + ru) for senses that have none; translates an untranslated sense example
//   examples          — new translated examples (src "llm"), up to MAX_EXAMPLES in total
//   synonyms/antonyms/family — strings merged (sources first), relRu: { en: ru } for every listed word;
//                       source synonyms and antonyms the editors gave no Russian for are dropped (catalyst = solicitor)
//   soundalike/similar — [{ en, ru, note }] words that sound alike / are easily confused in meaning
//   coll              — more collocations [{ en, ru }]
//   tip               — a short Russian usage tip
import reviewed from '../../reviewed-examples.json' with {type:'json'};
import {alignedIndex,requestSenses} from './sense-match.js';
export const MAX_EXAMPLES = 10;
export const LIST_MAX = { synonyms: 10, antonyms: 6, family: 10 };
const MAX_COLL = 16;
const byWord = new Map();
for (const row of reviewed) {
  if (!byWord.has(row.id)) byWord.set(row.id, []);
  byWord.get(row.id).push(row);
}

const clean = (s) => (typeof s === 'string' ? s.replace(/́/g, '').replace(/\s+/g, ' ').trim() : '');
const low = (s) => clean(s).toLowerCase();
const okRu = (s) => /[а-яё]/i.test(s);

export function applyEnrich({ entries, results, log = () => {} }) {
  const st = { reviewed: 0, words: 0, skipped: 0, unmatched: 0, realigned: 0, senseRu: 0, senseEx: 0, examples: 0, syn: 0, ant: 0, fam: 0, dropped: 0, sound: 0, similar: 0, coll: 0, tips: 0 };
  for (const e of entries) {
    const r = results.get('enrich', e.id);
    if (!r) continue;
    if (r.skip) { st.skipped++; continue; }
    st.words++;
    const d = e.details;
    const self = low(e.en);
    // senses
    (d.senses || []).forEach((s, i) => {
      const source=r[requestSenses];
      const index=source ? alignedIndex(s,source) : i;
      if(index<0){st.unmatched++;return}
      if(index!==i)st.realigned++;
      // Only replace the audited sense. A new definition or a revised source needs its own review.
      const original=source?.[index];
      const checked=byWord.get(e.id)?.find(x=>original && x.def===original.def && x.old===original.ex);
      if(checked){
        s.ru=checked.ru;
        s.ex=[{en:checked.ex,ru:checked.exRu},...(s.ex||[]).filter(x=>x.ru && low(x.en)!==low(checked.ex) && low(x.en)!==low(checked.old))];
        st.reviewed++;
        return;
      }
      const a = r.senses?.[index];
      if (!a) return;
      const ru = clean(a.ru);
      // full.js fills the first legacy sense with the whole headword gloss.
      // It can mean something else entirely (issue: problem vs. outflow).
      const headwordFallback=i===0 && e.lsrc==='wordroom' && s.ru===e.ru && source?.[index]?.def;
      if ((!s.ru || headwordFallback || source?.[index]?.def) && ru && okRu(ru) && s.ru !== ru) { s.ru = ru; st.senseRu++; }
      const ex = clean(a.ex), exRu = clean(a.exRu);
      if (ex && exRu && okRu(exRu) && !ex.endsWith('…')) {
        if (!s.ex?.length) { s.ex = [{ en: ex, ru: exRu }]; st.senseEx++; }
        else {
          const existing=s.ex.find(x=>low(x.en)===low(ex));
          if(existing&&!existing.ru) existing.ru=exRu;
          // A translation belongs only to its own complete sentence.
          else if(!existing && !s.ex.some(x=>x.ru)) s.ex.unshift({en:ex,ru:exRu});
        }
      }
    });
    if(e.id==='A2:issue' && !d.senses.some(s=>s.def==='A problem or subject that people discuss')){
      const everyday={pos:'noun',def:'A problem or subject that people discuss',ru:'вопрос; проблема',
        ex:[{en:'We need to discuss this issue before we vote.',ru:'Нам нужно обсудить этот вопрос до голосования.'}]};
      d.senses.unshift(everyday);
      d.senses.sort((a,b)=>Number(/now rare/.test(a.def))-Number(/now rare/.test(b.def)));
    }
    // examples
    const exs = d.examples ? d.examples.slice() : [];
    const seenEx = new Set(exs.map((x) => low(x.en)));
    for (const x of r.examples || []) {
      if (exs.length >= MAX_EXAMPLES) break;
      const en = clean(x.en), ru = clean(x.ru);
      if (!en || !ru || !okRu(ru) || seenEx.has(low(en))) continue;
      seenEx.add(low(en));
      exs.push({ en, ru, src: 'llm' });
      st.examples++;
    }
    if (exs.length) d.examples = exs;
    // relation lists + Russian for every listed word
    const relRu = { ...(d.relRu || {}) };
    for (const [field, key] of [['synonyms', 'syn'], ['antonyms', 'ant'], ['family', 'fam']]) {
      const given = new Set((r[field] || []).filter((x) => okRu(clean(x.ru))).map((x) => low(x.en)));
      const cur = (d[field] || []).filter((x) => field === 'family' || given.has(low(x)) || relRu[x]);
      st.dropped += (d[field]?.length ?? 0) - cur.length;
      const seen = new Set(cur.map(low));
      for (const x of r[field] || []) {
        const en = clean(x.en), ru = clean(x.ru);
        if (!en || low(en) === self) continue;
        if (ru && okRu(ru)) relRu[en] = relRu[en] || ru;
        if (seen.has(low(en)) || cur.length >= LIST_MAX[field]) continue;
        seen.add(low(en));
        cur.push(en);
        st[key]++;
      }
      if (cur.length) d[field] = cur.slice(0, LIST_MAX[field]);
      else delete d[field];
    }
    if (Object.keys(relRu).length) d.relRu = relRu;
    // sound-alikes and easily confused words
    for (const [field, key] of [['soundalike', 'sound'], ['similar', 'similar']]) {
      const out = [];
      const seen = new Set();
      for (const x of r[field] || []) {
        const en = clean(x.en), ru = clean(x.ru), note = clean(x.note);
        if (!en || !ru || !okRu(ru) || low(en) === self || seen.has(low(en))) continue;
        seen.add(low(en));
        out.push(note ? { en, ru, note } : { en, ru });
      }
      if (out.length) { d[field] = out.slice(0, 5); st[key] += out.length; }
    }
    // collocations
    const coll = (d.coll || []).slice();
    const seenC = new Set(coll.map((c) => low(c.en)));
    for (const x of r.coll || []) {
      if (coll.length >= MAX_COLL) break;
      const en = clean(x.en), ru = clean(x.ru);
      if (!en || !ru || !okRu(ru) || seenC.has(low(en))) continue;
      seenC.add(low(en));
      coll.push({ en, ru });
      st.coll++;
    }
    if (coll.length) d.coll = coll;
    const tip = clean(r.tip);
    if (tip && okRu(tip)) { d.tip = tip; st.tips++; }
    if (!d.srcs?.includes('llm')) d.srcs = [...(d.srcs || []), 'llm'];
  }
  log(`  enrich: ${JSON.stringify(st)}`);
  return st;
}
