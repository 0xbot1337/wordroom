// Bank of CT tasks that look exactly like the exam (content/exams/ct/bank/<topic>.json), written in parts.
// A draft part keeps the right option apart from the wrong ones; `build` shuffles the options, so the place of the
// answer never depends on the author.
//   node pipeline/src/exam-bank.js check a5-1       format, counts, repeats
//   node pipeline/src/exam-bank.js blind a5-1       the questions without the key, for an independent solver
//   node pipeline/src/exam-bank.js compare a5-1     the solver's answers (<part>.solved.json) against the key
//   node pipeline/src/exam-bank.js build            all drafts -> content/exams/ct/bank and the full variants in tests
// Parts 5–6 feed the full variants first (VARIANTS): a variant is made only of tasks that the training never shows.
import review from './ct-review.json' with { type: 'json' };
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DRAFTS = process.env.CT_BANK_DIR ?? join(ROOT, 'pipeline', 'agent-data', 'ct-bank');
const CT = join(ROOT, 'content', 'exams', 'ct');
const read = (f) => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));

// size: items in one text or in one set of sentences; words: length of a text
export const TOPICS = {
  'a1-a4': { type: 'choice', text: true, size: 4, words: [55, 110], instruction: 'Прочитай текст и выбери для каждого пропуска правильную форму глагола.' },
  a5: { type: 'choice', size: 10, instruction: 'Выбери вариант с правильными артиклями. Знак «–» означает, что артикль не нужен.' },
  a6: { type: 'choice', size: 10, instruction: 'Выбери правильный вариант.' },
  'a7-a8': { type: 'error', size: 10, instruction: 'Предложение разделено на пять частей. Найди ту часть, в которой есть ошибка.' },
  'a9-a12': { type: 'choice', text: true, size: 4, words: [55, 115], instruction: 'Прочитай текст и выбери для каждого пропуска подходящее слово.' },
  'a13-a14': { type: 'choice', size: 10, instruction: 'Выбери реплику, которая подходит по смыслу и по правилам этикета.' },
  'a15-a18': { type: 'choice', text: true, reading: true, size: 4, words: [150, 260], instruction: 'Прочитай текст и ответь на вопросы.' },
  'b1-b3': { type: 'write', size: 10, instruction: 'Впиши пропущенный предлог (одно слово).' },
  'b4-b8': { type: 'write', text: true, size: 5, words: [75, 140], instruction: 'Прочитай текст и впиши в каждый пропуск только одно слово.' },
  'b9-b18': { type: 'write', size: 10, instruction: 'В каждом предложении есть одно лишнее слово. Выпиши его.' },
  'b19-b22': { type: 'write', text: true, size: 4, words: [50, 110], instruction: 'Прочитай текст. Образуй от слова в скобках новое слово, подходящее по смыслу и грамматике.' },
};
const PER_PART = 40;
const PART = /^([ab]\d+(?:-[ab]\d+)?-\d+)\.json$/;
const LEVELS = ['easy', 'medium', 'hard'];
const VARIANTS = { parts: [5, 6], count: 8, first: 4 }; // «Вариант 4» … «Вариант 11»
const ARTICLES = ['a', 'an', 'the', '–'];
const PREPOSITIONS = new Set(`about above across after against along among around at away back before behind below beneath beside besides between beyond by
  despite down during except for forward from in inside into like near of off on onto opposite out outside over past round since than through
  throughout till to together towards toward under until up upon via with within without apart ahead aside as`.split(/\s+/));

const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const wordsOf = (s) => String(s).match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) ?? [];
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; h ^= h >>> 13; h = Math.imul(h, 1540483477) >>> 0; return (h ^ (h >>> 15)) >>> 0; };
const shuffled = (list, seed) => list.map((v, i) => ({ v, h: hash(`${seed}:${i}:${v}`) })).sort((a, b) => a.h - b.h).map((x) => x.v);

