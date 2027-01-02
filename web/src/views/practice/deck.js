// Practice options and word sets (port of the old «Карточки» / «Тесты» / «Spelling» /
// «Предложения» setup, spec/legacy-app.md §1, §3, §7.2, §7.3). Pure functions plus the loader;
// no DOM, so everything here is unit-tested in deck.test.js.
//
// Options (also the query string of /practice/:mode, see README.md):
//   c      collection: words | phrasal | colloc | images | custom | all (all = «Всё вместе»: every collection)
//   scope  words: A1-A2 | A1…C2 | all; phrasal: all | p:UP | v:GET…; images: all | category:<title> | photo:<id>;
//          custom: all | word | phrasal
//   list   all | review (пул повтора) | favorites | difficult
//   tag    topic or own tag ('' = any)
//   pool   all | studied (уже встречались: status ≠ new); custom also one status: new | learning | review | known | paused
//   n      10 | 20 | 30 | 40 | 50 | 100
//   dir    en-ru | ru-en | mixed (cards and choice quiz)
//   type   choice | typed (quiz only)
//   order  shuffle | order
import { readyToWrite } from '../../lib/mastery.js';
import { LEVELS, STATUS, statusLabel } from '../../lib/labels.js';
import { hasSentence } from '../../study/cloze.js';
import { loadCollection, makeCollection, resolveItems, parseKey } from '../../study/adapters.js';
import { getPhrasal, getImages, getColloc } from '../../lib/data.js';
import { openMistakes } from '../../lib/training.js';

export const PRACTICE_MODES = ['cards', 'quiz', 'spelling', 'sentences', 'mix'];

export const MODE_INFO = {
  cards: { label: 'Карточки', title: 'Карточки', lead: 'Вспомни ответ, переверни карточку и оцени себя.' },
  quiz: { label: 'Тест', title: 'Тест', lead: 'Проверь, что помнишь без карточки. Ошибки вернутся в повторение сегодня.' },
  spelling: { label: 'Правописание', title: 'Правописание', lead: 'По переводу напиши английское слово. Подсказок по буквам нет.' },
  sentences: { label: 'Предложения', title: 'Предложения', lead: 'Вставь пропущенное слово в предложение в нужной форме.' },
  mix: { label: 'Микс', title: 'Микс', lead: 'Карточка, выбор, ввод, предложение и аудирование по очереди: каждое слово проверяется по-разному.' },
};

export const COLLECTION_OPTIONS = [
  { value: 'all', label: 'Всё вместе' },
  { value: 'words', label: 'Слова' },
  { value: 'phrasal', label: 'Фразовые глаголы' },
  { value: 'colloc', label: 'Коллокации' },
  { value: 'images', label: 'С картинок' },
  { value: 'custom', label: 'Мои слова' },
];

export const LIST_OPTIONS = [
  { value: 'all', label: 'Все' },
  { value: 'review', label: 'Пул повтора' },
  { value: 'favorites', label: 'Избранное' },
  { value: 'difficult', label: 'Трудные' },
  { value: 'ready', label: 'Узнаю, но не пишу' },
];

export const POOL_OPTIONS = [
  { value: 'all', label: 'Все слова' },
  { value: 'studied', label: 'Уже встречались' },
];

/** Own words can be picked by their status, also the ones other sets leave out («Знаю», «Отложено»). */
export const poolOptions = (c) => (c === 'custom' ? [...POOL_OPTIONS, ...Object.entries(STATUS).map(([value, label]) => ({ value, label }))] : POOL_OPTIONS);

export const COUNTS = [10, 20, 30, 40, 50, 100];

export const DIRECTION_OPTIONS = [
  { value: 'en-ru', label: 'EN → RU', hint: 'Английский → русский' },
  { value: 'ru-en', label: 'RU → EN', hint: 'Русский → английский' },
  { value: 'mixed', label: 'Вперемешку', hint: 'Направление выбирается для каждой карточки' },
];

