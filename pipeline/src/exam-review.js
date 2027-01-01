// Check of the exam tasks by independent solvers, in small packages that can stop and go on at any time.
//   node pipeline/src/exam-review.js status [exam]             how many tasks have which status, by topic
//   node pipeline/src/exam-review.js pack <dir> [n] [topics]   the next n packages of tasks that nobody has checked
//   node pipeline/src/exam-review.js compare <dir> <pack>      <pack>.answers.json against the key -> <pack>.second.md
//   node pipeline/src/exam-review.js collect <dir> [exam]      finished <pack>.review.json -> content/exams/<exam>/review/
// What is checked already is known from content/exams/<exam>/review, so nothing is done twice. See docs/CT-MODERATION.md.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EXAMS_DIR } from './exams.js';
import { applyEntry, fingerprint, loadReview } from './exam-overlay.js';
import { skillsOf } from './exam-skills.js';
import { isSkill } from '../../web/src/views/exams/prep/skills.js';

const read = (f) => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const SIZE = { 'a7-a8': 80, 'b9-b18': 90, 'a15-a18': 40, 'a1-a4': 56, 'b4-b8': 60 };
const sizeOf = (topic) => SIZE[topic] ?? 60;

/** Every task of an exam: { group, topic, key (set or section), item, passage }. */
export function allItems(exam) {
  const dir = join(EXAMS_DIR, exam), e = read(join(dir, 'exam.json')), out = [];
  const add = (group, topic, key, g) => g.items.forEach((item) => out.push({ group, topic, key, item, pid: item.passage ?? null, passage: item.passage != null ? g.passages[item.passage] : null, instruction: g.instruction }));
  for (const t of e.tests) read(join(dir, 'tests', `${t}.json`)).sections.forEach((g, i) => add(`test:${t}`, g.topic, i, g));
  for (const t of e.topics) {
    read(join(dir, 'topics', `${t}.json`)).sets.forEach((g) => add(t, t, g.id, g));
    const bank = join(dir, 'bank');
    for (const f of readdirSync(bank).sort()) if (f === `${t}.json` || f.startsWith(`${t}--`)) read(join(bank, f)).sets.forEach((g) => add(t, t, g.id, g));
  }
  return out;
}
const entryOf = (review, x) => { const e = review.get(x.group)?.get(x.item.id); return e?.v === fingerprint(x.item, x.passage) ? e : null; };

function status(exam) {
  const review = loadReview(join(EXAMS_DIR, exam)), rows = {};
  for (const x of allItems(exam)) {
    const r = rows[x.group.startsWith('test:') ? 'варианты' : x.topic] ??= { всего: 0, программа: 0, model: 0, queue: 0, editor: 0, out: 0, правок: 0 };
    const e = entryOf(review, x);
    r.всего++; r[e?.st ?? 'программа']++; if (Object.keys(e?.set ?? {}).length) r.правок++;
  }
  console.table(rows);
}

const show = (it, n) => {
  const head = `${n}. ${it.q ?? ''}${it.base ? ` (${it.base})` : ''}`;
  if (it.type === 'choice') return `${head}\n${it.options.map((o, i) => `   ${'ABCDE'[i]}) ${o}`).join('\n')}`;
  if (it.type === 'error') return `${n}. ${it.parts.map((p, i) => `[${i + 1}] ${p}`).join(' ')}`;
  return head;
};
const keyText = (it) => (it.type === 'choice' ? 'ABCDE'[it.answer] : it.type === 'error' ? `${it.answer + 1} → ${it.fix}` : it.answers.join(' | '));

