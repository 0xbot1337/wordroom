// Reading library (content/reading/README.md): validates content/reading/*.json and publishes one hashed file per level
// + an index referenced by manifest.files.reading. `check [file…]` only validates, `blind`/`compare` serve an
// independent solver; without arguments it publishes.
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR } from './sources.js';
import { sha } from './lib/util.js';

const CONTENT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'content');
export const READING_DIR = join(CONTENT, 'reading');
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const TOPICS = ['daily-life', 'people', 'travel', 'food', 'health', 'work', 'school', 'home', 'nature', 'science', 'technology', 'history', 'art', 'society', 'money'];
const TEXT_KINDS = ['story', 'article', 'letter', 'diary', 'dialogue', 'review', 'notice', 'essay'];
const LENGTH = { A1: [90, 160], A2: [150, 240], B1: [250, 360], B2: [360, 500], C1: [480, 680], C2: [550, 800] };
const QUESTIONS = { A1: 5, A2: 5, B1: 6, B2: 6, C1: 7, C2: 7 };
const ABOVE = { A1: 0.04, A2: 0.04, B1: 0.06, B2: 0.06 };
const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const read = (f) => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const tokens = (s) => s.replace(/[’‘]/g, "'").match(/[A-Za-z]+(?:'[A-Za-z]+)*(?:-[A-Za-z]+)*/g) ?? [];

let book = null;
/** word → level of the easiest entry, through the forms of the dictionary; and the set of headwords. */
function dictionary() {
  if (book) return book;
  const { files } = read(join(DATA_DIR, 'manifest.json'));
  const { rows } = read(join(DATA_DIR, files.search));
  const forms = read(join(DATA_DIR, files.forms));
  const level = new Map(); const heads = new Set();
  const easier = (w, l) => { const i = LEVELS.indexOf(l); if (i >= 0 && !(level.get(w) <= i)) level.set(w, i); };
  for (const [, en, , l] of rows) { heads.add(en.toLowerCase()); easier(en.toLowerCase(), l); }
  for (const [form, id] of Object.entries(forms)) for (const x of [].concat(id)) easier(form.toLowerCase(), String(x).split(':')[0]);
  book = { level, heads };
  return book;
}
const ENDINGS = [[/'s$/, ''], [/s'$/, 's'], [/n't$/, ''], [/'(?:ll|re|ve|d|m)$/, ''], [/ies$/, 'y'], [/es$/, ''], [/s$/, ''], [/ied$/, 'y'], [/ed$/, ''], [/ed$/, 'e'], [/ing$/, ''], [/ing$/, 'e'], [/(.)\1ed$/, '$1'], [/(.)\1ing$/, '$1'], [/er$/, ''], [/est$/, ''], [/er$/, 'e'], [/est$/, 'e'], [/ier$/, 'y'], [/iest$/, 'y'], [/ly$/, '']];
function levelOf(word) {
  const { level } = dictionary(); const w = word.toLowerCase(); let best = level.get(w) ?? 9;
  for (const [end, to] of ENDINGS) if (end.test(w)) best = Math.min(best, level.get(w.replace(end, to)) ?? 9);
  if (best === 9 && w.includes('-')) best = Math.max(...w.split('-').map(levelOf));
  return best;
}
/** Words harder than the level of the text, without proper names: { share, words }. */
export function above(t) {
  const max = LEVELS.indexOf(t.level); const hard = new Map(); let n = 0;
  const lower = new Set(t.paragraphs.flatMap(tokens).filter((w) => /^[a-z]/.test(w)));
  for (const p of t.paragraphs) for (const w of tokens(p)) {
    n += 1;
    if (/^[A-Z]/.test(w) && !lower.has(w.toLowerCase())) continue; // a name or the first word of a sentence
    if (levelOf(w) > max) hard.set(w.toLowerCase(), (hard.get(w.toLowerCase()) ?? 0) + 1);
  }
  return { share: [...hard.values()].reduce((a, b) => a + b, 0) / n, words: [...hard.keys()] };
}

export function checkText(t) {
  const errors = []; const e = (m) => errors.push(`${t?.id ?? '?'}: ${m}`);
  if (!LEVELS.includes(t.level)) { e(`level ${t.level}`); return errors; }
  if (!new RegExp(`^${t.level.toLowerCase()}-[a-z0-9-]+$`).test(t.id ?? '')) e('id: «<level>-<slug>»');
  if (!TOPICS.includes(t.topic)) e(`topic ${t.topic}`);
  if (!TEXT_KINDS.includes(t.kind)) e(`kind ${t.kind}`);
  if (!isStr(t.title) || /[а-яё]/i.test(t.title)) e('title: English');
  if (!isStr(t.about) || !/[а-яё]/i.test(t.about) || t.about.length > 110) e('about: Russian, up to 110 characters');
  if (!Array.isArray(t.paragraphs) || t.paragraphs.length < 2 || !t.paragraphs.every(isStr)) { e('paragraphs'); return errors; }
  if (t.paragraphs.some((p) => /[а-яё]|\*\*|[<>]|"/i.test(p))) e('paragraphs: plain English, curly quotes “ ”');
  const n = t.paragraphs.flatMap(tokens).length; const [min, max] = LENGTH[t.level];
  if (n < min || n > max) e(`${n} words, expected ${min}–${max}`);
  if (t.source && (!isStr(t.source.name) || !/^https:\/\//.test(t.source.url ?? ''))) e('source: name and https url');
  if (t.kind === 'article' && !t.source) e('an article needs a source');
  if (t.kind === 'dialogue' && t.paragraphs.some((p) => !/^[A-Z][\w .]{0,24}: \S/.test(p))) e('dialogue: every paragraph is «Name: …»');
  const qs = t.questions ?? [];
  if (qs.length !== QUESTIONS[t.level]) e(`${qs.length} questions, expected ${QUESTIONS[t.level]}`);
  const at = [];
  qs.forEach((q, i) => {
    const m = (x) => e(`question ${i + 1}: ${x}`);
    if (q.id !== String(i + 1)) m('id is its number as text');
    if (!isStr(q.q) || /[а-яё]/i.test(q.q)) m('q: English');
    if (!Array.isArray(q.choices) || q.choices.length < 3 || q.choices.length > 4 || !q.choices.every(isStr) || new Set(q.choices.map((c) => c.trim().toLowerCase())).size !== q.choices.length) m('three or four different choices');
    if (!Number.isInteger(q.correct) || !q.choices?.[q.correct]) { m('correct'); return; }
    at.push(q.correct);
    if (!isStr(q.explain) || !/[а-яё]/i.test(q.explain) || q.explain.length > 320) m('explain: Russian, up to 320 characters');
    const none = /^not given$/i.test(q.choices[q.correct]);
    if (none !== (q.evidence == null)) m('evidence is null only for «Not given»');
    if (q.evidence != null && !t.paragraphs.some((p) => p.includes(q.evidence))) m('evidence is not in one paragraph word for word');
    if (q.evidence != null && tokens(q.evidence).length < 3) m('evidence: at least three words');
    const len = q.choices.map((c) => c.length); const right = len[q.correct]; const rest = len.filter((_, k) => k !== q.correct);
    if (right > 30 && right > 1.7 * Math.max(...rest)) m('the right choice is much longer than the others');
  });
  if (new Set(at).size < 3) e('the right answers use fewer than three positions');
  if (at.some((_, i) => i > 1 && at[i] === at[i - 1] && at[i] === at[i - 2])) e('three right answers in a row in one position');
  const { heads } = dictionary(); const text = t.paragraphs.join(' ').toLowerCase();
  if (!Array.isArray(t.words) || t.words.length < 8 || t.words.length > 12) e('words: 8–12');
  for (const w of t.words ?? []) {
    if (!heads.has(String(w).toLowerCase())) e(`vocabulary: «${w}» is not in the dictionary`);
    else if (!text.includes(String(w).toLowerCase().slice(0, Math.max(3, w.length - 2)))) e(`words: «${w}» is not in the text`);
  }
  const hard = above(t);
  if (hard.share > (ABOVE[t.level] ?? 1)) e(`vocabulary: ${(hard.share * 100).toFixed(1)} % of the words are above ${t.level}: ${hard.words.join(', ')}`);
  return errors;
}

const allFiles = () => (existsSync(READING_DIR) ? readdirSync(READING_DIR).filter((f) => f.endsWith('.json')).sort().map((f) => join(READING_DIR, f)) : []);
/** Errors of the files together: [{ file, errors, texts }]. */
export function checkFiles(files = allFiles()) {
  const ids = new Set(); const titles = new Set();
  return files.map((file) => {
    const errors = []; let texts = [];
    try { texts = read(file); } catch (err) { return { file, errors: [err.message], texts: [] }; }
    if (!Array.isArray(texts)) return { file, errors: ['an array of texts'], texts: [] };
    for (const t of texts) {
      errors.push(...checkText(t));
      if (ids.has(t.id)) errors.push(`${t.id}: the id is used twice`); ids.add(t.id);
      const name = String(t.title).toLowerCase(); if (titles.has(name)) errors.push(`${t.id}: the title is used twice`); titles.add(name);
    }
    return { file, errors, texts };
  });
}

/** put(logicalName, json) → hashed path. The index has what the list needs, the texts come by level. */
export function buildReading(put, log = console.log) {
  const texts = [];
  for (const r of checkFiles()) {
    // The dictionary may have moved a word to another level since the text was checked: said, but no reason to stop a build.
    const [soft, hard] = [true, false].map((v) => r.errors.filter((x) => x.includes(': vocabulary: ') === v));
    if (hard.length) throw new Error(`reading: ${relative(CONTENT, r.file)}: ${hard[0]} (+${hard.length - 1})`);
    for (const x of soft) log(`  reading: ${x}`);
    texts.push(...r.texts);
  }
  if (!texts.length) return null;
  const files = {}; const index = [];
  for (const level of LEVELS) {
    const own = texts.filter((t) => t.level === level);
    if (!own.length) continue;
    files[level] = put(`reading/${level}.json`, own);
    for (const t of own) index.push({ id: t.id, level, topic: t.topic, kind: t.kind, title: t.title, about: t.about, words: t.paragraphs.flatMap(tokens).length, questions: t.questions.length });
  }
  log(`  reading: ${LEVELS.map((l) => `${l} ${index.filter((t) => t.level === l).length}`).join(', ')} texts`);
  return put('reading/index.json', { files, texts: index });
}

export function runReadingStandalone(log = console.log) {
  const manifestPath = join(DATA_DIR, 'manifest.json'); const manifest = read(manifestPath);
  const dir = join(DATA_DIR, 'reading'); mkdirSync(dir, { recursive: true });
  const written = new Set();
  const idx = buildReading((logical, json) => {
    const body = JSON.stringify(json); const rel = logical.replace(/\.json$/, `.${sha(body).slice(0, 10)}.json`);
    writeFileSync(join(DATA_DIR, rel), body); written.add(rel);
    return rel;
  }, log);
  if (idx) manifest.files.reading = idx; else delete manifest.files.reading;
  writeFileSync(manifestPath, JSON.stringify(manifest));
  for (const f of readdirSync(dir)) if (!written.has(`reading/${f}`)) unlinkSync(join(dir, f));
}

const letters = 'ABCD';
export const blind = (file) => read(file).map((t) => [`\n# ${t.id} — ${t.title} (${t.level})`, ...t.paragraphs, '', ...t.questions.flatMap((q) => [`${t.id}/${q.id} ${q.q}`, ...q.choices.map((c, i) => `   ${letters[i]}) ${c}`)])].join('\n')).join('\n');
/** `solved`: { answers: { "<text id>/<question id>": "B" } } */
export function compare(file, solvedFile) {
  const said = read(solvedFile).answers ?? {}; const out = []; let same = 0; let total = 0;
  for (const t of read(file)) for (const q of t.questions) {
    total += 1; const got = said[`${t.id}/${q.id}`];
    if (got === letters[q.correct]) same += 1; else out.push(`${t.id}/${q.id} solver: ${got ?? '—'} · key: ${letters[q.correct]} · ${q.q}`);
  }
  return `${same} of ${total} agree\n${out.join('\n')}`;
}

if (process.argv[1]?.endsWith('reading.js')) {
  const [, , cmd, ...rest] = process.argv;
  if (cmd === 'blind') console.log(blind(rest[0]));
  else if (cmd === 'compare') console.log(compare(rest[0], rest[1]));
  else if (cmd === 'check') {
    let bad = 0;
    for (const { file, errors, texts } of checkFiles(rest.length ? rest : undefined)) {
      if (errors.length) { bad += 1; console.log(`✗ ${file}\n   ${errors.join('\n   ')}`); } else console.log(`✓ ${file} (${texts.length} texts)`);
      for (const t of texts) if (LENGTH[t.level] && Array.isArray(t.paragraphs)) { const h = above(t); console.log(`   ${t.id}: ${t.paragraphs.flatMap(tokens).length} words, ${(h.share * 100).toFixed(1)} % above ${t.level}${h.words.length ? `: ${h.words.join(', ')}` : ''}`); }
    }
    process.exitCode = bad ? 1 : 0;
  } else runReadingStandalone();
}