export const QUIZ_TYPES = [
  { value: 'choice', label: 'Выбор перевода' },
  { value: 'typed', label: 'Ввод слова' },
];

const COLLECTIONS = ['words', 'phrasal', 'colloc', 'images', 'custom'];
const LISTS = LIST_OPTIONS.map((o) => o.value);
const WORD_SCOPES = ['A1-A2', ...LEVELS, 'all'];

/** Scope label in the setup panel, by collection. */
export const SCOPE_LABEL = { words: 'Уровень', phrasal: 'Группа', colloc: 'Подборка', images: 'Подборка', custom: 'Какие', all: 'Уровни' };

export const DEFAULT_OPTIONS = Object.freeze({
  c: 'words',
  scope: null, // null → default of the collection (words: the learner's level)
  list: 'all',
  tag: '',
  pool: 'all',
  n: 20,
  dir: 'en-ru',
  type: 'choice',
  order: 'shuffle',
});

/** Default scope of a collection. */
export function defaultScope(c, level = 'A1') {
  if (c === 'words' || c === 'all') return LEVELS.includes(level) ? level : 'A1';
  return 'all';
}

/** Words scope → level files to load. */
export function levelsOf(scope) {
  if (scope === 'all') return [...LEVELS];
  if (scope === 'A1-A2') return ['A1', 'A2'];
  return LEVELS.includes(scope) ? [scope] : ['A1'];
}

/** Is `scope` a valid scope id for collection `c`? (phrasal/images groups are checked loosely.) */
export function validScope(c, scope) {
  if (typeof scope !== 'string' || !scope) return false;
  if (c === 'words' || c === 'all') return WORD_SCOPES.includes(scope);
  if (c === 'colloc') return scope === 'all' || LEVELS.includes(scope) || /^[a-z]+\+[a-z]+$|^(phrase|idiom)$/.test(scope);
  if (c === 'phrasal') return scope === 'all' || /^[pv]:[\w /-]+$/.test(scope);
  if (c === 'images') return scope === 'all' || /^photo:[\w-]+$/.test(scope) || /^category:.+/.test(scope);
  if (c === 'custom') return ['all', 'word', 'phrasal'].includes(scope);
  return scope === 'all';
}

const pick = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);

/**
 * Clean options from any source (query string, saved prefs). `base` fills what is missing.
 * c='all' is allowed only with a progress list (review / favorites / difficult).
 */
export function normalizeOptions(raw = {}, base = {}, { level = 'A1' } = {}) {
  const src = { ...DEFAULT_OPTIONS, ...stripEmpty(base), ...stripEmpty(raw) };
  const list = pick(src.list, LISTS, 'all');
  const c = pick(src.c, [...COLLECTIONS, 'all'], 'words');
  // base.scope may belong to another collection: it is validated against c.
  // «Всё вместе»: with a progress list the scope is not used; otherwise it is the level range of words and collocations.
  const scopeSrc = raw.scope ?? base.scope;
  const scope = c === 'all' && list !== 'all' ? 'all' : validScope(c, scopeSrc) ? scopeSrc : defaultScope(c, level);
  const n = Number(src.n);
  return {
    c,
    scope,
    list,
    tag: typeof src.tag === 'string' ? src.tag.slice(0, 80) : '',
    pool: pick(src.pool, poolOptions(c).map((x) => x.value), 'all'),
    n: COUNTS.includes(n) ? n : DEFAULT_OPTIONS.n,
    dir: pick(src.dir, ['en-ru', 'ru-en', 'mixed'], 'en-ru'),
    type: pick(src.type, ['choice', 'typed'], 'choice'),
    order: pick(src.order, ['shuffle', 'order'], 'shuffle'),
  };
}

/** Drops null/empty values (an explicit empty tag is kept: it means «any tag»). */
function stripEmpty(o) {
  const out = {};
  for (const [k, v] of Object.entries(o || {})) if (v != null && (v !== '' || k === 'tag')) out[k] = v;
  return out;
}