const topicOf = (part) => part.replace(/-\d+$/, '');
const draftFile = (part) => join(DRAFTS, `${part}.json`);
/** Texts (or sets of sentences) of a draft: [{ title, text?, items }]. */
const groupsOf = (draft) => draft.texts ?? draft.sets ?? [];

/** What the site already has, to refuse repeats: sentences and titles of the texts. */
function published() {
  const seen = new Map();
  for (const dir of ['topics', 'tests']) {
    for (const f of readdirSync(join(CT, dir))) {
      if (dir === 'tests' && Number(/\d+/.exec(f)?.[0]) >= VARIANTS.first) continue; // built from these same drafts
      const j = read(join(CT, dir, f));
      for (const g of [...(j.sets ?? []), ...(j.sections ?? [])]) {
        for (const p of Object.values(g.passages ?? {})) if (p.title) seen.set(`t:${norm(p.title)}`, `${f} ${g.id ?? g.title}`);
        for (const it of g.items) if (it.passage == null) { const k = norm(it.parts?.join(' ') ?? it.q); if (k.length > 12) seen.set(k, `${f} ${it.id}`); }
      }
    }
  }
  return seen;
}

function repeats(part, topic, seen, e) {
  const others = existsSync(DRAFTS) ? readdirSync(DRAFTS).filter((f) => PART.test(f) && f !== `${part}.json`) : [];
  for (const f of others) {
    let j; try { j = read(join(DRAFTS, f)); } catch { continue; }
    for (const g of groupsOf(j)) {
      if (g.text) seen.set(`t:${norm(g.title)}`, f);
      if (f.startsWith(`${topic}-`)) for (const it of g.items ?? []) { const k = norm(it.parts?.join(' ') ?? it.q); if (k.length > 12 && !g.text) seen.set(k, f); }
    }
  }
  return (key, where) => { if (seen.has(key)) e(`${where}: repeats ${seen.get(key)}`); else seen.set(key, where); };
}

