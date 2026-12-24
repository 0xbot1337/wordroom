// Validates lesson JSON in content/ against spec/v3-plan.md §2.
// Usage: node pipeline/src/content-check.js <file.json> [...]   (or a directory: every *.json in it)
// Kind comes from the parent folder: grammar | speaking | practice. Exit code 1 on any error.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const BLOCKS = {
  p: (b, e) => str(b.text, e, 'text'),
  list: (b, e) => arr(b.items, e, 'items', (x, ee) => str(x, ee)),
  usage: (b, e) => arr(b.items, e, 'items', (x, ee) => {
    str(x.title, ee, 'title');
    opt(x.text, ee, 'text');
    if (x.examples != null) arr(x.examples, ee, 'examples', example);
  }),
  forms: (b, e) => arr(b.items, e, 'items', (x, ee) => {
    str(x.label, ee, 'label');
    if (x.lines != null) arr(x.lines, ee, 'lines', (l, e3) => str(l, e3));
    if (x.examples != null) arr(x.examples, ee, 'examples', example);
  }),
  examples: (b, e) => arr(b.items, e, 'items', example),
  table: (b, e) => {
    if (b.head != null) arr(b.head, e, 'head', (x, ee) => str(x, ee, '', true));
    arr(b.rows, e, 'rows', (r, ee) => arr(r, ee, '', (c, e3) => str(c, e3, '', true)));
  },
  compare: (b, e) => arr(b.columns, e, 'columns', (c, ee) => {
    str(c.title, ee, 'title');
    arr(c.items, ee, 'items', (x, e3) => str(x, e3));
  }),
  note: (b, e) => {
    if (b.tone && !['info', 'warn', 'tip'].includes(b.tone)) e('tone must be info|warn|tip');
    if (!b.text && !b.items) e('note needs text or items');
    opt(b.text, e, 'text');
    if (b.items != null) arr(b.items, e, 'items', (x, ee) => str(x, ee));
  },
  timeline: (b, e) => arr(b.points, e, 'points', (x, ee) => { str(x.title ?? x.label, ee, 'title'); }),
  quiz: (b, e) => arr(b.items, e, 'items', (x, ee) => {
    str(x.q, ee, 'q');
    arr(x.options, ee, 'options', (o, e3) => str(o, e3));
    if (!Number.isInteger(x.answer) || x.answer < 0 || x.answer >= (x.options?.length ?? 0)) ee('answer must index options');
  }),
  questions: (b, e) => arr(b.groups, e, 'groups', (g, ee) => {
    opt(g.level, ee, 'level');
    arr(g.items, ee, 'items', (x, e3) => str(x, e3));
  }),
  vocab: (b, e) => arr(b.items, e, 'items', (x, ee) => { str(x.en, ee, 'en'); str(x.ru, ee, 'ru'); opt(x.ex, ee, 'ex'); }),
  phrases: (b, e) => arr(b.items, e, 'items', (x, ee) => { str(x.en, ee, 'en'); opt(x.ru, ee, 'ru'); }),
  dialogue: (b, e) => arr(b.lines, e, 'lines', (x, ee) => { opt(x.who, ee, 'who'); str(x.en, ee, 'en'); opt(x.ru, ee, 'ru'); }),
  task: (b, e) => { str(b.title, e, 'title'); if (!b.text && !b.roles) e('task needs text or roles'); },
};
const SPEAKING_ONLY = new Set(['questions', 'vocab', 'phrases', 'dialogue', 'task']);
const GROUPS = ['Времена', 'Глагол', 'Существительное и определители', 'Прилагательное и наречие', 'Предложение',
  'Словообразование и произношение', 'Повторение'];
const KINDS = new Set(['items', 'text', 'choice']);

function example(x, e) {
  if (typeof x === 'string') return str(x, e);
  str(x.en, e, 'en');
  opt(x.ru, e, 'ru');
}
function str(v, e, name = '', allowEmpty = false) {
  if (typeof v !== 'string' || (!allowEmpty && !v.trim())) e(`${name || 'value'} must be a non-empty string`);
}
function opt(v, e, name) {
  if (v != null && typeof v !== 'string') e(`${name} must be a string`);
}
function arr(v, e, name, each) {
  if (!Array.isArray(v) || v.length === 0) { e(`${name || 'value'} must be a non-empty array`); return; }
  v.forEach((x, i) => each(x, (msg) => e(`${name}[${i}].${msg}`)));
}

export function checkBlocks(blocks, e, kind) {
  arr(blocks, e, 'blocks', (b, ee) => {
    if (!b || typeof b !== 'object') { ee('block must be an object'); return; }
    const fn = BLOCKS[b.t];
    if (!fn) { ee(`unknown block type "${b.t}"`); return; }
    if (kind === 'grammar' && SPEAKING_ONLY.has(b.t) && b.t !== 'phrases' && b.t !== 'dialogue') ee(`block "${b.t}" is for speaking topics`);
    fn(b, ee);
  });
}