/** Options → query object for /practice/:mode (only what matters for the mode). */
export function toQuery(mode, o) {
  const q = { c: o.c, scope: o.scope, list: o.list, n: String(o.n), order: o.order };
  if (o.tag) q.tag = o.tag;
  if (o.pool !== 'all') q.pool = o.pool;
  if (mode === 'cards' || mode === 'mix' || (mode === 'quiz' && o.type === 'choice')) q.dir = o.dir;
  if (mode === 'quiz') q.type = o.type;
  return q;
}

export const queryString = (q) => new URLSearchParams(Object.entries(q).filter(([, v]) => v != null && v !== '')).toString();

/** SessionPlayer exercise for a mode. */
export function exerciseOf(mode, o = {}) {
  if (mode === 'quiz') return o.type === 'typed' ? 'type' : 'quiz';
  return mode;
}

/** Does the mode use the direction option? */
export const usesDirection = (mode, o = {}) => mode === 'cards' || mode === 'mix' || (mode === 'quiz' && o.type !== 'typed');

// ---------------------------------------------------------------- scopes

/** Scope select options for a collection: [{ value, label }] or [{ label, options: [...] }] groups. */
export function scopeOptions(c, { phrasal = null, images = null, colloc = null, levelNames = {} } = {}) {
  if (c === 'colloc') {
    const out = [{ value: 'all', label: 'Все коллокации' }];
    out.push({ label: 'По уровню', options: LEVELS.map((l) => ({ value: l, label: levelNames[l] ? `${l} — ${levelNames[l]}` : l })) });
    const patterns = Object.entries(colloc?.patterns ?? {});
    if (patterns.length) out.push({ label: 'По модели', options: patterns.map(([value, label]) => ({ value, label })) });
    return out;
  }
  if (c === 'words' || c === 'all') {
    return [
      { value: 'A1-A2', label: 'A1–A2' },
      ...LEVELS.map((l) => ({ value: l, label: levelNames[l] ? `${l} — ${levelNames[l]}` : l })),
      { value: 'all', label: 'Все уровни' },
    ];
  }
  if (c === 'phrasal') {
    const out = [{ value: 'all', label: 'Все глаголы' }];
    const g = phrasal?.groups;
    if (g?.particles) out.push({ label: 'По частице', options: Object.entries(g.particles).map(([id, [label]]) => ({ value: id, label })) });
    if (g?.verbs) out.push({ label: 'По главному глаголу', options: Object.entries(g.verbs).map(([id, [label]]) => ({ value: id, label })) });
    return out;
  }
  if (c === 'images') {
    const out = [{ value: 'all', label: 'Все материалы' }];
    const cats = images?.categories ? Object.values(images.categories) : [];
    if (cats.length) out.push({ label: 'По теме', options: cats.map((t) => ({ value: `category:${t}`, label: t })) });
    if (images?.decks?.length) out.push({ label: 'По исходной картинке', options: images.decks.map((d) => ({ value: d.id, label: d.title })) });
    return out;
  }
  if (c === 'custom') {
    return [
      { value: 'all', label: 'Все мои слова' },
      { value: 'word', label: 'Только слова' },
      { value: 'phrasal', label: 'Только фразовые глаголы' },
    ];
  }
  return [{ value: 'all', label: 'Все подборки' }];
}

/** Old matchesScope (§3) on StudyItems. Words are already limited by the loaded levels. */
export function matchesScope(item, c, scope) {
  if (!scope || scope === 'all') return true;
  if (c === 'all') return item.collection === 'words' || item.collection === 'colloc' ? levelsOf(scope).includes(item.level) : true;
  if (c === 'words') return levelsOf(scope).includes(item.level);
  if (c === 'colloc') return LEVELS.includes(scope) ? item.level === scope : item.pattern === scope;
  if (c === 'phrasal') return (item.groups ?? []).includes(scope);
  if (c === 'images') {
    if (scope.startsWith('category:')) return (item.tags ?? []).includes(scope.slice(9));
    return (item.groups ?? []).includes(scope);
  }
  if (c === 'custom') return scope === 'phrasal' ? item.pos === 'phrasal' : item.pos !== 'phrasal';
  return true;
}

