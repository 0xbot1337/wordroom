// Practice options and word sets: option cleaning, scopes, lists, difficulty order, filters,
// deck building, mistakes after a run, and the loader against fake data files.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { adaptWord, adaptPhrasal, adaptImage } from '../../study/adapters.js';
import { configureData, clearDataCache } from '../../lib/data.js';
import { seededRng } from '../../lib/session.js';
import {
  normalizeOptions, toQuery, exerciseOf, usesDirection, levelsOf, validScope, scopeOptions, matchesScope,
  mistakeStats, isDifficult, difficultyCompare, listKeys, tagOptions, filterItems, buildDeck, shuffle,
  mistakesSince, emptyText, loadPool, clearPoolCache, queryString, PRACTICE_MODES,
} from './deck.js';

const W = (id, en, ru, extra = {}) => adaptWord({ id, en, ru, pos: 'noun', ipa: '', lsrc: 'wordroom', details: null, ...extra });
const P = (c, id, extra = {}) => ({ c, id, status: 'new', card: null, fav: false, hard: false, tags: [], notes: {}, ...extra });
const mapOf = (...items) => new Map(items.map((p) => [`${p.c}:${p.id}`, p]));

const WORDS = [
  W('A1:cat', 'cat', 'кошка', { ex: 'The cat sleeps.', topic: 'Животные' }),
  W('A1:dog', 'dog', 'собака', { ex: 'A dog barks.', topic: 'Животные' }),
  W('A1:house', 'house', 'дом'),
  W('A2:car', 'car', 'машина', { ex: 'My car is red.' }),
  W('A2:tree', 'tree', 'дерево'),
];

describe('normalizeOptions', () => {
  it('fills defaults and validates every field', () => {
    const o = normalizeOptions({ n: '999', dir: 'up', list: 'weird', c: 'nope', order: 'x' }, {}, { level: 'B1' });
    expect(o).toEqual({ c: 'words', scope: 'B1', list: 'all', tag: '', pool: 'all', n: 20, dir: 'en-ru', type: 'choice', order: 'shuffle' });
  });
  it('keeps valid values, query wins over saved prefs', () => {
    const o = normalizeOptions({ n: '50', scope: 'C2' }, { c: 'words', scope: 'A1', n: 10, dir: 'ru-en' });
    expect(o).toMatchObject({ n: 50, scope: 'C2', dir: 'ru-en' });
  });
  it('rejects a scope of another collection', () => {
    expect(normalizeOptions({ c: 'phrasal', scope: 'A1' }).scope).toBe('all');
    expect(normalizeOptions({ c: 'phrasal', scope: 'p:UP' }).scope).toBe('p:UP');
    expect(normalizeOptions({ c: 'images', scope: 'category:Идиомы' }).scope).toBe('category:Идиомы');
    expect(normalizeOptions({ c: 'images', scope: 'photo:05-23' }).scope).toBe('photo:05-23');
  });
  it("c='all' («Всё вместе») takes a level range; with a progress list the scope is not used", () => {
    expect(normalizeOptions({ c: 'all', list: 'difficult' })).toMatchObject({ c: 'all', scope: 'all' });
    expect(normalizeOptions({ c: 'all', list: 'all' }, {}, { level: 'B1' })).toMatchObject({ c: 'all', scope: 'B1' });
    expect(normalizeOptions({ c: 'all', list: 'all', scope: 'all' })).toMatchObject({ c: 'all', scope: 'all' });
  });
  it('collocations: scopes are a level or a pattern', () => {
    expect(normalizeOptions({ c: 'colloc', scope: 'B1' }).scope).toBe('B1');
    expect(normalizeOptions({ c: 'colloc', scope: 'verb+noun' }).scope).toBe('verb+noun');
    expect(normalizeOptions({ c: 'colloc', scope: 'p:UP' }).scope).toBe('all');
    const colloc = { patterns: { 'verb+noun': 'глагол + существительное' } };
    const opts = scopeOptions('colloc', { colloc });
    expect(opts[0].value).toBe('all');
    expect(opts[2].options).toEqual([{ value: 'verb+noun', label: 'глагол + существительное' }]);
    const item = { collection: 'colloc', level: 'B1', pattern: 'verb+noun' };
    expect(matchesScope(item, 'colloc', 'B1')).toBe(true);
    expect(matchesScope(item, 'colloc', 'adj+noun')).toBe(false);
  });
  it('«Микс» is a practice mode that keeps the direction option', () => {
    expect(PRACTICE_MODES).toContain('mix');
    expect(exerciseOf('mix')).toBe('mix');
    expect(usesDirection('mix')).toBe(true);
    expect(toQuery('mix', normalizeOptions({}))).toMatchObject({ dir: 'en-ru' });
  });
  it('«Всё вместе» limits words and collocations by level, the rest stays', () => {
    const w = { collection: 'words', level: 'A2' };
    const co = { collection: 'colloc', level: 'B2' };
    const pv = { collection: 'phrasal', level: null };
    expect(matchesScope(w, 'all', 'A1-A2')).toBe(true);
    expect(matchesScope(co, 'all', 'A1-A2')).toBe(false);
    expect(matchesScope(pv, 'all', 'A1-A2')).toBe(true);
    expect(matchesScope(co, 'all', 'all')).toBe(true);
  });
  it('an explicit empty tag clears a saved one', () => {
    expect(normalizeOptions({ tag: '' }, { tag: 'Еда' }).tag).toBe('');
    expect(normalizeOptions({}, { tag: 'Еда' }).tag).toBe('Еда');
  });
});

