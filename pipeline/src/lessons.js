// Lessons (spec/v3-plan.md §1.7): validates content/** with the content-check rules and writes
// web/public/data/lessons/… (hashed files) plus the index referenced by manifest.files.lessons.
// Used by the build (via writeData) and standalone: `node src/lessons.js` / `npm run lessons -w pipeline`.
// Invalid files are skipped with a warning; whatever valid files exist are published.
import { buildRoute } from './lib/grammar-route.js';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, dirname, relative, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR } from './sources.js';
import { sha } from './lib/util.js';
import { checkContentFile } from './content-check.js';

export const CONTENT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'content');
const ORDER_FILE = '40-teaching-order.json';

function readKind(kind, log) {
  const dir = join(CONTENT_DIR, kind);
  const out = [];
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const path = join(dir, f);
    const r = checkContentFile(path);
    if (r.errors.length) { log(`  lessons: skipped content/${kind}/${f}: ${r.errors[0]}${r.errors.length > 1 ? ` (+${r.errors.length - 1} more)` : ''}`); continue; }
    out.push({ file: f, json: r.json, tasks: r.tasks });
  }
  return out;
}

const countExercises = (j) => (j.parts || []).reduce((n, p) => n + (p.exercises?.length || 0), 0);

// put(logicalName, json) -> relative hashed path (as in writeData). Returns the index path or null (nothing to publish).
export function buildLessons(put, log = console.log) {
  const grammar = readKind('grammar', log).sort((a, b) => a.json.n - b.json.n || (a.file < b.file ? -1 : 1));
  const speaking = readKind('speaking', log).sort((a, b) => a.json.n - b.json.n || (a.file < b.file ? -1 : 1));
  const practiceAll = readKind('practice', log);
  const orderDoc = practiceAll.find((p) => p.file === ORDER_FILE)?.json || null;
  const practice = practiceAll.filter((p) => p.file !== ORDER_FILE && p.json.parts);
  if (!grammar.length && !speaking.length && !practice.length && !orderDoc) { log('  lessons: no valid content files, nothing published'); return null; }
  const practiceFile = new Map();
  for (const p of practice) if (grammar.some((g) => g.json.id === p.json.lesson)) practiceFile.set(p.json.lesson, { path: put(`lessons/practice-${p.json.id}.json`, p.json), n: countExercises(p.json) });
  const gIndex = grammar.map((g) => {
    const j = g.json;
    const pr = practiceFile.get(j.id) || null;
    return {
      id: j.id, n: j.n, title: j.title, subtitle: j.subtitle || '', levels: j.levels, group: j.group, summary: j.summary,
      file: put(`lessons/grammar-${j.id}.json`, j), practice: pr ? pr.path : null, exercises: pr ? pr.n : 0,
    };
  });
  const sIndex = speaking.map((s) => {
    const j = s.json;
    return { id: j.id, n: j.n, title: j.title, subtitle: j.subtitle || '', levels: j.levels, summary: j.summary, file: put(`lessons/speaking-${j.id}.json`, j) };
  });
  for (const p of practice) if (!grammar.some((g) => g.json.id === p.json.lesson)) log(`  lessons: practice ${p.json.id} has no grammar lesson "${p.json.lesson}" (skipped, not published)`);
  const route = buildRoute(gIndex, new Map(practice.map((p) => [p.json.lesson, p.json])), orderDoc);
  const index = { grammar: gIndex, speaking: sIndex, order: orderDoc, route };
  const rel = put('lessons/index.json', index);
  log(`  lessons: ${gIndex.length} grammar (${gIndex.filter((g) => g.practice).length} with practice), ${sIndex.length} speaking, order ${orderDoc ? 'yes' : 'no'}, route of ${route.length} steps`);
  return rel;
}

// Standalone: rewrite data/lessons/* and manifest.files.lessons without a full build.
export function runLessonsStandalone(log = console.log) {
  const manifestPath = join(DATA_DIR, 'manifest.json');
  if (!existsSync(manifestPath)) throw new Error('web/public/data/manifest.json not found: run the build first');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  mkdirSync(join(DATA_DIR, 'lessons'), { recursive: true });
  const written = new Set();
  const put = (logical, json) => {
    const body = JSON.stringify(json);
    const rel = logical.replace(/\.json$/, `.${sha(body).slice(0, 10)}.json`);
    writeFileSync(join(DATA_DIR, rel), body);
    written.add(rel);
    return rel;
  };
  const idx = buildLessons(put, log);
  if (idx) manifest.files.lessons = idx; else delete manifest.files.lessons;
  writeFileSync(manifestPath, JSON.stringify(manifest));
  let removed = 0;
  const dir = join(DATA_DIR, 'lessons');
  for (const f of readdirSync(dir)) {
    const rel = relative(DATA_DIR, join(dir, f)).replace(/\\/g, '/');
    if (/\.[0-9a-f]{10}\.json$/.test(f) && !written.has(rel)) { unlinkSync(join(dir, f)); removed++; }
  }
  log(`  lessons: manifest updated, ${written.size} files written, ${removed} stale removed`);
}

if (process.argv[1]?.endsWith('lessons.js')) {
  try { runLessonsStandalone(); } catch (e) { console.error(e.message); process.exit(1); }
}