// ---------------------------------------------------------------- difficulty

/**
 * Attempts and mistakes per key: the review log (rating 1 = mistake) plus counters imported
 * from the old site (item.legacy). `mistakes` counts the open ones: two confident answers in a row close them
 * (lib/training.js openMistakes). Returns Map(key → { attempts, mistakes }).
 */
export function mistakeStats(reviewLog = [], progressMap = new Map()) {
  const out = new Map();
  const get = (k) => {
    let s = out.get(k);
    if (!s) out.set(k, (s = { attempts: 0, mistakes: 0 }));
    return s;
  };
  for (const it of progressMap.values()) {
    const l = it?.legacy;
    if (!l) continue;
    const s = get(`${it.c}:${it.id}`);
    s.attempts += Number(l.attempts) || 0;
    s.mistakes += Number(l.mistakes) || 0;
  }
  const rows = new Map();
  for (const r of reviewLog) {
    if (!r?.k) continue;
    if (!rows.has(r.k)) rows.set(r.k, []);
    rows.get(r.k).push(r);
  }
  for (const [k, list] of rows) {
    const s = get(k);
    s.attempts += list.length;
    s.mistakes = openMistakes(list.sort((a, b) => (a.t ?? 0) - (b.t ?? 0)), s.mistakes);
  }
  return out;
}

/** «Трудные»: marked difficult (by hand or as a leech) or with a mistake not corrected yet. */
export function isDifficult(p, stat) {
  return Boolean(p?.hard) || (stat?.mistakes ?? 0) > 0;
}

/** Old difficultyOrder: mistakes desc, mistake ratio desc, headword asc. */
export function difficultyCompare(a, b, statOf) {
  const sa = statOf(a.key) ?? { attempts: 0, mistakes: 0 };
  const sb = statOf(b.key) ?? { attempts: 0, mistakes: 0 };
  if (sb.mistakes !== sa.mistakes) return sb.mistakes - sa.mistakes;
  const ra = sa.attempts ? sa.mistakes / sa.attempts : 0;
  const rb = sb.attempts ? sb.mistakes / sb.attempts : 0;
  if (rb !== ra) return rb - ra;
  return String(a.en).localeCompare(String(b.en), 'en');
}

/** Can the item be practised at all? Known and paused words are left out (old `active()`). */
export const studyable = (p) => p?.status !== 'known' && p?.status !== 'paused';

/** Does the option «pool» let a word in? A status takes exactly the words that have it. */
export function inPool(pool, p) {
  const status = p?.status ?? 'new';
  if (Object.hasOwn(STATUS, pool)) return status === pool;
  return studyable(p) && (pool !== 'studied' || status !== 'new');
}

/** Does a progress item belong to a progress list? */
export function inList(list, p, stat) {
  if (list === 'review') return p?.status === 'learning' || p?.status === 'review';
  if (list === 'favorites') return Boolean(p?.fav);
  if (list === 'difficult') return isDifficult(p, stat);
  if (list === 'ready') return readyToWrite(p);
  return true;
}

/**
 * Keys of a progress list (review / favorites / difficult), only words `pool` lets in, for collection
 * `c` ('all' = every collection). Works without loading any data.
 */
export function listKeys(list, c, progressMap, stats, pool = 'all') {
  const keys = new Set();
  for (const p of progressMap.values()) {
    if (!p || (c !== 'all' && p.c !== c) || !inPool(pool, p)) continue;
    const key = `${p.c}:${p.id}`;
    if (inList(list, p, stats.get(key))) keys.add(key);
  }
  // a mistake on a word that has no progress item yet still makes it difficult
  if (list === 'difficult') {
    for (const [key, s] of stats) {
      if (keys.has(key) || s.mistakes <= 0) continue;
      const { c: kc, id } = parseKey(key);
      if (c !== 'all' && kc !== c) continue;
      const p = progressMap.get(key);
      if (inPool(pool, p)) keys.add(`${kc}:${id}`);
    }
  }
  return [...keys];
}

