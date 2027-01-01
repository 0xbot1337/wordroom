// Manifest-driven loaders for web/public/data (ARCHITECTURE §2).
// Every file is fetched once: results are cached in memory and concurrent requests share
// one in-flight promise. Physical (hashed) names come from data/manifest.json.
import { signal } from '@preact/signals';
import { normalize } from './normalize.js';
import { needsEnglishReview } from './english-review.js';

/** { state: 'idle'|'loading'|'ready'|'missing'|'error', error, version } */
export const dataStatus = signal({ state: 'idle', error: null, version: null });

export class DataError extends Error {
  constructor(code, message, cause) {
    super(message);
    this.name = 'DataError';
    this.code = code; // 'missing' | 'network' | 'http' | 'parse' | 'not-found'
    if (cause) this.cause = cause;
  }
}

export const MESSAGES = {
  missing: 'Словарь пока недоступен: файлы данных не найдены. Обнови страницу чуть позже.',
  network: 'Нет соединения. Эти данные ещё не сохранены на устройстве — подключись к интернету и попробуй ещё раз.',
  http: 'Сервер не отдал данные словаря. Попробуй ещё раз через минуту.',
  parse: 'Файл словаря повреждён. Обнови страницу, чтобы загрузить его заново.',
  'not-found': 'Такого слова нет в словаре.',
};

let config = { base: null, fetch: null };
const cache = new Map();
const inflight = new Map();
const levelIndexes = new Map(); // level → Map(id → ix)
const studyViews = new WeakMap(); // filtered views share the lifetime of the downloaded files
const sourceOffsets = new Map(); // A1 search id → original details offset
let searchIndex = null;

/** Overrides the data base URL / fetch (tests, custom hosting). Clears caches. */
export function configureData({ base = null, fetch: f = null } = {}) {
  config = { base, fetch: f };
  clearDataCache();
}

export function clearDataCache() {
  cache.clear();
  inflight.clear();
  levelIndexes.clear();
  sourceOffsets.clear();
  searchIndex = null;
  dataStatus.value = { state: 'idle', error: null, version: null };
}

/** Absolute URL of the data folder (works under a GitHub Pages sub-path). */
export function dataBase() {
  if (config.base) return config.base;
  if (typeof document !== 'undefined' && document.baseURI) return new URL('data/', document.baseURI).href;
  return 'http://localhost/data/';
}

/** Absolute URL of a file inside data/. */
export const dataUrl = (path) => new URL(path, dataBase()).href;

/** Fetches JSON from data/ with caching and in-flight dedupe. */
import { applyContent, contentReady, material as editedMaterial } from './content.js';
import {addedDetails} from './additions.js';
const wordroomData = (manifest) => manifest?.sources?.some((source) => source.id === 'wordroom');

export function fetchData(path) {
  const url = dataUrl(path);
  if (cache.has(url)) return Promise.resolve(cache.get(url));
  if (inflight.has(url)) return inflight.get(url);
  const doFetch = config.fetch ?? globalThis.fetch;
  const p = (async () => {
    let res;
    try {
      res = await doFetch(url, { credentials: 'same-origin' });
    } catch (err) {
      throw new DataError('network', MESSAGES.network, err);
    }
    const type = res.headers?.get?.('content-type') || '';
    // Dev servers and SPA hosts answer unknown paths with index.html: treat as missing.
    if (res.status === 404 || type.includes('text/html')) throw new DataError('missing', MESSAGES.missing);
    if (!res.ok) throw new DataError('http', MESSAGES.http);
    let json;
    try {
      json = await res.json();
    } catch (err) {
      throw new DataError('parse', MESSAGES.parse, err);
    }
    if (path !== 'manifest.json') {
      if (wordroomData(cache.get(dataUrl('manifest.json'))) &&
          /^(levels\/A1\.|details\/|search\.|colloc\.|phrasal\.|placement\.|gloss\.|rel\.)/.test(path)) {
        const { applyEnglish } = await import('./english-editorial.js');
        applyEnglish(path, json);
      }
      await contentReady;
      applyContent(path,json);
    }
    cache.set(url, json);
    return json;
  })().finally(() => inflight.delete(url));
  inflight.set(url, p);
  return p;
}

// ---------------------------------------------------------------- manifest
export async function getManifest() {
  const url = dataUrl('manifest.json');
  if (!cache.has(url) && dataStatus.value.state !== 'loading') {
    dataStatus.value = { state: 'loading', error: null, version: null };
  }
  try {
    const m = await fetchData('manifest.json');
    if (!m || !m.files) throw new DataError('parse', MESSAGES.parse);
    if (dataStatus.value.state !== 'ready') dataStatus.value = { state: 'ready', error: null, version: m.version ?? null };
    return m;
  } catch (err) {
    const e = err instanceof DataError ? err : new DataError('parse', MESSAGES.parse, err);
    dataStatus.value = { state: e.code === 'missing' ? 'missing' : 'error', error: e, version: null };
    throw e;
  }
}

