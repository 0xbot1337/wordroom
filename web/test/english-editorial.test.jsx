import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'preact';
import {
  configureData, getLevel, getSearch, getDetails, getGloss, locate, resolveWord,
  getColloc, getPhrasal, getPlacement, getRelations,
} from '../src/lib/data.js';
import { starter, contrasts } from '../src/lib/english-starter.js';
import { phrases, phraseContrasts } from '../src/lib/english-phrases.js';
import { needsEnglishReview } from '../src/lib/english-review.js';
import { normalize } from '../src/lib/normalize.js';
import { setContent } from '../src/lib/content.js';
import { adaptWord, adaptPhrasal, adaptColloc, collocRows, resolveItems } from '../src/study/adapters.js';
import { buildCloze, clozeSamples } from '../src/study/cloze.js';
import { toSession } from '../src/study/engine.js';
import { WordDetails } from '../src/study/WordDetails.jsx';
import { clearDetailsCache } from '../src/study/details.js';
import { buildLearnPlan, parseLearnQuery } from '../src/views/learn/plan.js';

const read = (file) => JSON.parse(readFileSync('public/data/' + file, 'utf8'));
const manifest = read('manifest.json');
const { files } = manifest;
const source = read(files.levels.A1).words;
const pending = [
  'A1:of', 'A1:for', 'A1:like', 'A1:look', 'A1:open', 'A1:well', 'A1:kind',
  'c:get-to', 'c:go-on', 'c:be-about',
];
const base = 'https://local.test/data/';
const root = document.createElement('div');
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
  configureData({ base, fetch: async (url) => ({ ok: true, json: async () => read(url.slice(base.length)) }) });
});
afterEach(() => {
  render(null, root);
  vi.unstubAllGlobals();
  setContent([]);
  clearDetailsCache();
  configureData();
});