function checkLesson(j, e, kind, file) {
  str(j.id, e, 'id');
  if (j.id && !/^\d\d-[a-z0-9-]+$/.test(j.id)) e('id must look like "01-simple-tenses"');
  if (j.id && basename(file, '.json') !== j.id) e(`file name must be ${j.id}.json`);
  if (!Number.isInteger(j.n)) e('n must be an integer');
  str(j.title, e, 'title');
  opt(j.subtitle, e, 'subtitle');
  str(j.levels, e, 'levels');
  str(j.summary, e, 'summary');
  if (kind === 'grammar' && !GROUPS.includes(j.group)) e(`group must be one of: ${GROUPS.join(', ')}`);
  arr(j.sections, e, 'sections', (s, ee) => { str(s.title, ee, 'title'); checkBlocks(s.blocks, ee, kind); });
}

function checkPractice(j, e, file) {
  str(j.id, e, 'id');
  if (j.id && basename(file, '.json') !== j.id) e(`file name must be ${j.id}.json`);
  if (j.sections) { // teaching-order document
    str(j.title, e, 'title');
    arr(j.sections, e, 'sections', (s, ee) => { str(s.title, ee, 'title'); checkBlocks(s.blocks, ee, 'grammar'); });
    return;
  }
  str(j.lesson, e, 'lesson');
  if (!Number.isInteger(j.n)) e('n must be an integer');
  str(j.title, e, 'title');
  const ids = new Set();
  let total = 0;
  arr(j.parts, e, 'parts', (p, ee) => {
    str(p.title, ee, 'title');
    arr(p.exercises, ee, 'exercises', (x, e3) => {
      str(x.id, e3, 'id');
      if (ids.has(x.id)) e3(`duplicate exercise id ${x.id}`);
      ids.add(x.id);
      if (!Number.isInteger(x.n)) e3('n must be an integer');
      str(x.title, e3, 'title');
      str(x.level, e3, 'level');
      str(x.instruction, e3, 'instruction');
      if (!KINDS.has(x.kind)) e3('kind must be items|text|choice');
      if (x.kind === 'text') str(x.text, e3, 'text');
      arr(x.items, e3, 'items', (it, e4) => {
        total++;
        if (!Number.isInteger(it.n)) e4('n must be an integer');
        if (x.kind !== 'text') str(it.q, e4, 'q');
        if (x.kind === 'choice') arr(it.options, e4, 'options', (o, e5) => str(o, e5));
        if (!x.selfCheck) arr(it.answers, e4, 'answers', (a, e5) => str(a, e5));
        else if (it.answers != null && !Array.isArray(it.answers)) e4('answers must be an array');
        opt(it.note ?? undefined, e4, 'note');
      });
    });
  });
  return total;
}

export function files(args) {
  const out = [];
  for (const a of args) {
    if (statSync(a).isDirectory()) for (const f of readdirSync(a)) { if (f.endsWith('.json')) out.push(join(a, f)); }
    else out.push(a);
  }
  return out;
}

// -> { kind, errors: [string], json, extra } for one content file (kind from the parent folder)
export function checkContentFile(file) {
  const kind = basename(dirname(file));
  const errors = [];
  const e = (msg) => errors.push(msg);
  let j;
  try { j = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (err) { errors.push(`invalid JSON: ${err.message}`); }
  let extra = '';
  let tasks = 0;
  if (j) {
    if (kind === 'practice') { tasks = checkPractice(j, e, file) ?? 0; extra = ` (${tasks} tasks)`; }
    else if (kind === 'grammar' || kind === 'speaking') {
      checkLesson(j, e, kind, file);
      extra = ` (${j.sections?.length ?? 0} sections, ${j.sections?.reduce((n, s) => n + (s.blocks?.length ?? 0), 0) ?? 0} blocks)`;
    } else errors.push('file must be in content/grammar, content/speaking or content/practice');
  }
  return { kind, errors, json: j, extra, tasks };
}

if (process.argv[1]?.endsWith('content-check.js')) {
  let failed = 0;
  for (const file of files(process.argv.slice(2))) {
    const { errors, extra } = checkContentFile(file);
    if (errors.length) {
      failed++;
      console.log(`✗ ${file}`);
      for (const m of errors.slice(0, 40)) console.log(`   ${m}`);
      if (errors.length > 40) console.log(`   … ${errors.length - 40} more`);
    } else console.log(`✓ ${file}${extra}`);
  }
  process.exit(failed ? 1 : 0);
}
