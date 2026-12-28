// Writes the data contract (ARCHITECTURE.md §2) into web/public/data with content-hashed names.
import { mkdirSync, writeFileSync, readdirSync, statSync, unlinkSync, rmdirSync, createWriteStream } from 'node:fs';
import { join, relative } from 'node:path';
import { DATA_DIR, OUT_DIR } from '../sources.js';
import { LEVELS, LEVEL_NAMES, CHUNK_SIZE, sha } from './util.js';
import { FINE_LEVELS } from './fine.js';

import { LEXFILE_RU } from './oewn.js';

const TOPICS = [...new Set(Object.values(LEXFILE_RU))];
const HASHED = /\.[0-9a-f]{10}\.json$/;

export function orderLevel(list) {
  const key = (e) => (e.rank == null ? 1e9 : e.rank);
  const listed = list.filter((e) => e.lsrc !== 'freq').sort((a, b) => key(a) - key(b) || a.order - b.order);
  const est = list.filter((e) => e.lsrc === 'freq').sort((a, b) => key(a) - key(b) || a.order - b.order);
  return [...listed, ...est];
}

export function levelRow(e) {
  const r = { id: e.id, en: e.en, pos: e.pos, ru: e.ru, ipa: e.ipa || '', rank: e.rank ?? null, lsrc: e.lsrc };
  if (e.fine) { r.fine = e.fine; r.d = e.d; }
  if (e.topic) r.topic = e.topic;
  const cl = TOPICS.indexOf(e.cluster);
  if (cl >= 0) r.cl = cl; // topic: the wrong options of a task come from the same one
  if (e.audio) r.audio = e.audio;
  if (e.ex) r.ex = e.ex;
  if (e.exRu) r.exRu = e.exRu;
  if (e.variants?.length) r.variants = e.variants;
  return r;
}

// Assigns e.ix (position in its level) and returns {byLevel: {L: [entries]}}.
export function layoutLevels(entries) {
  const byLevel = Object.fromEntries(LEVELS.map((l) => [l, []]));
  for (const e of entries) byLevel[e.level].push(e);
  for (const l of LEVELS) {
    byLevel[l] = orderLevel(byLevel[l]);
    byLevel[l].forEach((e, i) => { e.ix = i; });
  }
  return byLevel;
}

export function writeData({ byLevel, graph, phrasal, images, audio, placement, sources, counts: extraCounts, extra = {}, lessons = null, exams = null, reading = null, prepositions = null }) {
  mkdirSync(join(DATA_DIR, 'levels'), { recursive: true });
  mkdirSync(join(DATA_DIR, 'details'), { recursive: true });
  mkdirSync(join(DATA_DIR, 'lessons'), { recursive: true });
  mkdirSync(join(DATA_DIR, 'exams'), { recursive: true });
  mkdirSync(join(DATA_DIR, 'reading'), { recursive: true });
  const written = new Set();
  const sizes = {};
  const put = (logical, json) => {
    const body = JSON.stringify(json);
    const h = sha(body).slice(0, 10);
    const rel = logical.replace(/\.json$/, `.${h}.json`);
    writeFileSync(join(DATA_DIR, rel), body);
    written.add(rel);
    sizes[rel] = Buffer.byteLength(body);
    return rel;
  };

  const files = { levels: {}, details: {} };
  const searchRows = [];
  const counts = {};
  const fineCounts = {};
  let total = 0, listed = 0, estimated = 0;
  for (const l of LEVELS) {
    const words = byLevel[l];
    files.levels[l] = put(`levels/${l}.json`, { level: l, words: words.map(levelRow) });
    files.details[l] = [];
    for (let c = 0; c * CHUNK_SIZE < words.length; c++) {
      const chunk = {};
      for (const e of words.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE)) chunk[e.id] = e.details || {};
      files.details[l].push(put(`details/${l}-${c}.json`, chunk));
    }
    counts[l] = words.length;
    total += words.length;
    for (const e of words) {
      if (e.lsrc === 'freq') estimated++; else listed++;
      searchRows.push(e.fine ? [e.id, e.en, e.ru, l, e.pos, e.ix, e.lsrc, e.fine, e.d] : [e.id, e.en, e.ru, l, e.pos, e.ix, e.lsrc]);
      if (e.fine) fineCounts[e.fine] = (fineCounts[e.fine] || 0) + 1;
    }
  }
  const hasFine = searchRows.length > 0 && searchRows[0].length === 9;
  files.search = put('search.json', { fields: ['id', 'en', 'ru', 'level', 'pos', 'ix', 'lsrc', ...(hasFine ? ['fine', 'd'] : [])], rows: searchRows });
  files.graph = put('graph.json', graph);
  files.phrasal = put('phrasal.json', phrasal);
  files.images = put('images.json', images);
  files.audio = put('audio.json', audio);
  files.placement = put('placement.json', placement);
  // v3 lazy files: only keys whose data exist go into the manifest (the UI hides a feature whose key is missing)
  for (const k of ['colloc', 'rel', 'forms', 'gloss', 'extra']) if (extra[k]) files[k] = put(`${k}.json`, extra[k]);
  if (lessons) { const idx = lessons(put); if (idx) files.lessons = idx; }
  if (exams) { const idx = exams(put); if (idx) files.exams = idx; }
  if (reading) { const idx = reading(put); if (idx) files.reading = idx; }
  if (prepositions?.length) files.prepositions = put('prepositions.json', { words: prepositions });

  Object.assign(counts, { total, listed, estimated }, extraCounts, hasFine ? { fine: Object.fromEntries(FINE_LEVELS.map((f) => [f, fineCounts[f] || 0])) } : {}, {
    graphNodes: graph.nodes.length, graphEdges: graph.edges.length,
  });
  const manifest = {
    version: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    levels: LEVELS,
    levelNames: LEVEL_NAMES,
    counts,
    chunkSize: CHUNK_SIZE,
    files,
    sources: sources.map(({ id, name, url, license, usedFor }) => ({ id, name, url, license, usedFor })),
  };
  writeFileSync(join(DATA_DIR, 'manifest.json'), JSON.stringify(manifest));

  // delete stale hashed files from previous builds
  const removed = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) { walk(p); continue; }
      const rel = relative(DATA_DIR, p).replace(/\\/g, '/');
      if (HASHED.test(rel) && !written.has(rel)) { unlinkSync(p); removed.push(rel); }
    }
  };
  walk(DATA_DIR);
  return { manifest, sizes, removed };
}

export async function writeSeed(byLevel) {
  mkdirSync(OUT_DIR, { recursive: true });
  const path = join(OUT_DIR, 'words.ndjson');
  const ws = createWriteStream(path);
  let n = 0;
  for (const l of LEVELS) {
    for (const e of byLevel[l]) {
      const row = { ...levelRow(e), level: l, details: e.details || {} };
      if (!ws.write(JSON.stringify(row) + '\n')) await new Promise((r) => ws.once('drain', r));
      n++;
    }
  }
  await new Promise((r) => ws.end(r));
  return { path, n };
}
