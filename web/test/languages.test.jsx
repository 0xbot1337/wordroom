// Courses that are being made, the long menu of the old look, unsent remarks, tasks without listening.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { courseOf, soonCourses } from '../src/lib/courses.js';
import { MEANINGS, FIRST_NOTE, LANGUAGE_EXAMS, starterWords } from '../src/views/languages/starter.js';
import { SECTION_TITLES } from '../src/views/languages/sections.js';
import { PREPOSITION_VERBS, SEPARABLE_VERBS } from '../src/views/german/verbs.js';
import { HUBS, GERMAN_HUBS, soonHubs, longMenu, itemActive, hubOf } from '../src/shell/nav.js';
import { soonFeatures, placeOf } from '../src/lib/features.js';
import guard from '../src/views/onboarding/guard.js';
import { closeInMeaning } from '../src/study/TypeExercise.jsx';
import { buildCloze } from '../src/study/cloze.js';

describe('languages in the making', () => {
  it('each has the same first words, a note and exams', () => {
    expect(soonCourses).toHaveLength(11);
    for (const { id } of soonCourses) {
      const words = starterWords(id);
      expect([id, words.length, words.every((w) => w.w && w.ru)]).toEqual([id, MEANINGS.length, true]);
      expect(new Set(words.map((w) => w.w)).size).toBe(words.length);
      if (['zh', 'ja', 'ko', 'he', 'ar'].includes(id)) expect(words.every((w) => /^[^\u0400-\u04ff]+$/.test(w.read))).toBe(true);
      expect([id, Boolean(FIRST_NOTE[id]), LANGUAGE_EXAMS[id]?.length > 0]).toEqual([id, true, true]);
    }
  });
  it('have the sections of the English course, on pages of their own', () => {
    const hubs = soonHubs('fr');
    expect(hubs.map((h) => h.label)).toEqual(HUBS.map((h) => h.label));
    const own = hubs.flatMap((h) => [h, ...h.items]).map((i) => i.path).filter((p) => p.startsWith('/c/fr/'));
    expect(own.length).toBeGreaterThan(14);
    expect(own.filter((p) => !SECTION_TITLES[p.slice(6)])).toEqual([]);
    expect(['/c/fr', '/c/fr/grammar', '/c/fr/map', '/c/fr/exams', '/settings'].map((p) => hubOf(p, hubs)?.id)).toEqual(['today', 'study', 'words', 'exams', 'profile']);
    for (const f of soonFeatures(hubs)) expect([f.id, f.tool || Boolean(placeOf(f, hubs).path)]).toEqual([f.id, f.tool || true]);
  });
  it('the course follows the page, shared pages follow the settings', () => {
    const at = (path, course) => courseOf({ path }, { course });
    expect([at('/c/fr', 'en'), at('/c/xx', 'en'), at('/settings', 'fr'), at('/library', 'fr'), at('/de/read', 'fr'), at('/settings', 'de')]).toEqual(['fr', 'en', 'fr', 'en', 'de', 'de']);
    expect(guard({ route: { path: '/' }, settings: { course: 'fr' } })).toBe('/c/fr');
    expect(guard({ route: { path: '/c/fr/map' }, settings: {} })).toBeNull();
  });
  it('German has every section of the English menu', () => {
    for (const id of ['study', 'words', 'exams']) {
      const n = (hubs) => hubs.find((h) => h.id === id).items.length;
      expect([id, n(GERMAN_HUBS)]).toEqual([id, n(HUBS)]);
    }
    for (const row of [...PREPOSITION_VERBS]) expect(row).toHaveLength(5);
    for (const row of SEPARABLE_VERBS) expect(row).toHaveLength(4);
  });
});

it('the long menu holds every section once', () => {
  for (const hubs of [HUBS, GERMAN_HUBS, soonHubs('ja')]) {
    const paths = longMenu(hubs).flatMap((g) => g.items).map((i) => i.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const i of hubs.flatMap((h) => h.items)) expect(paths).toContain(i.path);
  }
  const on = (path) => longMenu(HUBS).flatMap((g) => g.items).filter((i) => itemActive(i, path)).map((i) => i.name);
  expect([on('/'), on('/learn'), on('/word/A1:cat'), on('/exams/ct')]).toEqual([['today'], ['learn'], ['library'], ['exams']]);
});

describe('answers with the same meaning', () => {
  it('a synonym from the lesson is not a mistake', () => {
    const destiny = { id: 'B2:destiny', key: 'a', collection: 'words', en: 'destiny', ru: 'судьба', pos: 'noun' };
    const fate = { id: 'B2:fate', key: 'b', collection: 'words', en: 'fate', ru: 'судьба; участь', pos: 'noun' };
    expect(closeInMeaning(destiny, null, [fate], [])('fate')).toBeTruthy();
    expect(closeInMeaning(destiny, null, [fate], [])('house')).toBeFalsy();
  });
  it('the clue of a gap follows the sentence', () => {
    const it = { id: 'x', en: 'implement', ru: 'инструмент', pos: 'noun' };
    const details = { senses: [{ pos: 'noun', ru: 'инструмент' }, { pos: 'verb', ru: 'внедрять' }], examples: [{ en: 'They will implement the plan.', ru: 'Они внедрят этот план.' }] };
    expect(buildCloze(it, { details }).sense).toMatchObject({ pos: 'verb', ru: 'внедрять' });
  });
});

describe('remarks about the material', () => {
  beforeEach(() => { vi.resetModules(); localStorage.clear(); });
  afterEach(() => { vi.unstubAllGlobals(); });
  it('stay on the device without a server and go later', async () => {
    let up = false;
    const sent = [];
    vi.stubGlobal('fetch', async (url, options = {}) => {
      if (!up) throw new TypeError('offline');
      if (String(url).endsWith('/api/reports')) sent.push(JSON.parse(options.body).message);
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const reports = await import('../src/lib/reports.js');
    const api = await import('../src/lib/api.js');
    expect(await reports.sendReport({ target: 'A', message: 'wrong example' })).toBe('saved');
    expect(reports.waitingReports()).toBe(1);
    up = true;
    await api.detectServer({ force: true });
    await reports.flushReports();
    expect([sent, reports.waitingReports()]).toEqual([['wrong example'], 0]);
  });
});