describe('English editorial overlay on the shipped manifest', () => {
  it('keeps every source offset, including A1+ words moved across chunk boundaries', async () => {
    const s = await getSearch();
    const { col } = s;
    const offsets = await Promise.all(source.map((w) => locate(w.id)));
    expect(offsets.map((loc) => loc.ix)).toEqual(source.map((_, ix) => ix));
    const { words } = await getLevel('A1');
    expect(words.length).toBe(source.length - 7);
    expect(words.map((w) => s.byId.get(w.id)[col.ix])).toEqual(words.map((_, i) => i));
    expect((await getLevel('A1', { dictionary: true })).words.map((w) => w.id)).toEqual(source.map((w) => w.id));
    const hello = await resolveWord('A1:hello', { details: true });
    expect(hello.ix).toBeGreaterThanOrEqual(manifest.chunkSize);
    expect(hello.details.senses[0].senseId).toBe('A1:hello/interj');
    expect(await resolveWord('A1:May')).toMatchObject({ en: 'May' });
    expect(await resolveWord('A1:may')).toMatchObject({ en: 'may', pos: 'modal' });
  });

  it('teaches a coherent focus in every starter row and keeps other senses out of rotating exercises', async () => {
    const { words } = await getLevel('A1', { dictionary: true });
    const [s, gloss] = await Promise.all([getSearch(), getGloss()]);
    const ids = new Set();
    expect(starter.size).toBe(165);
    for (const w of words.filter((w) => starter.has(w.id))) {
      const row = s.byId.get(w.id);
      expect([row[s.col.ru], row[s.col.pos]], w.id).toEqual([w.ru, w.pos]);
      const d = await getDetails(w.id);
      expect(d.senses[0]).toMatchObject({ senseId: w.senseId, pos: w.pos, ru: w.ru, def: gloss[w.id] });
      expect(d.examples).toEqual([{ en: w.ex, ru: w.exRu, src: 'wordroom' }]);
      expect(w.exRu).toMatch(/[а-яё]/i);
      for (const sense of d.senses) {
        expect(ids.has(sense.senseId), sense.senseId).toBe(false);
        ids.add(sense.senseId);
      }
      const item = adaptWord(w);
      const details = await item.details();
      expect(clozeSamples(item, { details }), w.id).toHaveLength(1);
      expect(buildCloze(item, { details, rotate: '2026-12-19' })?.answer.toLowerCase(), w.id).toBe(w.en.toLowerCase());
      expect(item.variants).toEqual([]);
    }
    expect(ids.size).toBe(starter.size + [...contrasts.values()].flat().length);
    expect((await getDetails('A1:the')).synonyms).toBeUndefined();
    const rel = await getRelations();
    expect(rel.types).toContain('syn');
    expect((rel.adj['A1:the'] ?? []).some(([type]) => rel.types[type] === 'syn')).toBe(false);
  });

  it('introduces 14 batches of ten in context on the daily and scoped A1 paths', async () => {
    const settings = { level: 'A1', dailyContent: ['words'], dailyNew: 10, dailyMinutes: 15 };
    const expected = [...starter.keys()].filter((id) => !needsEnglishReview(id));
    expect(expected.slice(0, 3)).toEqual(['A1:hello', 'A1:I', 'A1:am']);
    for (const route of [{}, { level: 'A1' }]) {
      const items = new Map();
      for (let day = 0; day < 14; day++) {
        const { queue } = await buildLearnPlan({ items, settings, query: parseLearnQuery(route) });
        const ids = queue.fresh.map((x) => x.id);
        expect(ids, 'day ' + day).toEqual(expected.slice(day * 10, day * 10 + 10));
        for (const id of ids) items.set('words:' + id, { c: 'words', id, status: 'known' });
      }
    }
  });

  it('keeps all ten pending IDs out of study, placement and old queues while retaining reference entries', async () => {
    const { words } = await getLevel('A1');
    const { rows } = collocRows(await getColloc());
    const test = await getPlacement();
    expect([...words, ...rows, ...test.items, ...test.colloc, ...test.phrasal].filter((r) => pending.includes(r.id))).toEqual([]);
    const dict = collocRows(await getColloc({ dictionary: true }));
    for (const id of pending) {
      expect(needsEnglishReview(id)).toBe(true);
      if (id.startsWith('c:')) {
        expect(dict.rows.find((row) => row.id === id)).toMatchObject({ ru: phrases.get(id).ru, ex: phrases.get(id).ex });
        expect(phraseContrasts.get(id).ex[0].en).toBeTruthy();
      } else {
        expect((await resolveWord(id, { dictionary: true })).ru).toBe(starter.get(id).ru);
        expect((await getDetails(id)).senses.length).toBeGreaterThan(1);
      }
    }
    const keys = pending.map((id) => (id.startsWith('c:') ? 'colloc:' : 'words:') + id);
    keys.push('words:A1:the');
    const items = await resolveItems(keys);
    expect([...items.keys()]).toEqual(['words:A1:the']);
    const session = toSession(keys, { keep: (k) => items.has(k) });
    expect(session.queue.map((q) => q.key)).toEqual(['words:A1:the']);
  });

  it('accounts for exactly the live overlap, with symmetric links and distinct keys even for shared senses', async () => {
    const phrasal = await getPhrasal();
    const verbs = new Map(phrasal.entries.map((v) => [normalize(v.en), v]));
    const { rows } = collocRows(await getColloc({ dictionary: true }));
    const pairs = rows.filter((row) => verbs.has(normalize(row.en)));
    expect(pairs).toHaveLength(176);
    expect([...phrases.values()].filter((r) => r.other)).toHaveLength(pairs.length * 2);
    const ids = new Set();
    let distinct = 0;
    for (const row of pairs) {
      const verb = verbs.get(normalize(row.en));
      expect(phrases.get(row.id).other).toBe(verb.id);
      expect(phrases.get(verb.id).other).toBe(row.id);
      expect(row.senseId).toBeTruthy();
      expect(verb.senseId).toBeTruthy();
      expect(verb.sentenceHint).toBe(verb.ru);
      if (verb.senseId === row.senseId) expect(verb.ru).toBe(row.ru);
      else distinct++;
      const c = adaptColloc(row);
      const pv = adaptPhrasal(verb, phrasal);
      expect(c.key).toBe('colloc:' + row.id);
      expect(pv.key).toBe('phrasal:' + verb.id);
      for (const item of [c, pv]) {
        expect(item.ex).toBeTruthy();
        expect(item.exRu).toMatch(/[а-яё]/i);
        expect(clozeSamples(item, { details: await item.details() })).toHaveLength(1);
      }
      ids.add(row.senseId);
      ids.add(verb.senseId);
    }
    expect(distinct).toBe(44);
    expect(ids.size).toBe(pairs.length + distinct);
    for (const slug of ['live-in', 'go-out', 'take-off', 'give-up']) {
      expect(phrases.get('c:' + slug).senseId).not.toBe(phrases.get('pv-' + slug).senseId);
    }
  });

  it('applies public corrections last without mutating the registry', async () => {
    const original = starter.get('A1:hello').ru;
    setContent([{ scope: 'word:A1:hello', original, replacement: 'привет' }]);
    expect((await resolveWord('A1:hello')).ru).toBe('привет');
    expect((await getDetails('A1:hello')).senses[0].ru).toBe('привет');
    expect(starter.get('A1:hello').ru).toBe(original);
  });

  it('links from a pending dictionary page and back inside the sheet', async () => {
    render(<WordDetails collection="colloc" id="c:go-on" />, root);
    await vi.waitFor(() => expect(root.querySelector('.wd-head__word')).toBeTruthy());
    expect(root.textContent).toContain('Значение на проверке');
    expect(root.textContent).toContain('go on holiday');
    expect(root.querySelector('a[href="#/word/pv-go-on?c=phrasal"]')).toBeTruthy();
    const onOpenItem = vi.fn();
    render(<WordDetails key="pv" collection="phrasal" id="pv-go-on" variant="sheet" onOpenItem={onOpenItem} />, root);
    await vi.waitFor(() => expect(root.querySelector('[data-sense-id="c:go-on/focus"] button')).toBeTruthy());
    root.querySelector('[data-sense-id="c:go-on/focus"] button').click();
    expect(onOpenItem).toHaveBeenCalledWith('colloc:c:go-on');
  });
});
