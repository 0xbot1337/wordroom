import { describe, it, expect, beforeEach, vi } from 'vitest';
import { convertV1, runMigrationV1, readV1, legacyStatus, V1_KEYS } from '../src/lib/migrate-v1.js';
import { createStorage } from '../src/lib/storage.js';
import * as store from '../src/lib/store.js';
import { State } from '../src/lib/srs.js';

const TODAY = '2026-12-07';

// Realistic old-site localStorage (spec/legacy-app.md §4).
const OLD = {
  [V1_KEYS.words]: JSON.stringify({
    cards: {
      'A1:you': {
        status: 'review', stage: 2, first: '2026-11-01', introduced: true, due: '2026-12-05', attempts: 5, mistakes: 1,
        reviewReason: 'hard',
        memory: { version: 1, successes: 3, interval: 7, lapses: 1, lastReview: '2026-11-28', outcome: 'correct' },
      },
      'A1:I': { mastered: true, stage: 0, first: '2026-10-02', attempts: 2 },
      'A2:apple': { stage: -1, first: '2026-12-06', due: '2026-12-07', attempts: 1, mistakes: 1, reviewReason: 'again' },
      'B1:according to': { status: 'paused', stage: 0, first: '2026-11-20', attempts: 3 },
      'custom:6f1c2a9e-1111-4c4c-9a9a-123456789abc': { status: 'learning', stage: -1, first: '2026-12-01', due: '2026-12-08', attempts: 1 },
    },
    details: {
      'A1:you': {
        favorite: true,
        notes: { association: 'ю — ты', memory: '', personalExample: 'You are kind.', source: '' },
        tags: ['местоимения', 'база'],
        register: ['informal', 'bogus'],
        lexical: { synonyms: ['thou'], stress: 'ˈjuː', examples: [{ en: 'You win.', ru: 'Ты победил.' }] },
        practicePhrase: 'you and me',
      },
      'A1:cat': { favorite: true },
      'custom:gone': { favorite: true },
    },
    custom: [
      { id: 'custom:6f1c2a9e-1111-4c4c-9a9a-123456789abc', en: 'gizmo', ru: 'штуковина', pos: 'существительное', lexical: {}, custom: true, example: 'What a gizmo!', level: 'B1' },
    ],
    level: 'A1-A2', limit: 10, quizSize: 10, dailyTag: '',
  }),
  [V1_KEYS.phrasal]: JSON.stringify({
    cards: { 'pv-give-up': { status: 'known', first: '2026-11-11', attempts: 1 } },
    details: {},
    custom: [{ id: 'custom:ph-1', en: 'chill out', ru: 'расслабиться', pos: 'phrasal', groups: ['p:OUT'] }],
    level: 'all',
  }),
  [V1_KEYS.images]: 'not json',
  [V1_KEYS.plan]: JSON.stringify({ settings: { new: 20, review: 10 }, days: {} }),
  [V1_KEYS.speech]: JSON.stringify({ voice: 'bella', rate: 1.1 }),
  [V1_KEYS.music]: JSON.stringify({ track: 'deep', volume: 0.3 }),
  [V1_KEYS.dashboard]: JSON.stringify({
    name: 'Аня', goal: 'B2 к лету', duration: 45, words: 20, theme: 'light', quickNote: 'выучить 10 слов',
    notes: [{ text: 'заметка', created: '2026-11-01T10:00:00.000Z' }], days: { '2026-11-01': { focusSessions: 2 } }, seenIntro: true,
  }),
  [V1_KEYS.theme]: 'light',
};

function fakeLocalStorage(data) {
  const map = new Map(Object.entries(data));
  return {
    map,
    getItem: vi.fn((k) => (map.has(k) ? map.get(k) : null)),
    setItem: vi.fn((k, v) => map.set(k, String(v))),
    removeItem: vi.fn((k) => map.delete(k)),
    clear: vi.fn(() => map.clear()),
  };
}

const byKey = (items) => Object.fromEntries(items.map((it) => [`${it.c}:${it.id}`, it]));