describe('mode helpers', () => {
  it('maps modes to player exercises', () => {
    expect(exerciseOf('cards')).toBe('cards');
    expect(exerciseOf('quiz', { type: 'choice' })).toBe('quiz');
    expect(exerciseOf('quiz', { type: 'typed' })).toBe('type');
    expect(exerciseOf('spelling')).toBe('spelling');
    expect(exerciseOf('sentences')).toBe('sentences');
  });
  it('direction only for cards and the choice quiz', () => {
    expect(usesDirection('cards')).toBe(true);
    expect(usesDirection('quiz', { type: 'choice' })).toBe(true);
    expect(usesDirection('quiz', { type: 'typed' })).toBe(false);
    expect(usesDirection('spelling')).toBe(false);
  });
  it('builds a query with only what the mode needs', () => {
    const o = normalizeOptions({ c: 'words', scope: 'A1-A2', n: 30, dir: 'mixed', type: 'typed' });
    expect(toQuery('spelling', o)).toEqual({ c: 'words', scope: 'A1-A2', list: 'all', n: '30', order: 'shuffle' });
    expect(toQuery('quiz', o)).toMatchObject({ type: 'typed' });
    expect(toQuery('quiz', o).dir).toBeUndefined();
    expect(toQuery('cards', o).dir).toBe('mixed');
    expect(queryString({ a: '1', b: '', c: null, d: 'x y' })).toBe('a=1&d=x+y');
  });
});

