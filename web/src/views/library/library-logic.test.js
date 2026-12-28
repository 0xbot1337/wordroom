// Library logic: ranking, filters, sorts, URL state, the 50 ms budget, backup/import (LWW), CSV.
import { describe, it, expect, beforeEach } from 'vitest';
import { createStorage } from '../../lib/storage.js';
import * as store from '../../lib/store.js';
import {
  entriesFromSearch, runSearch, matchTier, stateFromQuery, queryFromState, lastStudiedMap, activeFilterCount, makeEntry,
} from './search.js';
import { buildBackup, parseBackup, previewImport, applyBackup, buildCsv, csvCell, BackupError } from './backup.js';
import { validateDraft, findCustomDuplicate } from './CustomWordDialog.jsx';

const SEARCH = {
  fields: ['id', 'en', 'ru', 'level', 'pos', 'ix', 'lsrc'],
  rows: [
    ['A1:go', 'go', 'идти; ехать', 'A1', 'verb', 0, 'wordroom'],
    ['A1:good', 'good', 'хороший', 'A1', 'adj', 1, 'wordroom'],
    ['B1:ago', 'ago', 'тому назад', 'B1', 'adv', 0, 'cefrj'],
    ['B2:goal', 'goal', 'цель; гол', 'B2', 'noun', 0, 'cefrj'],
    ['C2:gourd', 'gourd', 'тыква (сосуд)', 'C2', 'noun', 0, 'freq'],
    ['A2:target', 'target', 'мишень; цель', 'A2', 'noun', 0, 'wordroom'],
    ['A1:of', 'of', 'из; родительный падеж (a cup of tea)', 'A1', 'prep', 2, 'wordroom'],
  ],
};

const ids = (res) => res.results.map((e) => e.id);

