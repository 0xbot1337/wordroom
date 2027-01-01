// Exams (content/exams/README.md): validates content/exams/** and publishes hashed files + an index referenced by
// manifest.files.exams. `node pipeline/src/exams.js check [file…]` only validates; without arguments it publishes.
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR } from './sources.js';
import { sha } from './lib/util.js';
import { checkBlocks } from './content-check.js';
import { STATUS, loadReview, overlay } from './exam-overlay.js';
import { skillsOf } from './exam-skills.js';
import { dictionary, examWords } from './exam-words.js';
import { findDupes, rowsOf } from '../../web/src/views/admin/exam-dupes.js';

const CONTENT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'content');
export const EXAMS_DIR = join(CONTENT, 'exams');
const KINDS = ['format', 'algorithm', 'rule', 'trap', 'example', 'cheatsheet'];
const LEVELS = ['easy', 'medium', 'hard', 'top'];
const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const read = (f) => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));

function checkItem(it, passages, e, ids) {
  if (!isStr(it.id)) e('id missing');
  else if (ids.has(it.id)) e(`duplicate id ${it.id}`);
  ids.add(it.id);
  if (!isStr(it.why)) e('why missing');
  if (it.level != null && !LEVELS.includes(it.level)) e(`level must be ${LEVELS.join('|')}`);
  if (it.passage != null && !passages?.[it.passage]) e(`unknown passage ${it.passage}`);
  for (const s of [it.q, it.why, it.hint, ...(it.options || []), ...(it.parts || [])]) if (typeof s === 'string' && /<\/?[a-z][^>]*>/i.test(s)) e(`HTML in "${s.slice(0, 40)}"`);
  if (it.type === 'choice') {
    if (!isStr(it.q)) e('q missing');
    if (!Array.isArray(it.options) || it.options.length < 2 || it.options.length > 5 || !it.options.every(isStr)) e('options: 2–5 strings');
    else {
      if (it.options.some((o) => /^[A-EА-Д]\)\s/.test(o))) e('options must not carry their letter');
      if (new Set(it.options.map((o) => o.trim())).size !== it.options.length) e('two equal options');
      if (it.whyNot != null && (!Array.isArray(it.whyNot) || it.whyNot.length !== it.options.length)) e('whyNot: one entry per option');
    }
    if (!Number.isInteger(it.answer) || !it.options?.[it.answer]) e('answer must index options');
  } else if (it.type === 'write') {
    if (!isStr(it.q)) e('q missing');
    if (!Array.isArray(it.answers) || !it.answers.length || !it.answers.every(isStr)) e('answers missing');
    if (it.base != null && !isStr(it.base)) e('base must be a string');
  } else if (it.type === 'error') {
    if (!Array.isArray(it.parts) || it.parts.length < 3 || it.parts.length > 6 || !it.parts.every(isStr)) e('parts: 3–6 strings');
    if (!Number.isInteger(it.answer) || !it.parts?.[it.answer]) e('answer must index parts');
    if (!isStr(it.fix)) e('fix missing');
  } else if (it.type === 'order') {
    if (!Array.isArray(it.parts) || it.parts.length < 4 || it.parts.length > 12 || !it.parts.every(isStr)) e('parts: 4–12 strings in the right order');
    for (const k of ['extra', 'also']) if (it[k] != null && (!Array.isArray(it[k]) || !it[k].every(isStr))) e(`${k}: list of strings`);
    for (const k of ['start', 'end']) if (it[k] != null && !isStr(it[k])) e(`${k} must be a string`);
    const bricks = [...(it.parts || []), ...(it.extra || [])].map((x) => String(x).toLowerCase()).sort().join(' ').split(' ').sort().join(' ');
    for (const a of it.also || []) for (const w of String(a).toLowerCase().split(' ')) if (!bricks.split(' ').includes(w)) e(`also: "${w}" is not among the parts`);
  } else if (it.type === 'essay' || it.type === 'speak') {
    if (!isStr(it.q)) e('q missing');
    if (!isStr(it.model)) e('model answer missing');
    if (it.models != null) {
      if (!Array.isArray(it.models) || it.models.length < 2 || it.models.length > 4) e('models: 2–4 answers of different levels');
      else {
        it.models.forEach((m, k) => { if (!isStr(m.band) || !isStr(m.text) || !isStr(m.note)) e(`models[${k}]: band, text, note`); });
        if (!it.models.some((m) => m.text === it.model)) e('model must be one of the models');
      }
    }
    if (it.useful != null && (!Array.isArray(it.useful) || !it.useful.every((u) => isStr(u.en) && isStr(u.ru)))) e('useful: list of {en, ru}');
    if (!Array.isArray(it.checks) || it.checks.length < 3 || it.checks.length > 7 || !it.checks.every(isStr)) e('checks: 3–7 strings');
    if (it.type === 'essay') {
      if (!(Number.isInteger(it.minutes) && it.minutes > 0)) e('minutes missing');
      if (!Array.isArray(it.words) || it.words.length !== 2 || !(it.words[0] > 0 && it.words[1] > it.words[0])) e('words: [min, max]');
      else { const n = String(it.model).split(/\s+/).filter(Boolean).length; if (n < it.words[0]) e(`model answer has ${n} words, the task asks for ${it.words[0]}`); }
    } else if (!(Number.isInteger(it.seconds) && it.seconds > 0)) e('seconds missing');
  } else e(`unknown item type "${it.type}"`);
  if (it.say != null && !isStr(it.say)) e('say must be a string');
}