/** Tag options for the setup: word topics and the learner's own tags, sorted (ru). */
export function tagOptions(items, progressMap) {
  const set = new Set();
  for (const it of items) {
    if (it.topic) set.add(it.topic);
    for (const t of progressMap.get(it.key)?.tags ?? []) if (t) set.add(t);
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'ru'));
}

const hasTag = (it, p, tag) => it.topic === tag || (it.tags ?? []).includes(tag) || (p?.tags ?? []).includes(tag);

/**
 * Filters a loaded set by the options (old `active(inScope(scope)).filter(list && tag && pool)`).
 * ctx: { progress: Map, stats: Map }. Order: data order, or the difficulty order for «Трудные».
 */
export function filterItems(items, mode, o, { progress, stats }) {
  const out = [];
  for (const it of items) {
    const p = progress.get(it.key);
    if (!inPool(o.pool, p)) continue;
    if (!matchesScope(it, o.c, o.scope)) continue;
    if (!inList(o.list, p, stats.get(it.key))) continue;
    if (o.tag && !hasTag(it, p, o.tag)) continue;
    if (mode === 'sentences' && !hasSentence(it)) continue;
    out.push(it);
  }
  if (o.list === 'difficult') out.sort((a, b) => difficultyCompare(a, b, (k) => stats.get(k)));
  return out;
}

