// The menu, the list of features (the guide and the search print it) and the walks to them.
import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import * as store from '../src/lib/store.js';
import { createStorage } from '../src/lib/storage.js';
import { compilePath } from '../src/lib/router.js';
import { routes } from '../src/routes.js';
import { GERMAN_HUBS, HUBS, SECTION, hubOf, itemActive } from '../src/shell/nav.js';
import { FEATURES, GERMAN_FEATURES, placeOf, searchFeatures, stepsTo } from '../src/lib/features.js';
import { HINTS, REPETITION, ROUTINE, SHORTCUTS } from '../src/views/guide/guide-data.js';
import { GERMAN_TOUR, TOUR_STEPS, finishTour, nextStep, startTour, tour } from '../src/views/guide/tour.js';

const sources = Object.values(import.meta.glob(['../src/**/*.jsx', '!../src/**/*.test.jsx'], { query: '?raw', import: 'default', eager: true })).join('\n');
const table = routes.map((r) => compilePath(r.path));
const opens = (path) => table.some((r) => r.re.test(path.split('?')[0]));
/** Is a selector of a walk written somewhere in the markup? */
const written = (selector) => [...selector.matchAll(/\.([a-z][\w-]*)|\[([a-z-]+)="([^"]+)"\]/g)].every(([, cls, attr, value]) =>
  (cls ? new RegExp(`['"\`\\s]${cls}['"\`\\s]`).test(sources) : attr === 'data-nav' || new RegExp(`${attr === 'data-feature' ? '(data-)?feature' : attr}="${value}"`).test(sources)));

describe('menu', () => {
  it('has five hubs in English, the same five in German, and every address opens', () => {
    expect(HUBS.map((h) => h.label)).toEqual(['Сегодня', 'Учиться', 'Словарь', 'Экзамены', 'Профиль']);
    expect(GERMAN_HUBS.map((h) => h.id)).toEqual(['today', 'study', 'words', 'exams', 'profile']);
    const all = [...HUBS, ...GERMAN_HUBS].flatMap((h) => [h, ...h.items]);
    expect(all.filter((x) => !opens(x.path)).map((x) => x.path)).toEqual([]);
    for (const x of all) expect([x.label, Boolean(x.icon)]).toEqual([expect.any(String), true]);
    for (const s of Object.values(SECTION)) expect(s.text).toBeTruthy();
  });

  it('gathers the settings, statistics, subscription, guide and sources in the profile', () => {
    expect(HUBS.at(-1).items.map((i) => i.label)).toEqual(['Обзор', 'Статистика', 'Настройки', 'Оформление', 'Тест уровня', 'Подписка', 'Гайд', 'Источники']);
  });

  it('knows the hub of every page', () => {
    const hub = (path, hubs) => hubOf(path, hubs)?.id;
    expect(['/', '/learn', '/review', '/path'].map((p) => hub(p))).toEqual(Array(4).fill('today'));
    expect(['/study', '/practice/quiz', '/grammar/route/go', '/coach'].map((p) => hub(p))).toEqual(Array(4).fill('study'));
    expect(['/library/mine', '/word/A1:you', '/map/A1:you', '/phrasal'].map((p) => hub(p))).toEqual(Array(4).fill('words'));
    expect(['/account', '/settings/look', '/plus', '/partner', '/guide'].map((p) => hub(p))).toEqual(Array(5).fill('profile'));
    expect([hub('/exams/ct/a5'), hub('/nowhere'), hub('/de', GERMAN_HUBS), hub('/de/read', GERMAN_HUBS)]).toEqual(['exams', undefined, 'today', 'study']);
    expect([itemActive(SECTION.settings, '/settings/look'), itemActive(SECTION.settings, '/settings/offline'), itemActive(SECTION.look, '/settings/look')]).toEqual([false, true, true]);
  });
});