const SHAPES = ['building', 'road', 'path', 'water', 'green', 'area'];
export function checkChart(c, e) {
  const num = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  if (['line', 'bar', 'stacked'].includes(c.kind)) {
    if (!Array.isArray(c.x) || c.x.length < 2) e('x: at least two labels');
    if (!Array.isArray(c.series) || !c.series.length || c.series.length > 8) e('series: 1–8');
    for (const s of c.series ?? []) if (!isStr(s.name) || !Array.isArray(s.values) || s.values.length !== c.x?.length || !s.values.every(num)) e(`series ${s.name}: one number ≥ 0 per label`);
    if (!isStr(c.unit)) e('unit missing');
    if (c.kind !== 'line' && c.x?.length * (c.kind === 'bar' ? c.series?.length : 1) > 24) e('too many bars: at most 24');
  } else if (c.kind === 'pie') {
    if (!Array.isArray(c.pies) || !c.pies.length || c.pies.length > 4) e('pies: 1–4');
    for (const p of c.pies ?? []) {
      if (!isStr(p.title) || !Array.isArray(p.slices) || p.slices.length < 2 || p.slices.length > 8 || !p.slices.every((s) => isStr(s.name) && num(s.value))) e('pie: title and 2–8 slices {name, value}');
      else if (c.unit === '%' && Math.abs(p.slices.reduce((n, s) => n + s.value, 0) - 100) > 1) e(`pie «${p.title}» does not add up to 100%`);
    }
  } else if (c.kind === 'process') {
    if (!Array.isArray(c.steps) || c.steps.length < 4 || c.steps.length > 12 || !c.steps.every((s) => isStr(s.name))) e('steps: 4–12 {name, text?}');
  } else if (c.kind === 'map') {
    if (!Array.isArray(c.plans) || !c.plans.length || c.plans.length > 3) e('plans: 1–3');
    for (const p of c.plans ?? []) {
      if (!isStr(p.title) || !num(p.w) || !num(p.h) || !Array.isArray(p.shapes) || !p.shapes.length) { e('plan: title, w, h, shapes'); continue; }
      for (const s of p.shapes) {
        if (!SHAPES.includes(s.kind) || ![s.x, s.y, s.w, s.h].every(num)) e(`shape ${s.name ?? ''}: kind ${SHAPES.join('|')} and x, y, w, h`);
        else if (s.x + s.w > p.w + 0.01 || s.y + s.h > p.h + 0.01) e(`shape ${s.name ?? s.kind} leaves the plan ${p.w}×${p.h}`);
      }
    }
  } else e(`unknown kind ${c.kind}`);
}