/** Fisher–Yates with an injectable rng. */
export function shuffle(list, rng = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** The run: filtered set → (shuffled) → first n. */
export function buildDeck(items, mode, o, ctx, rng = Math.random) {
  const all = filterItems(items, mode, o, ctx);
  const ordered = o.order === 'shuffle' ? shuffle(all, rng) : all;
  return { deck: ordered.slice(0, o.n), available: all.length };
}

// ---------------------------------------------------------------- loading

/** Group data for the scope select (phrasal groups, image categories/decks). Cached by lib/data. */
export async function scopeData(c) {
  if (c === 'phrasal') return { phrasal: await getPhrasal() };
  if (c === 'images') return { images: await getImages() };
  if (c === 'colloc') return { colloc: await getColloc().catch(() => null) };
  return {};
}

const cache = new Map();
function cached(key, fn) {
  if (!cache.has(key)) cache.set(key, fn().catch((err) => { cache.delete(key); throw err; }));
  return cache.get(key);
}
export const clearPoolCache = () => cache.clear();

/**
 * Loads the items the options can pick from, as a collection (also used as the distractor pool).
 *   list = all       → the whole scope (words: the scope's level files);
 *   list = progress  → only the listed keys; words load just the levels those keys need, and
 *                      c = 'all' mixes every collection.
 * Custom words are re-read every time (they change in the store); the rest is cached.
 */
export async function loadPool(o, { progress, stats }) {
  if (o.list === 'all') {
    if (o.c === 'all') {
      // «Всё вместе»: words (and collocations) of the chosen levels + phrasal verbs, picture materials and own words
      const levels = levelsOf(o.scope);
      const empty = () => makeCollection([]);
      const parts = await Promise.all([
        cached(`words:${levels.join(',')}`, () => loadCollection('words', { levels })),
        cached('phrasal', () => loadCollection('phrasal')).catch(empty),
        cached('colloc', () => loadCollection('colloc')).catch(empty),
        cached('images', () => loadCollection('images')).catch(empty),
        loadCollection('custom'),
      ]);
      return makeCollection(parts.flatMap((col) => col.items), { id: 'all' });
    }
    if (o.c === 'words') {
      const levels = levelsOf(o.scope);
      return cached(`words:${levels.join(',')}`, () => loadCollection('words', { levels }));
    }
    if (o.c === 'custom') return loadCollection('custom');
    return cached(o.c, () => loadCollection(o.c));
  }
  const keys = listKeys(o.list, o.c, progress, stats, o.pool);
  if (!keys.length) return makeCollection([], { id: o.c });
  const byC = new Map();
  for (const k of keys) {
    const { c, id } = parseKey(k);
    if (!byC.has(c)) byC.set(c, []);
    byC.get(c).push({ k, id });
  }
  const parts = [];
  for (const [c, list] of byC) {
    if (c === 'words') {
      const want = o.c === 'words' && o.scope !== 'all'
        ? levelsOf(o.scope)
        : [...new Set(list.map(({ id }) => id.split(':')[0]).filter((l) => LEVELS.includes(l)))];
      if (!want.length) continue;
      parts.push(
        cached(`words:${want.join(',')}`, () => loadCollection('words', { levels: want })).catch(() => makeCollection([])),
      );
    } else if (c === 'custom') parts.push(loadCollection('custom'));
    else if (c === 'phrasal' || c === 'images' || c === 'colloc') parts.push(cached(c, () => loadCollection(c)).catch(() => makeCollection([])));
  }
  const loaded = await Promise.all(parts);
  const wanted = new Set(keys);
  const found = new Map();
  for (const col of loaded) for (const it of col.items) if (wanted.has(it.key) && !found.has(it.key)) found.set(it.key, it);
  // words whose level changed since their id was given (id prefix ≠ current level): resolve one by one
  const missing = keys.filter((k) => !found.has(k) && (o.c === 'all' || o.scope === 'all' || o.c !== 'words'));
  if (missing.length) {
    const more = await resolveItems(missing).catch(() => new Map());
    for (const [k, it] of more) found.set(k, it);
  }
  // keep the data order of the loaded files (the list order of the old site)
  const ordered = [];
  for (const col of loaded) for (const it of col.items) if (found.get(it.key) === it) ordered.push(it);
  for (const it of found.values()) if (!ordered.includes(it)) ordered.push(it);
  return makeCollection(ordered, { id: o.c });
}

// ---------------------------------------------------------------- after a run

/**
 * Keys answered wrong (rating 1 in the review log) since `since` among `keys`, first-seen order.
 * Practice writes every wrong answer of a studyable item to the log (study/engine practiceWrites),
 * so this is what «Повторить ошибки» repeats.
 */
export function mistakesSince(reviewLog, since, keys) {
  const out = [];
  const seen = new Set();
  for (const r of reviewLog) {
    if (!r || Number(r.r) !== 1 || !(r.t >= since) || !keys.has(r.k) || seen.has(r.k)) continue;
    seen.add(r.k);
    out.push(r.k);
  }
  return out;
}

/** Empty-set message for the options (DESIGN.md §8: say what to do next). */
export function emptyText(o) {
  if (Object.hasOwn(STATUS, o.pool)) return `Своих слов со статусом «${statusLabel(o.pool)}» по этим настройкам нет. Выбери другой статус или список.`;
  if (o.c === 'custom' && o.list === 'all' && o.pool === 'all') return 'Своих слов пока нет, или ты их уже знаешь. Добавь слово в словаре или выбери другой статус.';
  if (o.list === 'favorites') return 'В избранном нет слов для этой подборки. Нажми звёздочку в карточке слова, чтобы сохранить его сюда.';
  if (o.list === 'ready') return 'Таких слов сейчас нет. Сюда попадают слова, которые ты узнаёшь, но ещё не пишешь по памяти.';
  if (o.list === 'difficult') return 'Трудных слов пока нет. Сюда попадут слова, в которых ты ошибся, и слова с пометкой «Трудное».';
  if (o.list === 'review') return 'В пуле повтора пока нет слов из этой подборки. Слова попадают сюда, когда ты начинаешь их учить.';
  if (o.pool === 'studied') return 'Из этой подборки ты ещё не встречал ни одного слова. Выбери «Все слова» или начни занятие.';
  return 'По этим настройкам слов нет. Выбери другой уровень, подборку или список.';
}