function pack(dir, n, topics, exam = 'ct') {
  mkdirSync(dir, { recursive: true });
  const review = loadReview(join(EXAMS_DIR, exam)), busy = new Set();
  const have = readdirSync(dir).filter((f) => f.endsWith('.pack.json'));
  for (const f of have) for (const x of read(join(dir, f)).items) busy.add(`${x.group}|${x.id}`);
  const todo = allItems(exam).filter((x) => (!topics || topics.includes(x.group.startsWith('test:') ? 'tests' : x.topic)) && !entryOf(review, x) && !busy.has(`${x.group}|${x.item.id}`));
  const by = Map.groupBy(todo, (x) => `${x.group.startsWith('test:') ? 'test' : 'bank'}|${x.topic}`);
  const made = [];
  let no = Math.max(0, ...have.map((f) => Number(/-(\d+)\.pack/.exec(f)?.[1] ?? 0)));
  for (const list of by.values()) {
    // Tasks on one text stay together.
    const blocks = [...Map.groupBy(list, (x) => (x.pid != null ? `${x.group}/${x.key}/${x.pid}` : `${x.group}/${x.item.id}`)).values()];
    while (blocks.length && made.length < n) {
      const part = [];
      while (blocks.length && (!part.length || part.length + blocks[0].length <= sizeOf(list[0].topic))) part.push(...blocks.shift());
      const id = `${part[0].topic}-${String(++no).padStart(4, '0')}`, blind = [], key = [];
      let text = null;
      part.forEach((x, i) => {
        const at = x.pid != null ? `${x.group}/${x.key}/${x.pid}` : null;
        if (at !== text) { text = at; if (at) { const t = `\n=== TEXT${x.passage.title ? ` «${x.passage.title}»` : ''} ===\n${x.passage.text ?? JSON.stringify(x.passage.table)}\n`; blind.push(t); } }
        blind.push(show(x.item, i + 1));
        key.push(`${i + 1}. КЛЮЧ: ${keyText(x.item)} | НАВЫКИ: ${skillsOf(x.topic, x.item, null).join(', ')} | ПОЯСНЕНИЕ: ${x.item.why}`);
      });
      const instruction = [...new Set(part.map((x) => x.instruction).filter(Boolean))].slice(0, 2).join(' / ');
      writeFileSync(join(dir, `${id}.blind.md`), `Тип: ${part[0].item.type}. Инструкция ученику: ${instruction}\n\n${blind.join('\n')}\n`);
      writeFileSync(join(dir, `${id}.key.md`), `${key.join('\n')}\n`);
      writeFileSync(join(dir, `${id}.pack.json`), JSON.stringify({ id, exam, items: part.map((x) => ({ group: x.group, id: x.item.id, topic: x.topic, key: x.key, pid: x.pid, v: fingerprint(x.item, x.passage) })) }));
      made.push(`${id} (${part.length})`);
    }
  }
  console.log(made.join('\n') || 'nothing to check');
}

const flat = (v) => String(v ?? '').trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').replace(/[.]$/, '');
/** Did the solver give the key? An error task counts by the part. */
export function agrees(item, said) {
  const got = [].concat(said ?? []).map(flat).filter(Boolean);
  if (!got.length) return false;
  if (item.type === 'choice') return got.length === 1 && got[0] === 'abcde'[item.answer];
  if (item.type === 'error') return got.length === 1 && got[0][0] === String(item.answer + 1);
  return got.every((x) => item.answers.some((k) => flat(k) === x));
}

function compare(dir, id) {
  const p = read(join(dir, `${id}.pack.json`)), a = read(join(dir, `${id}.answers.json`));
  const index = new Map(allItems(p.exam).map((x) => [`${x.group}|${x.item.id}`, x]));
  const out = [];
  p.items.forEach((row, i) => {
    const x = index.get(`${row.group}|${row.id}`), said = a.answers?.[String(i + 1)], flags = (a.flags ?? []).filter((f) => String(f.n) === String(i + 1));
    if (!x || (agrees(x.item, said) && !flags.length)) return;
    out.push(`${i + 1}. решатель: ${JSON.stringify(said ?? null)}${flags.length ? ` | замечания: ${flags.map((f) => `${f.code}: ${f.note}`).join('; ')}` : ''}`);
  });
  writeFileSync(join(dir, `${id}.second.md`), out.length ? `${out.join('\n')}\n` : 'Расхождений и замечаний нет.\n');
  console.log(`${id}: ${p.items.length} tasks, ${out.length} to look at`);
}