export function checkDraft(part) {
  const errors = [];
  const e = (m) => errors.push(m);
  const topic = topicOf(part);
  const spec = TOPICS[topic];
  if (!spec) return { errors: [`unknown topic ${topic}`] };
  let d;
  try { d = read(draftFile(part)); } catch (err) { return { errors: [`${draftFile(part)}: ${err.message}`] }; }
  const groups = groupsOf(d);
  const once = repeats(part, topic, published(), e);
  const need = PER_PART / spec.size;
  if (groups.length !== need) e(`${need} ${spec.text ? 'texts' : 'sets'} needed, found ${groups.length}`);
  const levels = {}; const places = [0, 0, 0, 0, 0]; let longest = 0; let choices = 0; const answers = {};
  groups.forEach((g, gi) => {
    const at = `${spec.text ? 'text' : 'set'} ${gi + 1}`;
    if (!isStr(g.title)) e(`${at}: title missing`);
    if (spec.text) {
      if (!isStr(g.text)) { e(`${at}: text missing`); return; }
      once(`t:${norm(g.title)}`, `${at} title`);
      const n = wordsOf(g.text).length;
      if (n < spec.words[0] || n > spec.words[1]) e(`${at}: ${n} words, allowed ${spec.words.join('–')}`);
      if (/[а-яё]/i.test(g.text)) e(`${at}: Cyrillic in the text`);
      const gaps = [...g.text.matchAll(/\((\d)\) ___/g)].map((m) => Number(m[1]));
      if (!spec.reading && (gaps.join() !== Array.from({ length: spec.size }, (_, i) => i + 1).join() || (g.text.match(/___/g) ?? []).length !== spec.size)) e(`${at}: gaps must be «(1) ___» … «(${spec.size}) ___» in this order`);
    } else if (!/[а-яё]/i.test(g.title ?? '')) e(`${at}: a short Russian title is needed`);
    if (!Array.isArray(g.items) || g.items.length !== spec.size) { e(`${at}: ${spec.size} items needed`); return; }
    g.items.forEach((it, i) => {
      const w = `${at} item ${i + 1}`;
      const bad = (m) => e(`${w}: ${m}`);
      if (!isStr(it.why) || !/[а-яё]/i.test(it.why) || it.why.length < 20 || it.why.length > 320) bad('why: Russian, 20–320 characters');
      if (/<\/?[a-z]/i.test(JSON.stringify(it))) bad('HTML is not allowed');
      if (!LEVELS.includes(it.level)) bad(`level: ${LEVELS.join('|')}`); else levels[it.level] = (levels[it.level] ?? 0) + 1;
      const inGap = spec.text && !spec.reading;
      if (spec.type !== 'error' && !inGap && !isStr(it.q)) { bad('q missing'); return; }
      if (inGap && it.q != null) bad('no q here: the question is the gap of the text');
      if (!spec.text && spec.type !== 'error') once(norm(it.q), w);
      if (spec.type === 'choice') {
        const all = [it.right, ...(it.wrong ?? [])];
        if (all.length !== 4 || !all.every(isStr)) { bad('right + exactly 3 wrong options'); return; }
        if (new Set(all.map((x) => x.trim().toLowerCase())).size !== 4) bad('two equal options');
        choices += 1;
        if (all.slice(1).every((x) => x.length < it.right.length)) longest += 1;
        if (topic === 'a5') {
          const k = (it.q.match(/___/g) ?? []).length;
          if (k < 2 || k > 3) bad('2 or 3 gaps');
          for (const o of all) { const a = o.split(' / '); if (a.length !== k || !a.every((x) => ARTICLES.includes(x))) bad(`option «${o}»: ${k} articles joined with « / », «–» for no article`); }
        } else if (topic === 'a6' && (it.q.match(/___/g) ?? []).length !== 1) bad('exactly one gap ___');
        else if (topic === 'a13-a14' && !/^— .+\n— ___$/s.test(it.q) && !/^— ___\n— .+$/s.test(it.q)) bad('q must be «— line\\n— ___» or «— ___\\n— line»');
      } else if (spec.type === 'error') {
        if (!Array.isArray(it.parts) || it.parts.length !== 5 || !it.parts.every(isStr)) { bad('exactly 5 parts'); return; }
        if (!Number.isInteger(it.bad) || !it.parts[it.bad]) { bad('bad: index 0–4 of the part with the mistake'); return; }
        places[it.bad] += 1;
        if (!isStr(it.fix) || it.fix === it.parts[it.bad]) bad('fix: the corrected part');
        if (!/[.!?]$/.test(it.parts[4])) bad('the last part ends with a sign');
        once(norm(it.parts.join(' ')), w);
      } else {
        if (!Array.isArray(it.answers) || !it.answers.length || !it.answers.every((a) => isStr(a) && !/\s/.test(a))) { bad('answers: one word each'); return; }
        const a = it.answers[0].toLowerCase(); answers[a] = (answers[a] ?? 0) + 1;
        if (topic === 'b1-b3') {
          if ((it.q.match(/___/g) ?? []).length !== 1) bad('exactly one gap ___');
          for (const x of it.answers) if (!PREPOSITIONS.has(x.toLowerCase())) bad(`«${x}» is not a preposition or particle`);
        } else if (topic === 'b9-b18') {
          if (/___/.test(it.q)) bad('no gaps here');
          const n = wordsOf(it.q).length; if (n < 7 || n > 24) bad(`${n} words, allowed 7–24`);
          for (const x of it.answers) if (!wordsOf(it.q).some((v) => v.toLowerCase() === x.toLowerCase())) bad(`«${x}» is not in the sentence`);
        } else if (topic === 'b19-b22') {
          if (!isStr(it.base) || it.base !== it.base.toUpperCase()) bad('base in capitals');
          else {
            if (!g.text.includes(`(${i + 1}) ___ (${it.base})`)) bad(`the text must have «(${i + 1}) ___ (${it.base})»`);
            if (it.answers.some((x) => x.toLowerCase() === it.base.toLowerCase())) bad('the answer equals the base word');
          }
        }
      }
    });
  });
  if (spec.type === 'error' && (Math.max(...places) > 13 || Math.min(...places) < 4)) e(`places of the mistake 1–5: ${places.join(', ')}; each 4–13 times`);
  if (choices && ['a13-a14', 'a15-a18'].includes(topic) && longest > choices * 0.4) e(`the right option is the longest one in ${longest} of ${choices} items: make the wrong ones as long`);
  if (Object.values(levels).length && ((levels.easy ?? 0) > 16 || (levels.hard ?? 0) < 6)) e(`levels ${JSON.stringify(levels)}: at most 16 easy, at least 6 hard`);
  const often = Object.entries(answers).filter(([, n]) => n > 6);
  if (often.length) e(`the same answer too often: ${often.map(([a, n]) => `${a} ×${n}`).join(', ')}; at most 6`);
  return { errors, draft: d, spec, topic, groups };
}