describe('convertV1', () => {
  const out = convertV1(readV1(fakeLocalStorage(OLD)), { today: TODAY });
  const items = byKey(out.items);

  it('finds the old data and counts items per collection', () => {
    expect(out.found).toBe(true);
    expect(out.counts).toEqual({ words: 5, phrasal: 1, images: 0, custom: 2 });
  });

  it('converts a reviewed word with memory into an FSRS review card', () => {
    const you = items['words:A1:you'];
    expect(you.status).toBe('review');
    expect(you.card.state).toBe(State.Review);
    expect(you.card.stability).toBe(7);
    expect(you.card.reps).toBe(3);
    expect(you.card.lapses).toBe(1);
    expect(new Date(you.card.due).getTime()).toBe(new Date(2026, 11, 5).getTime());
    expect(you.firstSeen).toBe('2026-11-01');
    expect(you.legacy).toEqual({ attempts: 5, mistakes: 1 });
    expect(you).toMatchObject({ hard: true, hardAuto: true });
  });

  it('keeps user annotations', () => {
    const you = items['words:A1:you'];
    expect(you.fav).toBe(true);
    expect(you.notes).toEqual({ association: 'ю — ты', memory: '', personalExample: 'You are kind.', source: '' });
    expect(you.tags).toEqual(['местоимения', 'база']);
    expect(you.registers).toEqual(['informal']);
    expect(you.lists.synonyms).toEqual(['thou']);
    expect(you.lists.antonyms).toEqual([]);
    expect(you.lexical).toEqual({ stress: 'ˈjuː', examples: [{ en: 'You win.', ru: 'Ты победил.' }] });
    expect(you.practicePhrase).toBe('you and me');
  });

  it('derives statuses like the old site', () => {
    expect(items['words:A1:I'].status).toBe('known');
    expect(items['words:A1:I'].card).toBeNull();
    expect(items['words:A2:apple'].status).toBe('learning');
    expect(items['words:A2:apple'].card.state).toBe(State.Learning);
    expect(items['words:B1:according to'].status).toBe('paused');
    expect(items['words:B1:according to'].card).toBeNull();
    expect(items['phrasal:pv-give-up'].status).toBe('known');
    expect(legacyStatus(undefined)).toBe('new');
  });

  it('keeps favourites of words never studied', () => {
    expect(items['words:A1:cat']).toMatchObject({ status: 'new', card: null, fav: true });
  });

  it('turns custom words into the custom collection', () => {
    const gizmo = items['custom:6f1c2a9e-1111-4c4c-9a9a-123456789abc'];
    expect(gizmo).toMatchObject({ en: 'gizmo', ru: 'штуковина', pos: 'noun', kind: 'word', origin: 'words', level: 'B1', status: 'learning' });
    expect(gizmo.example).toBe('What a gizmo!');
    const chill = items['custom:ph-1'];
    expect(chill).toMatchObject({ en: 'chill out', pos: 'phrasal', kind: 'phrasal', origin: 'phrasal', groups: ['p:OUT'] });
    expect(items['custom:gone']).toBeUndefined();
  });

  it('carries settings and focus data over', () => {
    expect(out.settings).toEqual({
      level: 'A1', voice: 'bella', rate: 1.1, music: { track: 'deep', volume: 0.3 }, dailyNew: 20, name: 'Аня', onboardingDone: true,
    });
    expect(out.settings.theme).toBeUndefined(); // the old site always stored 'light'
    expect(out.focus).toMatchObject({ goal: 'B2 к лету', duration: 45, quickNote: 'выучить 10 слов', seenIntro: true });
    expect(out.focus.notes).toEqual([{ text: 'заметка', created: '2026-11-01T10:00:00.000Z' }]);
  });

  it('migrates an explicit dark theme', () => {
    const dark = convertV1({ ...readV1(fakeLocalStorage({})), theme: 'dark' }, { today: TODAY });
    expect(dark.settings.theme).toBe('dark');
  });

  it('reports nothing for an empty browser', () => {
    const empty = convertV1(readV1(fakeLocalStorage({})), { today: TODAY });
    expect(empty.found).toBe(false);
    expect(empty.items).toEqual([]);
  });
});

describe('runMigrationV1', () => {
  beforeEach(() => {
    store.__resetStore({ storage: createStorage({ memory: true }) });
  });

  it('imports once, is idempotent and never touches the old keys', async () => {
    await store.load();
    const ls = fakeLocalStorage(OLD);
    const snapshot = new Map(ls.map);

    const first = await runMigrationV1({ localStorage: ls, today: TODAY });
    expect(first.status).toBe('done');
    expect(first.migrated).toBe(8);
    expect(store.getItem('words', 'A1:you').status).toBe('review');
    expect(store.getItem('custom', '6f1c2a9e-1111-4c4c-9a9a-123456789abc').en).toBe('gizmo');
    expect(store.settings.value.migratedFromV1).toBe(true);
    expect(store.settings.value.voice).toBe('bella');
    expect(store.focus.value.goal).toBe('B2 к лету');

    const again = await runMigrationV1({ localStorage: ls, today: TODAY });
    expect(again.status).toBe('skipped');
    expect(store.progress.value.size).toBe(8);

    expect(ls.setItem).not.toHaveBeenCalled();
    expect(ls.removeItem).not.toHaveBeenCalled();
    expect(ls.clear).not.toHaveBeenCalled();
    expect(ls.map).toEqual(snapshot);
  });

  it('persists the result to storage', async () => {
    const storage = createStorage({ memory: true });
    store.__resetStore({ storage });
    await store.load();
    await runMigrationV1({ localStorage: fakeLocalStorage(OLD), today: TODAY });
    const saved = await storage.get('p:words:A1:you');
    expect(saved.status).toBe('review');
    expect((await storage.get('settings')).migratedFromV1).toBe(true);
    // a fresh load sees the same data and does not migrate again
    store.__resetStore({ storage });
    await store.load();
    expect(store.getItem('words', 'A1:you').card.stability).toBe(7);
    expect((await runMigrationV1({ localStorage: fakeLocalStorage(OLD), today: TODAY })).status).toBe('skipped');
  });

  it('does not overwrite progress or settings made in the new app', async () => {
    await store.load();
    store.updateItem('words', 'A1:you', { status: 'known' });
    store.updateSettings({ voice: 'heart', dailyNew: 5 });
    const res = await runMigrationV1({ localStorage: fakeLocalStorage(OLD), today: TODAY });
    expect(res.migrated).toBe(7);
    expect(store.getItem('words', 'A1:you').status).toBe('known');
    expect(store.settings.value.voice).toBe('heart');
    expect(store.settings.value.dailyNew).toBe(5);
    expect(store.settings.value.migratedFromV1).toBe(true);
  });

  it('does nothing without old data', async () => {
    await store.load();
    const res = await runMigrationV1({ localStorage: fakeLocalStorage({}), today: TODAY });
    expect(res.status).toBe('nothing');
    expect(store.progress.value.size).toBe(0);
  });
});