async function fileOf(name) {
  const m = await getManifest();
  const path = m.files?.[name];
  if (!path) throw new DataError('missing', MESSAGES.missing);
  return fetchData(path);
}

// ---------------------------------------------------------------- levels
/** Study list by default. Dictionary lookup keeps the original chunk offsets and pending cards. */
export async function getLevel(level, { dictionary = false } = {}) {
  const m = await getManifest();
  const path = m.files?.levels?.[level];
  if (!path) throw new DataError('missing', MESSAGES.missing);
  const data = await fetchData(path);
  if (!levelIndexes.has(level)) {
    const idx = new Map();
    (data.words || []).forEach((w, i) => idx.set(w.id, i));
    levelIndexes.set(level, idx);
  }
  if (dictionary || level !== 'A1' || !wordroomData(m)) return data;
  if (!studyViews.has(data)) {
    const { studyOrder } = await import('./english-editorial.js');
    studyViews.set(data, { ...data, words: studyOrder(data.words, (w) => w.id) });
  }
  return studyViews.get(data);
}

/** Map id → ix for a level (loads the level). */
export async function getLevelIndex(level) {
  await getLevel(level, { dictionary: true });
  return levelIndexes.get(level);
}

// ---------------------------------------------------------------- search
/**
 * search.json as { fields, rows, col, byId: Map(id → row), byLemma: Map(normalized en → row) }.
 * Rows stay compact arrays; use rowObject(row) for an object.
 */
export async function getSearch() {
  if (searchIndex) return searchIndex;
  const raw = await fileOf('search');
  if (searchIndex) return searchIndex;
  const fields = raw.fields || ['id', 'en', 'ru', 'level', 'pos', 'ix', 'lsrc'];
  const col = Object.fromEntries(fields.map((f, i) => [f, i]));
  // The Library enriches entries with getLevel().words[ix]. Project only its
  // A1 indices, retaining the file offsets for locate() even on a cold search.
  if (wordroomData(cache.get(dataUrl('manifest.json')))) {
    const { studyOrder } = await import('./english-editorial.js');
    if (searchIndex) return searchIndex;
    const a1 = raw.rows.filter((row) => row[col.level] === 'A1').sort((a, b) => a[col.ix] - b[col.ix]);
    for (const row of a1) {
      sourceOffsets.set(row[col.id], row[col.ix]);
      row[col.ix] = null;
    }
    studyOrder(a1, (r) => r[col.id]).forEach((row, i) => { row[col.ix] = i; });
  }
  const byId = new Map();
  const byLemma = new Map();
  for (const row of raw.rows || []) {
    byId.set(row[col.id], row);
    const k = normalize(row[col.en]);
    if (!byLemma.has(k)) byLemma.set(k, row);
  }
  searchIndex = { fields, rows: raw.rows || [], col, byId, byLemma };
  return searchIndex;
}

/** Converts a search row array to an object using the search fields. */
export function rowObject(row, fields = searchIndex?.fields ?? ['id', 'en', 'ru', 'level', 'pos', 'ix', 'lsrc']) {
  if (!row) return null;
  const o = {};
  fields.forEach((f, i) => { o[f] = row[i]; });
  return o;
}

/**
 * Synchronous lookup when search.json is already loaded: row object, null (unknown lemma), or
 * undefined (index not loaded yet — call findLemma on demand instead of loading 400 KB up front).
 */
export function peekLemma(lemma) {
  if (!searchIndex) return undefined;
  return rowObject(searchIndex.byLemma.get(normalize(lemma)) ?? null, searchIndex.fields);
}

/**
 * Level of a word id from data already in memory (loaded level files, then search.json), or null.
 * Synchronous and never loads anything: an id prefix only says which level the word had at its first build.
 */
export function peekLevelOf(id) {
  for (const [level, idx] of levelIndexes) if (idx.has(id)) return level;
  const row = searchIndex?.byId.get(id);
  return row ? row[searchIndex.col.level] ?? null : null;
}

/** Search row object for a headword (lemma), or null. Used to link relation lemmas. */
export async function findLemma(lemma) {
  const s = await getSearch();
  return rowObject(s.byLemma.get(normalize(lemma)) ?? null, s.fields);
}

// ---------------------------------------------------------------- details
/** Pure: which details file holds word #ix of a level. */
export function detailsFileFor(manifest, level, ix) {
  const size = Number(manifest?.chunkSize) || 200;
  if (!Number.isInteger(ix) || ix < 0) return null;
  return manifest?.files?.details?.[level]?.[Math.floor(ix / size)] ?? null;
}