const LETTERS = 'ABCDE';
/** Turns the verdicts of a package into entries of the editorial layer; what does not fit the format goes to the log and stays unchecked. */
export function collectPack(p, answers, review, index, by, at) {
  const groups = {}, problems = [];
  const verdicts = new Map((review.items ?? []).map((r) => [String(r.n), r]));
  p.items.forEach((row, i) => {
    const n = String(i + 1), x = index.get(`${row.group}|${row.id}`), r = verdicts.get(n) ?? {};
    if (!x || fingerprint(x.item, x.passage) !== row.v) { problems.push(`${n} ${row.id}: the text has changed`); return; }
    const said = answers.answers?.[n];
    const flags = (answers.flags ?? []).filter((f) => String(f.n) === n).map((f) => `${f.code}: ${f.note}`);
    const agreed = agrees(x.item, said);
    if (!agreed && !r.st) { problems.push(`${n} ${row.id}: a disagreement without a verdict`); return; }
    const set = {};
    for (const [f, to] of Object.entries(r.set ?? {})) {
      if (!['q', 'options', 'answer', 'answers', 'parts', 'fix', 'base', 'why', 'level'].includes(f)) { problems.push(`${n}: unknown field ${f}`); return; }
      const value = f === 'answer' && typeof to === 'string' ? LETTERS.indexOf(to) : to;
      if (JSON.stringify(value) !== JSON.stringify(x.item[f])) set[f] = [x.item[f] ?? null, value];
    }
    const st = r.st === 'ok' || r.st === 'fix' || !r.st ? 'model' : r.st;
    if (!['model', 'queue', 'out'].includes(st)) { problems.push(`${n}: unknown verdict ${r.st}`); return; }
    const entry = { v: row.v, st };
    if (Object.keys(set).length) entry.set = set;
    const next = applyEntry(x.item, { ...entry, st: 'model' }, x.passage).item;
    const bad = badItem(next);
    if (bad) { problems.push(`${n} ${row.id}: ${bad}`); return; }
    if (next.type === 'choice' && Array.isArray(r.whyNot)) {
      if (r.whyNot.length === next.options.length && r.whyNot.every((w, k) => (k === next.answer ? true : typeof w === 'string' && w.trim() && /[а-яё]/i.test(w)))) entry.whyNot = r.whyNot.map((w, k) => (k === next.answer ? null : w.trim()));
      else problems.push(`${n} ${row.id}: whyNot does not fit the options`);
    }
    if (Array.isArray(r.sk) && r.sk.length && r.sk.every(isSkill)) entry.sk = r.sk.slice(0, 3);
    if (!agreed) entry.solver = said ?? null;
    if (flags.length) entry.flags = flags;
    if (r.note) entry.note = r.note;
    (groups[row.group] ??= {})[row.id] = entry;
  });
  return { pack: { id: p.id, by, at, groups }, problems };
}
function badItem(it) {
  if (typeof it.why !== 'string' || !it.why.trim()) return 'why missing';
  if (it.type === 'choice' && !(Array.isArray(it.options) && it.options.length > 1 && it.options[it.answer] && new Set(it.options).size === it.options.length)) return 'options and answer do not fit';
  if (it.type === 'write' && !(Array.isArray(it.answers) && it.answers.length && it.answers.every((a) => typeof a === 'string' && a.trim()))) return 'answers missing';
  if (it.type === 'error' && !(Array.isArray(it.parts) && it.parts[it.answer] && it.fix)) return 'parts and answer do not fit';
  return null;
}

function collect(dir, exam = 'ct') {
  const out = join(EXAMS_DIR, exam, 'review');
  mkdirSync(out, { recursive: true });
  const index = new Map(allItems(exam).map((x) => [`${x.group}|${x.item.id}`, x]));
  let n = 0, tasks = 0;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.review.json')).sort()) {
    const id = f.slice(0, -'.review.json'.length), target = join(out, `${id}.json`);
    if (existsSync(target)) continue;
    let p, a, r;
    try { p = read(join(dir, `${id}.pack.json`)); a = read(join(dir, `${id}.answers.json`)); r = read(join(dir, f)); } catch (err) { console.log(`${id}: ${err.message}`); continue; }
    const res = collectPack(p, a, r, index, r.by ?? 'model', new Date().toISOString());
    const done = Object.values(res.pack.groups).reduce((k, g) => k + Object.keys(g).length, 0);
    if (res.problems.length) console.log(`${id}: ${res.problems.length} left unchecked\n   ${res.problems.slice(0, 8).join('\n   ')}`);
    if (done < p.items.length / 2) { console.log(`${id}: too little was checked, not saved`); continue; }
    writeFileSync(target, `${JSON.stringify(res.pack, null, 1)}\n`);
    n++; tasks += done;
  }
  console.log(`${n} packages, ${tasks} tasks saved`);
}

if (process.argv[1]?.endsWith('exam-review.js')) {
  const [, , cmd, a, b, c] = process.argv;
  if (cmd === 'status') status(a ?? 'ct');
  else if (cmd === 'pack') pack(a, Number(b) || 1, c?.split(','));
  else if (cmd === 'compare') compare(a, b);
  else if (cmd === 'collect') collect(a, b);
  else console.log('status | pack | compare | collect');
}