describe('scopes', () => {
  it('words: levels A1–C2, A1–A2 and all', () => {
    expect(levelsOf('A1-A2')).toEqual(['A1', 'A2']);
    expect(levelsOf('C1')).toEqual(['C1']);
    expect(levelsOf('all')).toEqual(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
    expect(validScope('words', 'C2')).toBe(true);
    expect(validScope('words', 'D1')).toBe(false);
    const opts = scopeOptions('words', { levelNames: { C2: 'Профессиональный' } });
    expect(opts.map((x) => x.value)).toEqual(['A1-A2', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'all']);
    expect(opts.find((x) => x.value === 'C2').label).toBe('C2 — Профессиональный');
  });
  it('phrasal groups by particle and verb; image categories and decks', () => {
    const phrasal = { groups: { particles: { 'p:UP': ['UP', '…'] }, verbs: { 'v:GET': ['GET', ''] } } };
    const p = scopeOptions('phrasal', { phrasal });
    expect(p[0].value).toBe('all');
    expect(p[1]).toEqual({ label: 'По частице', options: [{ value: 'p:UP', label: 'UP' }] });
    expect(p[2].options[0]).toEqual({ value: 'v:GET', label: 'GET' });
    const images = { categories: { idioms: 'Идиомы' }, decks: [{ id: 'photo:28', title: 'Предлоги и частицы' }] };
    const i = scopeOptions('images', { images });
    expect(i[1].options[0]).toEqual({ value: 'category:Идиомы', label: 'Идиомы' });
    expect(i[2].options[0]).toEqual({ value: 'photo:28', label: 'Предлоги и частицы' });
  });
  it('matchesScope follows the old rules', () => {
    const pv = adaptPhrasal({ id: 'pv-give-up', en: 'give up', ru: 'сдаваться', groups: ['p:UP', 'v:GIVE'] }, {});
    expect(matchesScope(pv, 'phrasal', 'v:GIVE')).toBe(true);
    expect(matchesScope(pv, 'phrasal', 'p:OFF')).toBe(false);
    const img = adaptImage({ id: 'image:1', en: 'in', ru: 'в', pos: 'предлог', groups: ['photo:28'], tags: ['Предлоги'] }, {});
    expect(matchesScope(img, 'images', 'category:Предлоги')).toBe(true);
    expect(matchesScope(img, 'images', 'photo:28')).toBe(true);
    expect(matchesScope(img, 'images', 'photo:45')).toBe(false);
    expect(matchesScope(WORDS[3], 'words', 'A1')).toBe(false);
    expect(matchesScope(WORDS[3], 'words', 'A1-A2')).toBe(true);
    expect(matchesScope({ pos: 'phrasal' }, 'custom', 'phrasal')).toBe(true);
    expect(matchesScope({ pos: 'noun' }, 'custom', 'phrasal')).toBe(false);
  });
});

describe('difficulty', () => {
  const log = [
    { k: 'words:A1:cat', r: 1, t: 1 },
    { k: 'words:A1:cat', r: 3, t: 2 },
    { k: 'words:A1:dog', r: 1, t: 3 },
    { k: 'words:A1:dog', r: 1, t: 4 },
    { k: 'words:A1:house', r: 3, t: 5 },
  ];
  const progress = mapOf(P('words', 'A2:car', { legacy: { attempts: 4, mistakes: 1 } }), P('words', 'A2:tree', { hard: true }));
  const stats = mistakeStats(log, progress);

  it('counts attempts and mistakes from the log and the old counters', () => {
    expect(stats.get('words:A1:cat')).toEqual({ attempts: 2, mistakes: 1 });
    expect(stats.get('words:A1:dog')).toEqual({ attempts: 2, mistakes: 2 });
    expect(stats.get('words:A2:car')).toEqual({ attempts: 4, mistakes: 1 });
  });
  it('two confident answers in a row close the mistakes, the old counter too', () => {
    const more = [...log, { k: 'words:A1:dog', r: 4, t: 7 }, { k: 'words:A1:dog', r: 3, t: 6 }, { k: 'words:A2:car', r: 3, t: 8 }, { k: 'words:A2:car', r: 2, t: 9 }, { k: 'words:A2:car', r: 3, t: 10 }];
    const s = mistakeStats(more, progress);
    expect(s.get('words:A1:dog')).toEqual({ attempts: 4, mistakes: 0 });
    expect(s.get('words:A2:car')).toEqual({ attempts: 7, mistakes: 1 }); // «Трудно» between them does not count
    expect(listKeys('difficult', 'all', progress, s).sort()).toEqual(['words:A1:cat', 'words:A2:car', 'words:A2:tree']);
  });
  it('difficult = marked hard or any mistake', () => {
    expect(isDifficult(P('words', 'x', { hard: true }), null)).toBe(true);
    expect(isDifficult(null, { mistakes: 1 })).toBe(true);
    expect(isDifficult(null, { mistakes: 0 })).toBe(false);
  });
  it('orders by mistakes, then ratio, then headword', () => {
    const items = [WORDS[0], WORDS[1], WORDS[3], WORDS[4]];
    const sorted = items.slice().sort((a, b) => difficultyCompare(a, b, (k) => stats.get(k)));
    expect(sorted.map((x) => x.en)).toEqual(['dog', 'cat', 'car', 'tree']);
  });
  it('listKeys works without data and skips known / paused', () => {
    const prog = new Map(progress);
    prog.set('words:A1:cat', P('words', 'A1:cat', { status: 'known' }));
    prog.set('phrasal:pv-x', P('phrasal', 'pv-x', { fav: true, status: 'review', card: {} }));
    expect(listKeys('difficult', 'all', prog, stats).sort()).toEqual(['words:A1:dog', 'words:A2:car', 'words:A2:tree']);
    expect(listKeys('favorites', 'all', prog, stats)).toEqual(['phrasal:pv-x']);
    expect(listKeys('favorites', 'words', prog, stats)).toEqual([]);
    expect(listKeys('review', 'phrasal', prog, stats)).toEqual(['phrasal:pv-x']);
  });
});

describe('filterItems / buildDeck', () => {
  const ctx = (progressItems = [], log = []) => {
    const progress = mapOf(...progressItems);
    return { progress, stats: mistakeStats(log, progress) };
  };
  const opts = (patch = {}) => normalizeOptions({ c: 'words', scope: 'A1-A2', order: 'order', ...patch });

  it('leaves out known and paused words', () => {
    const c = ctx([P('words', 'A1:cat', { status: 'known' }), P('words', 'A1:dog', { status: 'paused' })]);
    expect(filterItems(WORDS, 'cards', opts(), c).map((x) => x.en)).toEqual(['house', 'car', 'tree']);
  });
  it('applies scope, lists, pool and tag', () => {
    const c = ctx([P('words', 'A1:cat', { status: 'learning', card: {} }), P('words', 'A2:car', { fav: true, tags: ['Транспорт'] })]);
    expect(filterItems(WORDS, 'cards', opts({ scope: 'A2' }), c).map((x) => x.en)).toEqual(['car', 'tree']);
    expect(filterItems(WORDS, 'cards', opts({ list: 'review' }), c).map((x) => x.en)).toEqual(['cat']);
    expect(filterItems(WORDS, 'cards', opts({ list: 'favorites' }), c).map((x) => x.en)).toEqual(['car']);
    expect(filterItems(WORDS, 'cards', opts({ pool: 'studied' }), c).map((x) => x.en)).toEqual(['cat']);
    expect(filterItems(WORDS, 'cards', opts({ tag: 'Животные' }), c).map((x) => x.en)).toEqual(['cat', 'dog']);
    expect(filterItems(WORDS, 'cards', opts({ tag: 'Транспорт' }), c).map((x) => x.en)).toEqual(['car']);
  });
  it('own words: one status, with «Знаю» and «Отложено»; other collections have no such choice', () => {
    const own = ['new', 'learning', 'review', 'known', 'paused'], items = own.map((id) => ({ collection: 'custom', id, key: `custom:${id}`, en: id, pos: 'noun' }));
    const c = ctx(own.map((id) => P('custom', id, { status: id, fav: id !== 'new' })));
    const get = (patch) => filterItems(items, 'cards', opts({ c: 'custom', scope: 'all', ...patch }), c).map((x) => x.en);
    expect(get({})).toEqual(['new', 'learning', 'review']);
    expect(get({ pool: 'studied' })).toEqual(['learning', 'review']);
    for (const s of own) expect(get({ pool: s })).toEqual([s]);
    expect(get({ pool: 'known', list: 'favorites' })).toEqual(['known']);
    expect(listKeys('favorites', 'custom', c.progress, c.stats, 'known')).toEqual(['custom:known']);
    expect(opts({ pool: 'known' }).pool).toBe('all');
    expect(emptyText(opts({ c: 'custom', pool: 'known' }))).toMatch(/«Знаю»/);
  });
  it('sentences keep only words with a usable sentence', () => {
    expect(filterItems(WORDS, 'sentences', opts(), ctx()).map((x) => x.en)).toEqual(['cat', 'dog', 'car']);
  });
  it('«Трудные» come most difficult first', () => {
    const log = [{ k: 'words:A2:car', r: 1, t: 1 }, { k: 'words:A2:car', r: 1, t: 2 }, { k: 'words:A1:house', r: 1, t: 3 }];
    expect(filterItems(WORDS, 'cards', opts({ list: 'difficult' }), ctx([], log)).map((x) => x.en)).toEqual(['car', 'house']);
  });
  it('limits to n and shuffles only when asked', () => {
    const many = Array.from({ length: 30 }, (_, i) => W(`A1:w${i}`, `w${i}`, `с${i}`));
    const ordered = buildDeck(many, 'cards', opts({ n: 10 }), ctx());
    expect(ordered.available).toBe(30);
    expect(ordered.deck.map((x) => x.en)).toEqual(many.slice(0, 10).map((x) => x.en));
    const mixed = buildDeck(many, 'cards', opts({ n: 10, order: 'shuffle' }), ctx(), seededRng(3));
    expect(mixed.deck).toHaveLength(10);
    expect(mixed.deck.map((x) => x.en)).not.toEqual(ordered.deck.map((x) => x.en));
    expect(shuffle([1, 2, 3, 4], seededRng(1)).sort()).toEqual([1, 2, 3, 4]);
  });
  it('tag options: topics and own tags', () => {
    const progress = mapOf(P('words', 'A1:house', { tags: ['Дом'] }));
    expect(tagOptions(WORDS, progress)).toEqual(['Дом', 'Животные']);
  });
});

describe('after a run', () => {
  it('mistakesSince: wrong answers of this run only, once each', () => {
    const keys = new Set(['words:A1:cat', 'words:A1:dog']);
    const log = [
      { k: 'words:A1:cat', r: 1, t: 50 },
      { k: 'words:A1:dog', r: 1, t: 100 },
      { k: 'words:A1:dog', r: 1, t: 101 },
      { k: 'words:A1:cat', r: 3, t: 102 },
      { k: 'words:A1:house', r: 1, t: 103 },
    ];
    expect(mistakesSince(log, 100, keys)).toEqual(['words:A1:dog']);
  });
  it('empty texts say what to do next', () => {
    expect(emptyText(normalizeOptions({ list: 'favorites' }))).toMatch(/звёздочку/);
    expect(emptyText(normalizeOptions({ list: 'difficult' }))).toMatch(/Трудных слов пока нет/);
    expect(emptyText(normalizeOptions({ c: 'custom' }))).toMatch(/Своих слов пока нет/);
  });
});

describe('loadPool', () => {
  const BASE = 'http://practice.test/data/';
  const FILES = {
    'manifest.json': {
      version: 't', levels: ['A1', 'A2', 'B1'], chunkSize: 200,
      files: { levels: { A1: 'levels/A1.json', A2: 'levels/A2.json', B1: 'levels/B1.json' }, details: {}, phrasal: 'phrasal.json', colloc: 'colloc.json' },
    },
    'levels/A1.json': { level: 'A1', words: [{ id: 'A1:cat', en: 'cat', ru: 'кошка', pos: 'noun' }, { id: 'A1:dog', en: 'dog', ru: 'собака', pos: 'noun' }] },
    'levels/A2.json': { level: 'A2', words: [{ id: 'A2:car', en: 'car', ru: 'машина', pos: 'noun' }] },
    'levels/B1.json': { level: 'B1', words: [{ id: 'B1:improve', en: 'improve', ru: 'улучшать', pos: 'verb' }] },
    'phrasal.json': { groups: { particles: {}, verbs: {} }, entries: [{ id: 'pv-give-up', en: 'give up', ru: 'сдаваться', groups: ['p:UP'] }] },
    'colloc.json': {
      fields: ['id', 'en', 'ru', 'head', 'level', 'fine', 'pattern', 'ex', 'exRu', 'n'],
      rows: [
        ['c:make-a-decision', 'make a decision', 'принять решение', 'A2:car', 'A2', 'A2', 'verb+noun', 'She made a decision.', 'Она приняла решение.', 9],
        ['c:heavy-rain', 'heavy rain', 'сильный дождь', 'B1:improve', 'B1', 'B1', 'adj+noun', 'We had heavy rain.', 'Был сильный дождь.', 5],
      ],
      patterns: { 'verb+noun': 'глагол + существительное', 'adj+noun': 'прилагательное + существительное' },
    },
  };
  let fetchMock;
  beforeEach(() => {
    clearDataCache();
    clearPoolCache();
    fetchMock = vi.fn(async (url) => {
      const path = url.slice(BASE.length);
      if (!(path in FILES)) return { ok: false, status: 404, headers: { get: () => 'text/plain' }, json: async () => ({}) };
      return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => structuredClone(FILES[path]) };
    });
    configureData({ base: BASE, fetch: fetchMock });
  });
  const fetched = () => fetchMock.mock.calls.map(([u]) => u.slice(BASE.length));

  it('list all: the scope levels only', async () => {
    const col = await loadPool(normalizeOptions({ c: 'words', scope: 'A1-A2' }), { progress: new Map(), stats: new Map() });
    expect(col.items.map((x) => x.key)).toEqual(['words:A1:cat', 'words:A1:dog', 'words:A2:car']);
    expect(fetched()).not.toContain('levels/B1.json');
  });
  it('collocations load from colloc.json (and a pattern scope filters them)', async () => {
    const col = await loadPool(normalizeOptions({ c: 'colloc' }), { progress: new Map(), stats: new Map() });
    expect(col.items.map((x) => x.key)).toEqual(['colloc:c:make-a-decision', 'colloc:c:heavy-rain']);
    const o = normalizeOptions({ c: 'colloc', scope: 'adj+noun' });
    expect(filterItems(col.items, 'cards', o, { progress: new Map(), stats: new Map() }).map((x) => x.id)).toEqual(['c:heavy-rain']);
    expect(filterItems(col.items, 'sentences', normalizeOptions({ c: 'colloc' }), { progress: new Map(), stats: new Map() })).toHaveLength(2);
  });
  it('«Всё вместе» joins every collection of the chosen levels', async () => {
    const col = await loadPool(normalizeOptions({ c: 'all', scope: 'A1' }), { progress: new Map(), stats: new Map() });
    expect(new Set(col.items.map((x) => x.collection))).toEqual(new Set(['words', 'phrasal', 'colloc']));
    const inScope = filterItems(col.items, 'cards', normalizeOptions({ c: 'all', scope: 'A1' }), { progress: new Map(), stats: new Map() });
    expect(inScope.map((x) => x.key)).toEqual(['words:A1:cat', 'words:A1:dog', 'phrasal:pv-give-up']);
  });
  it("a progress list across collections loads only what its keys need", async () => {
    const progress = mapOf(P('words', 'A2:car', { fav: true }), P('phrasal', 'pv-give-up', { fav: true }));
    const col = await loadPool(normalizeOptions({ c: 'all', list: 'favorites' }), { progress, stats: new Map() });
    expect(col.items.map((x) => x.key).sort()).toEqual(['phrasal:pv-give-up', 'words:A2:car']);
    expect(fetched()).not.toContain('levels/A1.json');
    expect(fetched()).not.toContain('levels/B1.json');
  });
  it('an empty progress list loads nothing', async () => {
    const col = await loadPool(normalizeOptions({ c: 'all', list: 'difficult' }), { progress: new Map(), stats: new Map() });
    expect(col.items).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