/** Item in the format of the site (content/exams/README.md). */
function itemOf(it, i, id, topic, spec) {
  const base = { id, type: spec.type };
  const tail = { why: it.why, level: it.level };
  if (spec.type === 'error') return { ...base, q: '', parts: it.parts, answer: it.bad, fix: it.fix, ...tail };
  if (spec.type === 'choice') {
    const options = shuffled([it.right, ...it.wrong], id);
    const q = it.q ?? `Выбери вариант для пропуска (${i + 1}).`;
    return { ...base, q, options, answer: options.indexOf(it.right), ...tail };
  }
  const q = it.q ?? (topic === 'b19-b22' ? `Пропуск (${i + 1}): образуй нужное слово от ${it.base}.` : `Впиши одно слово в пропуск (${i + 1}).`);
  return { ...base, q, ...(it.base ? { base: it.base } : {}), answers: it.answers, ...tail };
}

const blindItems = (part) => {
  const { draft, spec, topic, errors } = checkDraft(part);
  if (!draft) throw new Error(errors[0]);
  return groupsOf(draft).map((g, gi) => ({ g, items: g.items.map((it, i) => itemOf(it, i, `${part}:${gi + 1}.${i + 1}`, topic, spec)) }));
};

function blind(part) {
  const out = [TOPICS[topicOf(part)].instruction, ''];
  for (const [gi, { g, items }] of blindItems(part).entries()) {
    out.push(`## ${gi + 1}. ${g.text ? `${g.title}\n${g.text}` : ''}`);
    items.forEach((it, i) => {
      const no = `${gi + 1}.${i + 1}`;
      if (it.type === 'choice') out.push(`${no} ${it.q}`, ...it.options.map((o, k) => `   ${'ABCD'[k]}) ${o}`));
      else if (it.type === 'error') out.push(`${no} ${it.parts.map((p, k) => `[${k + 1}] ${p}`).join(' ')}`);
      else out.push(`${no} ${it.q}`);
    });
    out.push('');
  }
  return out.join('\n');
}

function compare(part) {
  const solved = read(join(DRAFTS, `${part}.solved.json`)).answers ?? {};
  const out = []; let same = 0; let total = 0;
  for (const [gi, { items }] of blindItems(part).entries()) {
    items.forEach((it, i) => {
      const no = `${gi + 1}.${i + 1}`; const said = solved[no]; total += 1;
      const key = it.type === 'choice' ? 'ABCD'[it.answer] : it.type === 'error' ? String(it.answer + 1) : it.answers;
      const got = (Array.isArray(said) ? said : [said]).map((x) => String(x ?? '').trim().toLowerCase());
      const ok = Array.isArray(key) ? got.every((x) => key.some((k) => k.toLowerCase() === x)) : got.length === 1 && got[0] === key.toLowerCase();
      if (ok) same += 1; else out.push(`${no} solver: ${JSON.stringify(said ?? null)} · key: ${JSON.stringify(key)}${it.type === 'error' ? ` → ${it.fix}` : ''} · ${it.why}`);
    });
  }
  return `${same} of ${total} agree\n${out.join('\n')}`;
}