describe('features', () => {
  const all = [[FEATURES, HUBS], [GERMAN_FEATURES, GERMAN_HUBS]];

  it('live in the menu, on pages that open', () => {
    for (const [features, hubs] of all) {
      expect(new Set(features.map((f) => f.id)).size).toBe(features.length);
      for (const f of features) {
        const place = placeOf(f, hubs);
        if (f.tool) { expect([f.id, place.crumbs]).toEqual([f.id, ['Меню']]); continue; }
        expect([f.id, Boolean(place.hub), !f.section || Boolean(place.section), opens(place.path)]).toEqual([f.id, true, true, true]);
        expect(f.text.length).toBeGreaterThan(20);
      }
    }
  });

  it('every section of the menu is described', () => {
    for (const [features, hubs] of all) {
      const told = new Set(features.map((f) => f.section));
      expect(hubs.flatMap((h) => h.items).map((i) => i.name).filter((n) => !told.has(n))).toEqual([]);
    }
  });

  it('light up things that exist in the markup', () => {
    const missing = all.flatMap(([features, hubs]) => features.flatMap((f) => stepsTo(f, hubs)))
      .concat(TOUR_STEPS).flatMap((s) => [...(s.selectors ?? []), ...(s.fallback ?? [])]).filter((s) => !written(s));
    expect([...new Set(missing)]).toEqual([]);
  });

  it('walks through the hub and the section to the thing itself', () => {
    const steps = (id) => stepsTo(FEATURES.find((f) => f.id === id), HUBS);
    expect(steps('voice').map((s) => [s.id, s.path, s.selectors[0]])).toEqual([
      ['hub', undefined, '[data-nav="profile"]'], ['section', '/account', '[data-nav="settings"]'], ['target', '/settings', '[data-feature="voice"]'],
    ]);
    expect(steps('lesson').map((s) => s.id)).toEqual(['hub', 'target']); // the hub has no sections
    expect(steps('search-word').map((s) => s.id)).toEqual(['hub', 'target']); // «Словарь» opens on its first section
    expect(steps('focus').map((s) => s.selectors)).toEqual([['[data-nav="focus"]']]);
    expect(stepsTo(GERMAN_FEATURES.find((f) => f.id === 'dialog'), GERMAN_HUBS)[1].selectors).toEqual(['[data-nav="dialog"]']);
  });

  it('are found by a word, its other forms and the first letters', () => {
    const first = (q, features) => searchFeatures(q, features)[0]?.id;
    expect(['тёмная тема', 'озвучка', 'сменить пароль', 'диктант', 'айлтс', 'цт', 'промокод', 'статистику'].map((q) => first(q)))
      .toEqual(['look-theme', 'voice', 'password', 'listening', 'ielts', 'ct', 'plus', 'stats']);
    expect(first('уровень')).toBe('level');
    expect(searchFeatures('уровня').map((f) => f.id)).toContain('placement');
    expect([searchFeatures(''), searchFeatures('  ?! '), searchFeatures('ыыы'), searchFeatures('озвучка ыыы')]).toEqual([[], [], [], []]);
    expect(first('диалоги', GERMAN_FEATURES)).toBe('dialog');
  });
});

describe('tour', () => {
  beforeEach(async () => { store.__resetStore({ storage: createStorage({ memory: true }) }); await store.load(); });
  afterEach(() => { tour.value = null; });

  it('has a few steps with copy, each on a page that opens', () => {
    expect(TOUR_STEPS.length).toBeLessThanOrEqual(10);
    expect(new Set(TOUR_STEPS.map((s) => s.id)).size).toBe(TOUR_STEPS.length);
    for (const s of TOUR_STEPS) expect([Boolean(s.title && s.text), !s.path || opens(s.path)]).toEqual([true, true]);
    for (const [steps, hubs] of [[TOUR_STEPS, HUBS], [GERMAN_TOUR, GERMAN_HUBS]]) {
      expect(steps.every((s) => !s.path || opens(s.path))).toBe(true);
      expect(steps.filter((s) => hubs.some((h) => s.selectors?.[0] === `[data-nav="${h.id}"]`))).toHaveLength(hubs.length);
    }
    expect(GERMAN_TOUR.filter((s) => ['/', '/library', '/exams'].includes(s.path))).toEqual([]); // the English course
  });

  it('moves between steps and reports the end', () => {
    expect(nextStep(0, -1)).toEqual({ index: 0, done: false });
    expect(nextStep(2, 1)).toEqual({ index: 3, done: false });
    expect(nextStep(TOUR_STEPS.length - 1, 1).done).toBe(true);
  });

  it('is remembered as seen; a walk to one feature is not', () => {
    startTour(stepsTo(FEATURES[0], HUBS));
    finishTour();
    expect([tour.value, store.settings.value.tour?.main]).toEqual([null, undefined]);
    startTour();
    expect(tour.value).toEqual({ steps: TOUR_STEPS, i: 0 });
    finishTour();
    expect(store.settings.value.tour.main).toBeGreaterThan(0);
    store.updateSettings({ tour: null });
    startTour(GERMAN_TOUR);
    finishTour();
    expect(store.settings.value.tour.main).toBeGreaterThan(0);
  });
});

it('the guide has its copy', () => {
  for (const x of [...ROUTINE.map((r) => r.text), ...REPETITION, ...HINTS]) expect(x.length).toBeGreaterThan(40);
  expect(SHORTCUTS.flatMap((g) => g.items).every((i) => i.keys.length && i.text)).toBe(true);
});