/** Pure: chunk number of an index. */
export const chunkOf = (ix, chunkSize = 200) => Math.floor(ix / (chunkSize || 200));

/** Finds { level, ix } of a word id: loaded level files first, then search.json, then the id prefix. */
export async function locate(id) {
  for (const [level, idx] of levelIndexes) {
    if (idx.has(id)) return { level, ix: idx.get(id) };
  }
  let searchError = null;
  try {
    const s = await getSearch();
    const row = s.byId.get(id);
    if (row) return { level: row[s.col.level], ix: sourceOffsets.get(id) ?? row[s.col.ix] };
  } catch (err) {
    // Offline without search.json: the id prefix is the level the word had at its first build,
    // which is right for almost every word (ARCHITECTURE §2.2), and that level file may be cached.
    searchError = err;
  }
  const prefix = String(id).split(':')[0];
  const m = await getManifest();
  if (m.files?.levels?.[prefix]) {
    try {
      const idx = await getLevelIndex(prefix);
      if (idx.has(id)) return { level: prefix, ix: idx.get(id) };
    } catch (err) {
      throw searchError?.code === 'network' ? searchError : err;
    }
  }
  if (searchError?.code === 'network') throw searchError;
  return null;
}

/** Rich entry (§2.5) for a word id, or null when the word has no details. */
export async function getDetails(id) {
  if (id?.includes(':community-')) {
    await contentReady;
    const approved=addedDetails(id);
    if(approved)return editedMaterial('word:'+id,approved);
  }
  const loc = await locate(id);
  if (!loc) return null;
  const m = await getManifest();
  const file = detailsFileFor(m, loc.level, loc.ix);
  if (!file) return null;
  const chunk = await fetchData(file);
  return chunk?.[id] ?? null;
}

/**
 * Level-file row for an id merged with { level, ix } (and `details` when asked).
 * Returns null when the id is unknown.
 */
export async function resolveWord(id, { details = false, dictionary = false } = {}) {
  if (!dictionary && !details && needsEnglishReview(id)) return null;
  const loc = await locate(id);
  if (!loc) return null;
  const lvl = await getLevel(loc.level, { dictionary: true });
  const row = lvl.words?.[loc.ix];
  if (!row || row.id !== id) return null;
  const word = { ...row, level: loc.level, ix: loc.ix };
  if (details) word.details = await getDetails(id);
  return word;
}

// ---------------------------------------------------------------- other files
export const getGraph = () => fileOf('graph');
export const getPhrasal = () => fileOf('phrasal');
export const getImages = () => fileOf('images');
export const getAudio = () => fileOf('audio');
export const getPlacement = () => fileOf('placement');

// v3 files (spec/v3-plan.md §1). Each may be absent from an older manifest: the *OrNull loaders
// resolve to null then, so features can hide themselves instead of failing.
/** Optional manifest file: parsed JSON, or null when the manifest does not list it. */
export async function optionalFile(name) {
  const m = await getManifest();
  const path = m.files?.[name];
  return path ? fetchData(path) : null;
}
export async function getColloc({ dictionary = false } = {}) {
  const data = await optionalFile('colloc');
  if (!data || dictionary) return data;
  if (!studyViews.has(data)) {
    const id = data.fields?.indexOf('id') ?? 0;
    const rows = data.rows.filter((r) => !needsEnglishReview(r[id] ?? r.id));
    studyViews.set(data, { ...data, rows });
  }
  return studyViews.get(data);
}
export const getRelations = () => optionalFile('rel');
export const getForms = () => optionalFile('forms');
export const getGloss = () => optionalFile('gloss');
/** Related words that have no dictionary entry: { "term": "перевод" }. */
export const getExtraGloss = () => optionalFile('extra');
export const getExamsIndex = () => optionalFile('exams');
/** Words whose meaning depends on the preposition: { words: [{en, pos, level, ru, uses, mistakes}] }. */
export const getPrepositions = () => optionalFile('prepositions');
export const getLessonsIndex = () => optionalFile('lessons');
/** One lesson / practice / speaking file named in the lessons index (path relative to the data base). */
/** Files of the exams come with the editor's decisions laid over them (lib/exam-edits.js). */
export const getLessonFile = (path) => (/^exams\//.test(path) ? import('./exam-edits.js').then((m) => m.examFile(path)) : fetchData(path));

/** Level ids present in the manifest (A1..C2). */
export async function getLevels() {
  const m = await getManifest();
  return m.levels || Object.keys(m.files?.levels || {});
}

/** All files that make up one level for offline use: level file + detail chunks. */
export async function levelFiles(level) {
  const m = await getManifest();
  const list = [];
  if (m.files?.levels?.[level]) list.push(m.files.levels[level]);
  for (const f of m.files?.details?.[level] || []) list.push(f);
  return list;
}
