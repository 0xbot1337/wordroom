import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  configureData, detailsFileFor, chunkOf, getManifest, getLevel, getDetails, locate, resolveWord,
  getSearch, findLemma, levelFiles, fetchData, dataStatus, DataError,
} from '../src/lib/data.js';

const BASE = 'https://example.test/app/data/';

const MANIFEST = {
  version: 'test',
  levels: ['A1', 'B2'],
  chunkSize: 2,
  files: {
    levels: { A1: 'levels/A1.aaa.json', B2: 'levels/B2.bbb.json' },
    details: {
      A1: ['details/A1-0.x.json', 'details/A1-1.y.json'],
      B2: ['details/B2-0.z.json'],
    },
    search: 'search.s.json',
    audio: 'audio.a.json',
  },
};

const FILES = {
  'manifest.json': MANIFEST,
  'levels/A1.aaa.json': { level: 'A1', words: [{ id: 'A1:you', en: 'you' }, { id: 'A1:I', en: 'I' }, { id: 'A1:cat', en: 'cat' }] },
  'levels/B2.bbb.json': { level: 'B2', words: [{ id: 'B2:X-ray', en: 'X-ray' }] },
  'details/A1-0.x.json': { 'A1:you': { en: 'you', ipa: 'juː' }, 'A1:I': { en: 'I' } },
  'details/A1-1.y.json': { 'A1:cat': { en: 'cat', ipa: 'kæt' } },
  'details/B2-0.z.json': { 'B2:X-ray': { en: 'X-ray' } },
  'search.s.json': {
    fields: ['id', 'en', 'ru', 'level', 'pos', 'ix', 'lsrc'],
    rows: [
      ['A1:you', 'you', 'ты', 'A1', 'pron', 0, 'list'],
      ['A1:I', 'I', 'я', 'A1', 'pron', 1, 'list'],
      ['A1:cat', 'cat', 'кошка', 'A1', 'noun', 2, 'list'],
      ['B2:X-ray', 'X-ray', 'рентген', 'B2', 'noun', 0, 'freq'],
    ],
  },
};

function mockFetch(files = FILES) {
  return vi.fn(async (url) => {
    const path = url.slice(BASE.length);
    if (!(path in files)) return { ok: false, status: 404, headers: { get: () => 'text/plain' }, json: async () => ({}) };
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => structuredClone(files[path]) };
  });
}

describe('detailsFileFor (pure chunk lookup)', () => {
  it('maps a level index to its chunk file', () => {
    expect(detailsFileFor(MANIFEST, 'A1', 0)).toBe('details/A1-0.x.json');
    expect(detailsFileFor(MANIFEST, 'A1', 1)).toBe('details/A1-0.x.json');
    expect(detailsFileFor(MANIFEST, 'A1', 2)).toBe('details/A1-1.y.json');
    expect(detailsFileFor(MANIFEST, 'B2', 0)).toBe('details/B2-0.z.json');
  });

  it('returns null outside the known chunks', () => {
    expect(detailsFileFor(MANIFEST, 'A1', 4)).toBeNull();
    expect(detailsFileFor(MANIFEST, 'C1', 0)).toBeNull();
    expect(detailsFileFor(MANIFEST, 'A1', -1)).toBeNull();
    expect(detailsFileFor(MANIFEST, 'A1', 1.5)).toBeNull();
  });

  it('defaults to 200 per chunk', () => {
    const m = { files: { details: { A1: ['a', 'b', 'c'] } } };
    expect(detailsFileFor(m, 'A1', 199)).toBe('a');
    expect(detailsFileFor(m, 'A1', 200)).toBe('b');
    expect(chunkOf(401)).toBe(2);
    expect(chunkOf(5, 2)).toBe(2);
  });
});

describe('loaders', () => {
  let fetch;
  beforeEach(() => {
    fetch = mockFetch();
    configureData({ base: BASE, fetch });
  });

  it('loads the manifest once and shares in-flight requests', async () => {
    const [a, b] = await Promise.all([getManifest(), getManifest()]);
    expect(a).toBe(b);
    await getManifest();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(dataStatus.value).toMatchObject({ state: 'ready', version: 'test' });
  });

  it('finds details through the level index', async () => {
    await getLevel('A1');
    expect(await locate('A1:cat')).toEqual({ level: 'A1', ix: 2 });
    expect(await getDetails('A1:cat')).toEqual({ en: 'cat', ipa: 'kæt' });
    expect(fetch.mock.calls.map(([u]) => u.slice(BASE.length))).toContain('details/A1-1.y.json');
  });

  it('finds details through search.json when the level is not loaded', async () => {
    expect(await getDetails('B2:X-ray')).toEqual({ en: 'X-ray' });
    const loaded = fetch.mock.calls.map(([u]) => u.slice(BASE.length));
    expect(loaded).toContain('search.s.json');
    expect(loaded).not.toContain('levels/B2.bbb.json');
  });

  it('falls back to the id prefix when search.json is missing', async () => {
    const files = { ...FILES };
    delete files['search.s.json'];
    configureData({ base: BASE, fetch: mockFetch(files) });
    expect(await locate('A1:I')).toEqual({ level: 'A1', ix: 1 });
    expect(await getDetails('A1:I')).toEqual({ en: 'I' });
  });

  it('resolves a word with its level row', async () => {
    expect(await resolveWord('A1:you', { details: true })).toEqual({ id: 'A1:you', en: 'you', level: 'A1', ix: 0, details: { en: 'you', ipa: 'juː' } });
    expect(await resolveWord('A1:nope')).toBeNull();
    expect(await getDetails('A1:nope')).toBeNull();
  });

  it('looks up lemmas case-insensitively', async () => {
    expect(await findLemma('X-RAY')).toMatchObject({ id: 'B2:X-ray', level: 'B2', ix: 0 });
    expect(await findLemma('dog')).toBeNull();
    const s = await getSearch();
    expect(s.byId.size).toBe(4);
  });

  it('lists the files of a level for offline download', async () => {
    expect(await levelFiles('A1')).toEqual(['levels/A1.aaa.json', 'details/A1-0.x.json', 'details/A1-1.y.json']);
  });
});

describe('missing data', () => {
  it('reports a missing manifest with a friendly Russian message', async () => {
    configureData({ base: BASE, fetch: mockFetch({}) });
    const err = await getManifest().catch((e) => e);
    expect(err).toBeInstanceOf(DataError);
    expect(err.code).toBe('missing');
    expect(err.message).toMatch(/Словарь/);
    expect(dataStatus.value.state).toBe('missing');
  });

  it('treats an HTML fallback page as missing', async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, headers: { get: () => 'text/html; charset=utf-8' }, json: async () => { throw new Error('html'); } }));
    configureData({ base: BASE, fetch });
    await expect(getManifest()).rejects.toMatchObject({ code: 'missing' });
  });

  it('reports network failures', async () => {
    configureData({ base: BASE, fetch: vi.fn(async () => { throw new TypeError('Failed to fetch'); }) });
    const err = await fetchData('levels/A1.aaa.json').catch((e) => e);
    expect(err.code).toBe('network');
    expect(err.message).toMatch(/соединения/);
  });

  it('does not cache failures', async () => {
    let fail = true;
    const fetch = vi.fn(async () => {
      if (fail) throw new TypeError('offline');
      return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => MANIFEST };
    });
    configureData({ base: BASE, fetch });
    await expect(getManifest()).rejects.toMatchObject({ code: 'network' });
    fail = false;
    await expect(getManifest()).resolves.toMatchObject({ version: 'test' });
  });
});
