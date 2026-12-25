// Requests and dictionary lookups of the tutor's «Ученики» tab (server/src/routes/students.js).
// The server names words of the `words` collection and the learner's own words. Phrasal verbs, collocations,
// pictures and German words are named here from the site data.
import { api } from '../../lib/api.js';
import { getSearch, rowObject } from '../../lib/data.js';
import { normalize } from '../../lib/normalize.js';
import { loadCollection } from '../../study/adapters.js';
import { label, loadWords } from '../german/lex.js';

const SITE_COLLECTIONS = ['phrasal', 'colloc', 'images'];
const MAX_KEYS = 15_000; // the server's limit; all three collections together are smaller
const url = (path, params = {}) => {
  const query = new URLSearchParams({ tz: String(new Date().getTimezoneOffset()), ...params });
  return `/api/admin/students${path}?${query}`;
};

export const getStudents = (params) => api.get(url('', params));
export const getStudent = (id) => api.get(url(`/${id}`));
export const getWords = (id, filters) => api.post(url(`/${id}/words`), filters);
export const pickWords = (id, page = 0) => api.get(url(`/${id}/pick`, { page }));
export const getFolders = (id) => api.get(url(`/${id}/folders`));
export const getFolder = (id, folder) => api.get(url(`/${id}/folders/${folder}`));
export const markLesson = (id, keys, date, used = true) => api.post(url(`/${id}/lesson`), { keys, date, used });
export const getAssigned = (id) => api.get(url(`/${id}/assigned`));
export const assignWords = (id, words, note) => api.post(url(`/${id}/assigned`), { words, note });
export const getHomework = (id) => api.get(url(`/${id}/homework`));
export const addHomework = (id, work) => api.post(url(`/${id}/homework`), work);
export const removeHomework = (id, work) => api.del(url(`/${id}/homework/${work}`));
export const unassignWord = (id, word) => api.del(url(`/${id}/assigned/${word}`));

export const collectionOf = (key) => String(key).split(':')[0];
export const isGerman = (key) => collectionOf(key) === 'de';

/** German words as items of the same shape. */
let german;
const loadGerman = () => (german ??= loadWords().then((list) => {
  const items = list.map((w) => ({ key: `de:${w.id}`, en: label(w), ru: w.ru ?? '', ex: w.ex ?? '', ipa: w.ipa ?? '' }));
  return { items, get: ((map) => (key) => map.get(key) ?? null)(new Map(items.map((w) => [w.key, w]))) };
}).catch((err) => { german = null; throw err; }));

async function loadSource(collection) {
  if (collection === 'de') return loadGerman();
  if (SITE_COLLECTIONS.includes(collection)) return loadCollection(collection);
  if (collection !== 'words') return null; // the learner's own words come with their text
  const search = await getSearch();
  return { get: (key) => rowObject(search.byId.get(key.slice('words:'.length)) ?? null, search.fields) };
}

/** Fills in names, translations and examples the server does not know. Works offline from what is there. */
export async function nameWords(words) {
  const needed = new Set(words.filter((w) => !w.en || !w.ru || isGerman(w.key)).map((w) => collectionOf(w.key)));
  const sources = new Map();
  await Promise.all([...needed].map(async (c) => {
    const source = await loadSource(c).catch(() => null);
    if (source) sources.set(c, source);
  }));
  return words.map((w) => {
    const item = sources.get(collectionOf(w.key))?.get(w.key);
    const pos = w.pos ?? item?.pos ?? null;
    if (!item) return { ...w, en: w.en || w.key.slice(w.key.indexOf(':') + 1), ru: w.ru ?? '', pos };
    return { ...w, en: item.en || w.en, ru: item.ru || w.ru || '', ipa: w.ipa || item.ipa || '', ex: w.ex || item.ex || '', pos };
  });
}

/** 0 = the spelling or one of the translations, 1 = its beginning, 2 = inside, null = no match. */
function rankOf(item, q) {
  const en = normalize(item.en);
  const parts = normalize(item.ru).split(/\s*[;,]\s*/);
  if (en === q || parts.includes(q)) return 0;
  if (en.startsWith(q) || parts.some((p) => p.startsWith(q))) return 1;
  return en.includes(q) || parts.some((p) => p.includes(q)) ? 2 : null;
}

function bestMatches(items, query, limit) {
  const q = normalize(query);
  if (q.length < 2) return [];
  const groups = [[], [], []];
  for (const item of items) {
    const rank = rankOf(item, q);
    if (rank !== null) groups[rank].push(item);
  }
  return groups.flat().slice(0, limit);
}

/** Keys the server cannot find by translation itself, for its word search. */
export async function siteKeys(query, course) {
  if (normalize(query).length < 2) return [];
  const names = course === 'de' ? ['de'] : SITE_COLLECTIONS;
  const sources = await Promise.all(names.map((c) => loadSource(c).catch(() => null)));
  return bestMatches(sources.flatMap((s) => s?.items ?? []), query, MAX_KEYS).map((w) => w.key);
}

/** Dictionary words, phrasal verbs and collocations to assign: [{ key, en, ru, level }]. */
export async function findToAssign(query, limit = 20) {
  if (normalize(query).length < 2) return [];
  const [search, ...rest] = await Promise.all([getSearch(), loadCollection('phrasal'), loadCollection('colloc')]);
  const { col } = search;
  const words = search.rows.map((r) => ({ key: `words:${r[col.id]}`, en: r[col.en], ru: r[col.ru], level: r[col.level] }));
  return bestMatches([...words, ...rest.flatMap((c) => c.items)], query, limit)
    .map(({ key, en, ru, level }) => ({ key, en, ru, level: level ?? null }));
}
