// Editorial pass over the enrich answers. `show NNNN` prints one batch as compact text with lint hints; the editor
// writes agent-data/recheck/patch-NNNN.json with corrected fields only; `apply NNNN` checks and merges it into the
// answer file. A patch file marks the batch as reviewed. `todo` lists batches that are not reviewed yet.
// Patch: { "<key>": { "senses": { "<index>": { ru?, ex?, exRu? } }, "<other field>": <whole new value> } }
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkResult } from './lib/agent.js';

const AGENT = join(dirname(fileURLToPath(import.meta.url)), '..', 'agent-data');
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const reqF = (n) => join(AGENT, 'requests', `enrich-${n}.json`);
const resF = (n) => join(AGENT, 'results', `enrich-${n}.json`);
const patchF = (n) => join(AGENT, 'recheck', `patch-${n}.json`);
const FIELDS = ['examples', 'synonyms', 'antonyms', 'family', 'soundalike', 'similar', 'coll', 'tip'];
const low = (s) => String(s ?? '').toLowerCase();
const [cmd, n] = process.argv.slice(2);

// Loose test: does the sentence hold every longer word of the headword, in some inflection?
const uses = (text, en) => {
  const t = low(text).match(/[a-z]+/g) || [];
  return (low(en).match(/[a-z]{3,}/g) || []).every((w) => t.some((x) => x.startsWith(w.slice(0, Math.max(3, Math.ceil(w.length * 0.6))))));
};
const IRREGULAR = /^(be|have|do|go|see|say|get|make|take|come|give|find|think|tell|buy|bring|catch|teach|fight|seek|eat|run|sit|stand|hold|feel|feed|leave|lose|keep|sleep|meet|read|write|speak|break|steal|choose|wake|good|bad|man|woman|foot|tooth|goose|mouse)$/;

function hints(it, rq) {
  const out = [];
  const test = (label, s) => { if (s && !IRREGULAR.test(low(rq.en)) && !uses(s, rq.en)) out.push(`${label}: headword not found`); };
  (it.senses || []).forEach((s, i) => {
    test(`s${i} ex`, s.ex);
    const src = rq.senses[i]?.ex;
    if (src && !src.endsWith('…') && s.ex !== src) out.push(`s${i}: source example was replaced`);
  });
  (it.examples || []).forEach((x, i) => test(`example ${i}`, x.en));
  (it.coll || []).forEach((x) => test(`coll "${x.en}"`, x.en));
  const syn = new Set((it.synonyms || []).map((x) => low(x.en)));
  (it.antonyms || []).forEach((x) => { if (syn.has(low(x.en))) out.push(`"${x.en}" is both synonym and antonym`); });
  if (!it.synonyms?.length) out.push('no synonyms');
  if (!it.family?.length) out.push('no family');
  return out;
}

if (cmd === 'show') {
  const req = read(reqF(n)), res = read(resF(n));
  res.items.forEach((it, i) => {
    const rq = req.items[i];
    console.log(`\n### ${it.key} | ${rq.pos} | ${rq.level} | ${rq.ru}`);
    if (it.skip) {
      console.log('SKIPPED');
      rq.senses.forEach((s, k) => console.log(`s${k} ${s.pos}: ${s.def} | source ru: ${s.ru} | source ex: ${s.ex ?? '-'}`));
      return;
    }
    rq.senses.forEach((s, k) => {
      const a = it.senses[k] || {};
      console.log(`s${k} ${s.pos}: ${s.def}\n   ${a.ru} | ${a.ex} | ${a.exRu}${s.ex && s.ex !== a.ex ? ` | SOURCE EX: ${s.ex}` : ''}`);
    });
    console.log('examples: ' + (it.examples || []).map((x) => `${x.en} = ${x.ru}`).join(' || '));
    for (const f of ['synonyms', 'antonyms', 'coll']) console.log(`${f}: ` + (it[f] || []).map((x) => `${x.en} = ${x.ru}`).join('; '));
    console.log('family: ' + (it.family || []).map((x) => `${x.en} (${x.pos}) = ${x.ru}`).join('; '));
    for (const f of ['soundalike', 'similar']) console.log(`${f}: ` + (it[f] || []).map((x) => `${x.en} = ${x.ru} [${x.note ?? ''}]`).join('; '));
    console.log(`tip: ${it.tip ?? '-'}`);
    const h = hints(it, rq);
    if (h.length) console.log('HINTS (automatic, may be wrong): ' + h.join('; '));
  });
} else if (cmd === 'apply') {
  const req = read(reqF(n)), res = read(resF(n)), patch = read(patchF(n));
  const errs = [];
  const keys = new Set(res.items.map((x) => x.key));
  for (const k of Object.keys(patch)) if (!keys.has(k)) errs.push(`unknown key ${k}`);
  let changed = 0;
  res.items = res.items.map((it, i) => {
    const p = patch[it.key];
    if (!p) return it.skip ? it : { ...it, hard: false };
    changed++;
    if (p.skip === true) return { key: it.key, skip: true };
    const next = it.skip ? { key: it.key, senses: req.items[i].senses.map(() => ({})), examples: [], synonyms: [], antonyms: [], family: [], soundalike: [], similar: [], coll: [], tip: null } : { ...it };
    for (const f of Object.keys(p)) if (f !== 'senses' && !FIELDS.includes(f)) errs.push(`${it.key}: unknown field ${f}`);
    if (p.senses) {
      next.senses = next.senses.map((s) => ({ ...s }));
      for (const [k, v] of Object.entries(p.senses)) {
        if (!next.senses[k]) errs.push(`${it.key}: no sense ${k}`);
        else for (const f of Object.keys(v)) { if (['ru', 'ex', 'exRu'].includes(f)) next.senses[k][f] = v[f]; else errs.push(`${it.key}: senses.${k}.${f} unknown`); }
      }
    }
    for (const f of FIELDS) if (f in p) next[f] = p[f];
    return { ...next, hard: false };
  });
  errs.push(...checkResult(res, req));
  if (errs.length) { console.log(errs.slice(0, 40).join('\n')); process.exitCode = 1; } else {
    writeFileSync(resF(n) + '.tmp', JSON.stringify(res, null, 1) + '\n');
    renameSync(resF(n) + '.tmp', resF(n));
    console.log(`enrich-${n}: applied, ${changed} words corrected`);
  }
} else if (cmd === 'todo') {
  const all = readdirSync(join(AGENT, 'results')).filter((f) => /^enrich-\d{4}\.json$/.test(f)).map((f) => f.slice(7, 11)).sort();
  const left = all.filter((x) => !existsSync(patchF(x)));
  console.log(`${left.length} of ${all.length} batches not reviewed`); console.log(left.join(' '));
} else { console.error('show <NNNN> | apply <NNNN> | todo'); process.exitCode = 1; }