function checkGroup(g, e, ids) {
  if (!isStr(g.title)) e('title missing');
  for (const [k, p] of Object.entries(g.passages || {})) {
    if (!isStr(p.text) && !p.table && !p.audio && !p.chart) e(`passage ${k}: text, table, chart or audio needed`);
    [].concat(p.chart ?? []).forEach((c) => checkChart(c, (m) => e(`passage ${k}: chart ${m}`)));
    if (p.source && !(isStr(p.source.title) && /^https:\/\//.test(p.source.url ?? ''))) e(`passage ${k}: source needs title and an https url`);
    if (p.source?.more && !(Array.isArray(p.source.more) && p.source.more.every((l) => isStr(l.title) && /^https:\/\//.test(l.url ?? '')))) e(`passage ${k}: source.more is a list of {title, url}`);
    if (p.audio && (!Array.isArray(p.audio) || !p.audio.length || !p.audio.every((l) => isStr(l.text) && ['f', 'm'].includes(l.voice)))) e(`passage ${k}: audio is a list of {who, voice: f|m, text}`);
    if (p.table && (!Array.isArray(p.table.rows) || !p.table.rows.length)) e(`passage ${k}: empty table`);
  }
  if (g.bank != null && (!Array.isArray(g.bank) || !g.bank.every(isStr))) e('bank: list of words');
  if (!Array.isArray(g.items) || !g.items.length) { e('items missing'); return; }
  g.items.forEach((it, i) => checkItem(it, g.passages, (m) => e(`items[${i}] ${it.id ?? ''}: ${m}`), ids));
}

export function checkExamFile(file) {
  const errors = [];
  const e = (m) => errors.push(m);
  let j;
  try { j = read(file); } catch (err) { return { errors: [`invalid JSON: ${err.message}`], json: null }; }
  const kind = basename(dirname(file));
  const inside = ['topics', 'tests', 'bank'].includes(kind);
  const exam = inside ? basename(dirname(dirname(file))) : kind;
  if (inside) {
    if (j.id !== basename(file, '.json') || !/^[a-z0-9-]+$/.test(j.id)) e('id must equal the file name (a-z, 0-9, -)');
    if (j.exam !== exam) e(`exam must be ${exam}`);
  }
  const ids = new Set();
  const checkSets = () => {
    const sids = new Set();
    if (!Array.isArray(j.sets)) e('sets missing');
    (j.sets || []).forEach((s, i) => {
      if (!isStr(s.id) || sids.has(s.id)) e(`sets[${i}]: id missing or repeated`);
      if (kind === 'bank' && (s.exam !== true || !s.id.startsWith('exam-'))) e(`sets[${i}]: a bank set has "exam": true and an id «exam-…»`);
      sids.add(s.id);
      checkGroup(s, (m) => e(`sets[${i}] ${m}`), ids);
    });
  };
  if (kind === 'bank') checkSets();
  else if (kind === 'topics') {
    for (const f of ['tasks', 'part', 'title', 'summary']) if (!isStr(j[f])) e(`${f} missing`);
    for (const g of j.grammar || []) if (!existsSync(join(CONTENT, 'grammar', `${g}.json`))) e(`unknown grammar lesson ${g}`);
    const tids = new Set();
    if (!Array.isArray(j.theory) || !j.theory.length) e('theory missing');
    (j.theory || []).forEach((t, i) => {
      if (!isStr(t.id) || tids.has(t.id)) e(`theory[${i}]: id missing or repeated`);
      tids.add(t.id);
      if (!isStr(t.title)) e(`theory[${i}]: title missing`);
      if (!KINDS.includes(t.kind)) e(`theory[${i}]: kind must be ${KINDS.join('|')}`);
      checkBlocks(t.blocks, (m) => e(`theory[${i}] ${m}`), 'grammar');
    });
    checkSets();
  } else if (kind === 'tests') {
    if (!isStr(j.title) || !Number.isInteger(j.minutes)) e('title or minutes missing');
    (j.sections || []).forEach((s, i) => checkGroup(s, (m) => e(`sections[${i}] ${m}`), ids));
    if (!j.sections?.length) e('sections missing');
    if (j.scale && !(Array.isArray(j.scale) && j.scale.every((r, i) => r.length === 2 && (!i || (r[0] > j.scale[i - 1][0] && r[1] >= j.scale[i - 1][1]))))) e('scale must grow');
  } else {
    for (const f of ['id', 'title', 'summary']) if (!isStr(j[f])) e(`${f} missing`);
    if (!Array.isArray(j.structure) || !Array.isArray(j.topics) || !Array.isArray(j.tests)) e('structure, topics and tests must be lists');
    if (j.variant && !(Number.isInteger(j.variant.minutes) && Array.isArray(j.variant.scale))) e('variant: minutes and scale');
  }
  const groups = j.sets || j.sections || [];
  return { errors, json: j, items: groups.reduce((n, g) => n + (g.items?.length || 0), 0) };
}

function allFiles() {
  const out = [];
  if (!existsSync(EXAMS_DIR)) return out;
  for (const d of readdirSync(EXAMS_DIR, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const dir = join(EXAMS_DIR, d.name);
    if (existsSync(join(dir, 'exam.json'))) out.push(join(dir, 'exam.json'));
    for (const k of ['topics', 'bank', 'tests']) if (existsSync(join(dir, k))) for (const f of readdirSync(join(dir, k)).sort()) if (f.endsWith('.json')) out.push(join(dir, k, f));
  }
  return out;
}

/** `tw`: tasks of the training with almost the same sentence get one number, so that a round does not hold both (prep/pick.js). */
function markTwins(files) {
  const rows = rowsOf(files), found = findDupes(rows), group = rows.map((_, i) => i);
  const top = (i) => { while (group[i] !== i) i = group[i]; return i; };
  const join2 = (a, b) => { group[top(b)] = top(a); };
  for (const c of found.exact) c.rows.forEach((i) => join2(c.rows[0], i));
  for (const p of [...found.near, ...found.paraphrase]) join2(p.a, p.b);
  const size = new Map(); rows.forEach((_, i) => size.set(top(i), (size.get(top(i)) ?? 0) + 1));
  rows.forEach((r, i) => { if (size.get(top(i)) > 1) r.item.tw = `${rows[top(i)].group}|${rows[top(i)].id}`; });
}

/** Exams whose tasks are marked with skills (web/src/views/exams/prep). */
const WITH_SKILLS = new Set(['ct']);
/** Tasks hidden from learners, for the owner's queue (server/src/routes/exam-bank.js). Not a public file: it holds the keys. */
const QUEUE = join(CONTENT, '..', 'server', 'src', 'data', 'exam-queue.json');

// put(logicalName, json) -> relative hashed path. Returns the index path or null when nothing is published.
export function buildExams(put, log = console.log) {
  const index = [], queue = [];
  for (const file of allFiles().filter((f) => basename(f) === 'exam.json')) {
    const exam = checkExamFile(file);
    if (exam.errors.length) { log(`  exams: skipped ${relative(CONTENT, file)}: ${exam.errors[0]}`); continue; }
    const j = exam.json;
    const review = loadReview(dirname(file)), quality = { auto: 0, model: 0, editor: 0, queue: 0, out: 0 };
    /** The author's file with the decisions of the check; counts of skills go to the index. */
    const edited = (r) => {
      if (!WITH_SKILLS.has(j.id)) return r;
      const { json, hidden } = overlay(r.json, review, skillsOf, log), sk = {};
      for (const it of (json.sections ?? json.sets).flatMap((g) => g.items)) {
        quality[Object.keys(STATUS).find((k) => STATUS[k] === it.st)]++;
        sk[it.sk[0]] = (sk[it.sk[0]] ?? 0) + 1;
      }
      for (const h of hidden) { if (!json.sections) quality[h.st === STATUS.out ? 'out' : 'queue']++; queue.push({ exam: j.id, group: h.group, id: h.id, st: h.entry.st, note: h.entry.note ?? '', flags: h.entry.flags ?? [], solver: h.entry.solver ?? null, item: h.item, passage: h.passage?.text ?? null }); }
      return { ...r, json, items: (json.sections ?? json.sets).reduce((n, g) => n + g.items.length, 0), sk };
    };
    const load = (kind, id) => {
      const f = join(dirname(file), kind, `${id}.json`);
      if (!existsSync(f)) { log(`  exams: ${j.id}/${kind}/${id} is listed but missing`); return null; }
      const r = checkExamFile(f);
      if (r.errors.length) { log(`  exams: skipped ${j.id}/${kind}/${id}: ${r.errors[0]} (+${r.errors.length - 1})`); return null; }
      return r;
    };
    // The bank holds sets that look exactly like the exam; the page of a topic gets them after its own sets.
    // «a5.json» or, when several authors write one topic, «a5--1.json», «a5--2.json»…
    const banks = existsSync(join(dirname(file), 'bank')) ? readdirSync(join(dirname(file), 'bank')).filter((f) => f.endsWith('.json')).map((f) => basename(f, '.json')).sort() : [];
    const withBank = ({ json: t, items }) => banks.filter((id) => id === t.id || id.startsWith(`${t.id}--`)).map((id) => load('bank', id)).filter(Boolean)
      .reduce((all, b) => {
        const have = new Set(all.json.sets.map((s) => s.id));
        const twice = b.json.sets.find((s) => have.has(s.id));
        if (twice) { log(`  exams: skipped ${j.id}/bank/${b.json.id}: the set ${twice.id} exists already`); return all; }
        // Answers and mistakes are kept by the id of the task, so it is unique in the whole topic.
        const items = new Set(all.json.sets.flatMap((x) => x.items.map((i) => i.id)));
        const again = b.json.sets.flatMap((x) => x.items).find((i) => items.has(i.id));
        if (again) throw new Error(`exams: ${j.id}/bank/${b.json.id}: the task id ${again.id} is used in another file of the topic`);
        return { json: { ...all.json, sets: [...all.json.sets, ...b.json.sets] }, items: all.items + b.items };
      }, { json: t, items });
    const loaded = j.topics.map((id) => load('topics', id)).filter(Boolean).map(withBank).map(edited);
    if (WITH_SKILLS.has(j.id)) markTwins(loaded.map((t) => t.json));
    const words = WITH_SKILLS.has(j.id) ? examWords(loaded.map((t) => t.json), dictionary(DATA_DIR)) : null;
    const topics = loaded.map(({ json: t, items, sk }) => ({
      id: t.id, tasks: t.tasks, part: t.part, title: t.title, summary: t.summary, grammar: t.grammar || [], theory: t.theory.length,
      sets: t.sets.map((s) => ({ id: s.id, title: s.title, items: s.items.length, ...(s.exam ? { exam: true } : {}) })), items, ...(sk ? { sk } : {}), file: put(`exams/${j.id}-${t.id}.json`, t),
    }));
    const tests = j.tests.map((id) => load('tests', id)).filter(Boolean).map(edited).map(({ json: t, items }) => ({
      id: t.id, title: t.title, summary: t.summary || '', minutes: t.minutes, items, file: put(`exams/${j.id}-${t.id}.json`, t),
    }));
    index.push({ ...j, topics, tests, ...(WITH_SKILLS.has(j.id) ? { quality } : {}), ...(words ? { words: put(`exams/${j.id}-words.json`, words) } : {}) });
  }
  if (!index.length) return null;
  mkdirSync(dirname(QUEUE), { recursive: true });
  writeFileSync(QUEUE, `${JSON.stringify(queue, null, 1)}\n`);
  log(`  exams: ${index.map((x) => `${x.id} ${x.topics.length} topics, ${x.tests.length} tests, ${[...x.topics, ...x.tests].reduce((n, t) => n + t.items, 0)} items`).join('; ')}`);
  return put('exams/index.json', { exams: index });
}

export function runExamsStandalone(log = console.log) {
  const manifestPath = join(DATA_DIR, 'manifest.json');
  const manifest = read(manifestPath);
  const dir = join(DATA_DIR, 'exams');
  mkdirSync(dir, { recursive: true });
  const written = new Set();
  const idx = buildExams((logical, json) => {
    const body = JSON.stringify(json);
    const rel = logical.replace(/\.json$/, `.${sha(body).slice(0, 10)}.json`);
    writeFileSync(join(DATA_DIR, rel), body);
    written.add(rel);
    return rel;
  }, log);
  if (idx) manifest.files.exams = idx; else delete manifest.files.exams;
  writeFileSync(manifestPath, JSON.stringify(manifest));
  for (const f of readdirSync(dir)) if (!written.has(`exams/${f}`)) unlinkSync(join(dir, f));
}

const groupsOf = (j) => j.sections ?? j.sets ?? [];
/** The questions of a file without the key, for an independent solver. */
export function blind(file) {
  const out = [];
  for (const [gi, g] of groupsOf(read(file)).entries()) {
    out.push(`\n# ${gi + 1}. ${g.title}`, g.instruction ?? '', g.bank ? `Words: ${g.bank.join(', ')}` : '');
    for (const [k, p] of Object.entries(g.passages ?? {})) {
      out.push(`\n[${k}] ${p.title ?? ''}`, p.text ?? '', p.table ? JSON.stringify(p.table) : '', p.chart ? JSON.stringify(p.chart) : '', ...(p.audio ?? []).map((l) => `${l.who ?? l.voice}: ${l.text}`));
    }
    for (const it of g.items) {
      out.push(`${it.id}${it.passage ? ` [${it.passage}]` : ''} ${it.q ?? ''}${it.say ? ` | says: ${it.say}` : ''}${it.base ? ` (${it.base})` : ''}`);
      (it.options ?? []).forEach((o, i) => out.push(`   ${'ABCDE'[i]}) ${o}`));
      if (it.type === 'error') out.push(`   ${it.parts.map((x, i) => `[${i + 1}] ${x}`).join(' ')}`);
    }
  }
  return out.filter((x) => x !== '').join('\n');
}
/** `solved`: { answers: { "<id>": "B" | "2" | ["word"] } } against the key. */
export function compare(file, solvedFile) {
  const said = read(solvedFile).answers ?? {}; const out = []; let same = 0; let total = 0;
  const flat = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/[.]$/, '');
  for (const it of groupsOf(read(file)).flatMap((g) => g.items)) {
    if (!['choice', 'write', 'error'].includes(it.type)) continue;
    total += 1;
    const key = it.type === 'choice' ? ['ABCDE'[it.answer]] : it.type === 'error' ? [String(it.answer + 1)] : it.answers;
    const got = [].concat(said[it.id] ?? []).map(flat);
    if (got.length && got.every((x) => key.some((k) => flat(k) === x))) same += 1; else out.push(`${it.id} solver: ${JSON.stringify(said[it.id] ?? null)} · key: ${JSON.stringify(key)} · ${it.why}`);
  }
  return `${same} of ${total} agree\n${out.join('\n')}`;
}

if (process.argv[1]?.endsWith('exams.js')) {
  if (process.argv[2] === 'blind') console.log(blind(process.argv[3]));
  else if (process.argv[2] === 'compare') console.log(compare(process.argv[3], process.argv[4]));
  else
  if (process.argv[2] === 'check') {
    let bad = 0;
    for (const f of process.argv.length > 3 ? process.argv.slice(3) : allFiles()) {
      const { errors, items } = checkExamFile(f);
      if (errors.length) { bad++; console.log(`✗ ${f}\n   ${errors.slice(0, 40).join('\n   ')}`); } else console.log(`✓ ${f}${items ? ` (${items} items)` : ''}`);
    }
    process.exitCode = bad ? 1 : 0;
  } else runExamsStandalone();
}