describe('search ranking', () => {
  const entries = entriesFromSearch(SEARCH);

  it('finds the headword of an inflection or another spelling', () => {
    const forms = { went: 'A1:go', goo: 'A1:go', good: 'A1:go' };
    const went = runSearch(entries, { query: 'Went', forms });
    expect(ids(went)).toEqual(['A1:go']);
    expect(went.form.en).toBe('go');
    expect(ids(runSearch(entries, { query: 'goo', forms }))).toEqual(['A1:go', 'A1:good']);
    expect(runSearch(entries, { query: 'good', forms }).form).toBe(null); // a headword of its own
    expect(runSearch(entries, { query: 'constructor', forms }).total).toBe(0);
    expect(runSearch(entries, { query: 'went', forms, filters: { levels: ['C2'] } }).total).toBe(0);
  });

  it('ranks exact > prefix > substring on English', () => {
    expect(ids(runSearch(entries, { query: 'go' }))).toEqual(['A1:go', 'A1:good', 'B2:goal', 'C2:gourd', 'B1:ago']);
  });

  it('searches Russian alternatives with normalize (case, ё)', () => {
    expect(ids(runSearch(entries, { query: 'Цель' }))).toEqual(['A2:target', 'B2:goal']); // both exact: frequency order
    expect(ids(runSearch(entries, { query: 'тыква' }))).toEqual(['C2:gourd']);
  });

  it('ignores English inside Russian parenthesised comments', () => {
    expect(ids(runSearch(entries, { query: 'cup' }))).toEqual([]);
  });

  it('tiers', () => {
    const e = makeEntry({ c: 'words', id: 'x', en: 'Take off', ru: 'взлетать; снимать' });
    expect(matchTier(e, 'take off')).toBe(0);
    expect(matchTier(e, 'take')).toBe(1);
    expect(matchTier(e, 'off')).toBe(2);
    expect(matchTier(e, 'снимать')).toBe(0);
    expect(matchTier(e, 'сним')).toBe(1);
    expect(matchTier(e, 'лет')).toBe(2);
    expect(matchTier(e, 'zzz')).toBe(-1);
  });

  it('filters by level, pos, level source and status', () => {
    expect(ids(runSearch(entries, { filters: { levels: ['A1'] } }))).toEqual(['A1:go', 'A1:good', 'A1:of']);
    expect(ids(runSearch(entries, { filters: { pos: 'noun' } }))).toEqual(['A2:target', 'B2:goal', 'C2:gourd']);
    expect(ids(runSearch(entries, { filters: { lsrc: 'estimated' } }))).toEqual(['C2:gourd']);
    expect(ids(runSearch(entries, { filters: { lsrc: 'listed' } }))).not.toContain('C2:gourd');
    const ctx = { statusOf: (k) => (k === 'words:B1:ago' ? 'known' : 'new') };
    expect(ids(runSearch(entries, { filters: { status: 'known' }, ctx }))).toEqual(['B1:ago']);
    const fav = { progressOf: (k) => (k === 'words:A2:target' ? { fav: true } : null) };
    expect(ids(runSearch(entries, { filters: { list: 'favorites' }, ctx: fav }))).toEqual(['A2:target']);
  });

  it('sorts by frequency (level order without rank), A–Z, level, recently studied', () => {
    expect(ids(runSearch(entries, { sort: 'freq' })).slice(0, 3)).toEqual(['A1:go', 'A1:good', 'A1:of']);
    expect(ids(runSearch(entries, { sort: 'az' }))).toEqual(['B1:ago', 'A1:go', 'B2:goal', 'A1:good', 'C2:gourd', 'A1:of', 'A2:target']);
    const last = lastStudiedMap([{ k: 'words:B2:goal', t: 5 }, { k: 'words:A1:of', t: 9 }, { k: 'words:B2:goal', t: 7 }]);
    expect(last.get('words:B2:goal')).toBe(7);
    expect(ids(runSearch(entries, { sort: 'recent', ctx: { lastStudied: (k) => last.get(k) } })).slice(0, 2)).toEqual(['A1:of', 'B2:goal']);
  });

  it('uses rank and ipa when search.json has them', () => {
    const e = entriesFromSearch({ fields: ['id', 'en', 'ru', 'level', 'pos', 'ix', 'lsrc', 'rank', 'ipa'], rows: [['B1:a', 'a', 'а', 'B1', 'det', 0, 'cefrj', 5, 'ə'], ['A1:b', 'b', 'б', 'A1', 'noun', 0, 'cefrj', 50, '']] });
    expect(ids(runSearch(e, { sort: 'freq' }))).toEqual(['B1:a', 'A1:b']);
    expect(e[0].ipa).toBe('ə');
  });

  it('stays within 50 ms per keystroke on 21 000 entries', () => {
    const rows = [];
    const syll = ['ta', 'ro', 'mi', 'ke', 'lu', 'sa', 'po', 'ne', 'di', 'ga'];
    const ru = ['дом', 'река', 'мысль', 'свет', 'лес', 'путь', 'сила', 'знать', 'город', 'время'];
    for (let i = 0; i < 21000; i += 1) {
      const en = syll[i % 10] + syll[(i / 10 | 0) % 10] + syll[(i / 100 | 0) % 10] + (i > 9999 ? syll[(i / 1000 | 0) % 10] : '');
      rows.push([`C2:${en}${i}`, en, `${ru[i % 10]}; ${ru[(i / 7 | 0) % 10]}ный`, ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'][i % 6], i % 2 ? 'noun' : 'verb', i, i % 3 ? 'freq' : 'cefrj']);
    }
    const big = entriesFromSearch({ fields: SEARCH.fields, rows });
    const ctx = { statusOf: () => 'new', progressOf: () => null }; // memoised in the view
    runSearch(big, { query: '', ctx }); // warm-up: builds the frequency order once
    // Keystroke sequences as typed (debounced input); best of 3 runs to ignore a busy machine.
    const sequences = [['t', 'ta', 'tar', 'taro'], ['д', 'до', 'дом'], ['ный'], ['xyz'], ['ro', 'rom']];
    let worst = Infinity;
    for (let run = 0; run < 3; run += 1) {
      let w = 0;
      for (const seq of sequences) {
        for (const q of seq) w = Math.max(w, runSearch(big, { query: q, filters: { levels: ['B1', 'B2'] }, sort: 'freq', ctx }).ms);
      }
      worst = Math.min(worst, w);
    }
    expect(worst).toBeLessThan(50);
  });
});

describe('URL state', () => {
  it('round-trips and drops defaults and junk', () => {
    const s = stateFromQuery({ q: 'go', lv: 'B1,A1,X9', st: 'known', src: 'listed', sort: 'az', c: 'phrasal', pos: 'verb' });
    expect(s.levels).toEqual(['B1', 'A1']);
    expect(queryFromState(s)).toEqual({ q: 'go', lv: 'A1,B1', pos: 'verb', st: 'known', src: 'listed', c: 'phrasal', sort: 'az' });
    expect(queryFromState(stateFromQuery({ st: 'bogus', sort: 'nope' }))).toEqual({});
    expect(stateFromQuery({}, 'mine').c).toBe('custom');
    expect(activeFilterCount(s)).toBe(4);
  });
});

describe('custom word validation', () => {
  it('requires en (Latin) and ru, detects own duplicates', () => {
    expect(validateDraft({ en: '', ru: '' })).toEqual({ en: expect.any(String), ru: expect.any(String) });
    expect(validateDraft({ en: 'кот', ru: 'кот' }).en).toMatch(/латиницей/);
    expect(validateDraft({ en: 'figure out', ru: 'понять' })).toEqual({});
    const map = new Map([['custom:1', { c: 'custom', id: '1', en: 'Figure  out', ru: 'понять' }]]);
    expect(findCustomDuplicate(map, 'figure out')?.id).toBe('1');
    expect(findCustomDuplicate(map, 'figure out', '1')).toBeNull();
  });
});

describe('backup and import', () => {
  beforeEach(async () => {
    store.__resetStore({ storage: createStorage({ memory: true }) });
    await store.load();
  });

  it('exports every synced key and no device-local data', () => {
    store.updateItem('words', 'A1:go', { status: 'known' });
    store.setAuth({ token: 'secret', user: { id: 1 } });
    const b = buildBackup({ progress: store.progress.value, settings: store.settings.value, daily: store.daily.value, focus: store.focus.value, reviews: store.reviews.value });
    expect(Object.keys(b.items)).toEqual(['p:words:A1:go']);
    expect(JSON.stringify(b)).not.toContain('secret');
    expect(b.app).toBe('wordroom');
  });

  it('rejects files that are not backups', () => {
    expect(() => parseBackup('nope')).toThrow(BackupError);
    expect(() => parseBackup('{"a":1}')).toThrow(/не резервная копия/);
    expect(() => parseBackup(JSON.stringify({ app: 'wordroom', format: 99, items: {} }))).toThrow(/новой версией/);
  });

  it('merges with last-writer-wins and marks imported keys for sync', () => {
    const local = store.updateItem('words', 'A1:go', { status: 'review', fav: true });
    store.updateItem('words', 'A1:good', { status: 'learning' });
    const file = JSON.stringify({
      app: 'wordroom',
      format: 2,
      items: {
        'p:words:A1:go': { status: 'known', updatedAt: local.updatedAt - 1000 }, // older: ignored
        'p:words:A1:good': { status: 'known', updatedAt: Date.now() + 60_000 }, // newer: applied
        'p:custom:abc': { en: 'figure out', ru: 'понять', kind: 'phrasal', updatedAt: 5 }, // new
        'p:bogus:x': { status: 'known', updatedAt: 9 }, // unknown collection: dropped
        settings: {},
      },
      settings: { level: 'B2', updatedAt: Date.now() + 60_000 },
      reviews: [{ k: 'words:A1:go', r: 3, t: 1000, mode: 'card', ms: 10 }, { k: 'bad', r: 9, t: 1 }],
    });
    const b = parseBackup(file);
    expect(b.items).toHaveLength(3);
    const pv = previewImport(b, { progress: store.progress.value, settings: store.settings.value, daily: store.daily.value, focus: store.focus.value, reviews: store.reviews.value });
    expect(pv).toMatchObject({ total: 3, added: 1, newer: 1, older: 1, custom: 1, reviews: 1, settings: true });
    const res = applyBackup(b);
    expect(res).toMatchObject({ items: 2, settings: true, reviews: 1 });
    expect(store.getItem('words', 'A1:go').status).toBe('review');
    expect(store.getItem('words', 'A1:good').status).toBe('known');
    expect(store.getItem('custom', 'abc')).toMatchObject({ en: 'figure out', kind: 'phrasal', c: 'custom', id: 'abc' });
    expect(store.settings.value.level).toBe('B2');
    expect(store.syncMeta.value.pending).toEqual(expect.arrayContaining(['p:words:A1:good', 'p:custom:abc', 'settings']));
    // importing the same file again: applied items now carry a fresh local stamp, so only the
    // value dated in the future (clock skew) still wins
    expect(applyBackup(parseBackup(file)).items).toBe(1);
  });
});

describe('CSV', () => {
  it('escapes cells and guards formulas', () => {
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
  });

  it('lists learner words with dictionary data, BOM and «;»', () => {
    const items = [
      { c: 'words', id: 'A1:go', status: 'review', fav: true, hard: false, card: { due: '2026-12-10T10:00:00Z' }, notes: {} },
      { c: 'words', id: 'A1:good', status: 'new', fav: false, hard: false, card: null },
      { c: 'custom', id: 'u1', status: 'new', en: 'figure out', ru: 'понять; выяснить', kind: 'phrasal', example: 'I figured it out.' },
    ];
    const lookup = (k) => (k === 'words:A1:go' ? { en: 'go', ru: 'идти; ехать', pos: 'verb', level: 'A1', lsrc: 'wordroom' } : null);
    const csv = buildCsv(items, lookup);
    expect(csv.startsWith('﻿Слово;Перевод')).toBe(true);
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(3); // header + go + figure out (good is untouched)
    expect(lines[1]).toBe('figure out;"понять; выяснить";фразовый глагол;;Мои слова;Новое;;;;I figured it out.;;custom:u1');
    expect(lines[2]).toBe('go;"идти; ехать";глагол;A1;Слова;Повторяю;да;;2026-12-10;;;words:A1:go');
  });
});