/**
 * Full variants of 40 tasks out of the drafts: { variants: [{ topic: [{ g, i }] }], used: Map(`part:group` -> Set(items)) }.
 * `drafts`: { topic: [{ part, k, g }] }, every group of the parts for variants. Texts and the ten sentences of B9–B18 go whole;
 * single tasks come from different sets, of different levels, without the same answer twice in a variant.
 */
export function pickVariants(drafts, structure, count = VARIANTS.count) {
  const used = new Map();
  const take = (src, i) => { const key = `${src.part}:${src.k}`; if (!used.has(key)) used.set(key, new Set()); used.get(key).add(i); return { ...src, i }; };
  const free = (src, i) => !used.get(`${src.part}:${src.k}`)?.has(i);
  const variants = Array.from({ length: count }, () => ({}));
  for (const { topic, count: need } of structure) {
    const groups = drafts[topic] ?? [];
    const whole = TOPICS[topic].text || need === TOPICS[topic].size;
    variants.forEach((variant, v) => {
      if (whole) {
        const src = groups[v];
        if (!src) throw new Error(`${topic}: no group for variant ${v + 1}`);
        variant[topic] = src.g.items.map((_, i) => take(src, i));
        return;
      }
      const list = []; const answers = new Set();
      const keyOf = (it) => (it.answers?.[0] ?? it.right ?? String(it.bad)).toLowerCase();
      for (let slot = 0; slot < need; slot += 1) {
        const want = LEVELS[(v + slot) % LEVELS.length];
        const all = groups.flatMap((_, d) => { const src = groups[(v + slot + d) % groups.length]; return src.g.items.map((it, i) => ({ src, it, i })); })
          .filter((x) => free(x.src, x.i) && !list.some((y) => y.k === x.src.k && y.part === x.src.part));
        const fresh = all.filter((x) => !answers.has(keyOf(x.it)));
        const best = fresh.find((x) => x.it.level === want) ?? fresh[0] ?? all[0];
        if (!best) throw new Error(`${topic}: not enough tasks for variant ${v + 1}`);
        answers.add(keyOf(best.it));
        list.push(take(best.src, best.i));
      }
      variant[topic] = list;
    });
  }
  return { variants, used };
}

/** A variant in the format of content/exams/ct/tests. */
// Corrections refer to specific draft wording, not just a question number.
export function applyCtReview(test) {
  for (const [topic, edits] of Object.entries(review[test.id] ?? {})) {
    const section = test.sections.find((s) => s.topic === topic);
    for (const [id, key, from, to] of edits) {
      const row = id ? section?.items.find((it) => it.id === id) : section;
      if (row && JSON.stringify(row[key]) === JSON.stringify(to)) continue;
      if (!row || JSON.stringify(row[key]) !== JSON.stringify(from)) {
        throw new Error([test.id, topic, id, key, 'draft changed, revisit ct-review.json'].join(' '));
      }
      row[key] = structuredClone(to);
    }
  }
  return test;
}

function testOf(variant, no, structure, scale) {
  let a = 0; let b = 0;
  const sections = structure.map(({ tasks, topic, points }) => {
    const spec = TOPICS[topic]; const picked = variant[topic];
    const items = picked.map((x, i) => {
      const n = spec.type === 'write' ? `B${b += 1}` : `A${a += 1}`;
      const { id, ...it } = itemOf(x.g.items[x.i], i, `test-${no}-${n.toLowerCase()}`, topic, spec);
      return { id: n.toLowerCase(), no: n, points, ...it, ...(spec.text ? { passage: 'p1' } : {}) };
    });
    const { title, text } = picked[0].g;
    return { title: tasks, topic, instruction: spec.instruction, ...(spec.text ? { passages: { p1: { title, text } } } : {}), items };
  });
  return { id: `test-${no}`, exam: 'ct', title: `Вариант ${no}`, summary: '40 новых заданий в формате ЦЭ / ЦТ. В тренировках их нет.', minutes: 120, sections, scale };
}

function build(log = console.log) {
  const dir = join(CT, 'bank'); mkdirSync(dir, { recursive: true });
  const parts = readdirSync(DRAFTS).map((f) => PART.exec(f)?.[1]).filter(Boolean)
    .sort((a, b) => topicOf(a).localeCompare(topicOf(b)) || Number(a.split('-').at(-1)) - Number(b.split('-').at(-1)));
  const exam = read(join(CT, 'exam.json'));
  const drafts = {};
  for (const topic of Object.keys(TOPICS)) drafts[topic] = VARIANTS.parts.flatMap((n) => {
    const r = checkDraft(`${topic}-${n}`);
    if (r.errors.length) throw new Error(`${topic}-${n}: ${r.errors[0]}`);
    // Half of the variants from each part, so both are left with even numbers of texts.
    return r.groups.map((g, k) => ({ part: `${topic}-${n}`, k, g }));
  });
  for (const topic of Object.keys(TOPICS)) drafts[topic].sort((x, y) => (TOPICS[topic].text ? Math.floor(x.k / 4) - Math.floor(y.k / 4) : 0));
  const { variants, used } = pickVariants(drafts, exam.structure);
  const { scale } = read(join(CT, 'tests', 'test-1.json'));
  variants.forEach((v, i) => {
    const no = VARIANTS.first + i;
    writeFileSync(join(CT, 'tests', `test-${no}.json`), `${JSON.stringify(applyCtReview(testOf(v, no, exam.structure, scale)), null, 1)}\n`);
  });
  log(`✓ variants ${VARIANTS.first}–${VARIANTS.first + variants.length - 1}`);
  for (const [topic, spec] of Object.entries(TOPICS)) {
    const sets = [];
    for (const part of parts.filter((p) => topicOf(p) === topic)) {
      const r = checkDraft(part);
      if (r.errors.length) { log(`✗ ${part}: ${r.errors[0]} (+${r.errors.length - 1})`); continue; }
      const n = part.split('-').at(-1);
      const step = spec.text ? 2 : 1; // two texts make a set, like ten sentences
      const left = r.groups.map((g, k) => ({ ...g, items: g.items.filter((_, i) => !used.get(`${part}:${k}`)?.has(i)) })).filter((g) => g.items.length);
      for (let k = 0; k < left.length; k += step) {
        const chunk = left.slice(k, k + step); const id = `exam-${n}-${k / step + 1}`;
        const passages = spec.text ? Object.fromEntries(chunk.map((g, i) => [`p${i + 1}`, { title: g.title, text: g.text }])) : undefined;
        const items = chunk.flatMap((g, gi) => g.items.map((it, i) => ({ ...itemOf(it, i, `${id}-${gi * spec.size + i + 1}`, topic, spec), ...(spec.text ? { passage: `p${gi + 1}` } : {}) })));
        sets.push({ id, title: '', exam: true, instruction: spec.instruction, ...(passages ? { passages } : {}), items, name: chunk.map((g) => g.title).join(' · ') });
      }
    }
    if (!sets.length) continue;
    const out = sets.map(({ name, ...s }, i) => ({ ...s, title: `Как на ЦТ ${i + 1} · ${name}` }));
    writeFileSync(join(dir, `${topic}.json`), `${JSON.stringify({ id: topic, exam: 'ct', sets: out }, null, 1)}\n`);
    log(`✓ ${topic}: ${out.length} sets, ${out.reduce((s, x) => s + x.items.length, 0)} items`);
  }
}

const [cmd, part] = process.argv.slice(2);
if (process.argv[1]?.endsWith('exam-bank.js')) {
  if (cmd === 'check') { const { errors } = checkDraft(part); console.log(errors.length ? `✗ ${part}\n  ${errors.slice(0, 40).join('\n  ')}` : `✓ ${part}`); process.exitCode = errors.length ? 1 : 0; }
  else if (cmd === 'blind') console.log(blind(part));
  else if (cmd === 'compare') console.log(compare(part));
  else if (cmd === 'build') build();
  else console.log('check | blind | compare <part>, build');
}
