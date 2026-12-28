import { afterEach, beforeEach, expect, it } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import * as store from '../src/lib/store.js';
import { applySessionEvents } from '../src/lib/study.js';
import { createSession, answer, chooseExercise } from '../src/lib/session.js';
import { learningPlan } from '../src/lib/training.js';
import { abilityPatch, vocabularyOf, vocabulary } from '../src/lib/mastery.js';
import { mergeDays, skillTable, timeOf, withWork, workByDay } from '../src/lib/journal.js';
import { nextSense, practicableSenses, senseResult, senseState } from '../src/study/senses.js';
import { buildOptions, pickDistractors } from '../src/study/distractors.js';
import { specialTask } from '../src/study/SessionPlayer.jsx';
import { ChoiceExercise } from '../src/study/ChoiceExercise.jsx';
import { SenseDrill } from '../src/study/SenseExercise.jsx';
import { explain, PAIRS } from '../src/study/why.js';

const memory = () => { const m = new Map(); return { get: async (k) => m.get(k), set: async (k, v) => { m.set(k, v); }, del: async (k) => { m.delete(k); }, entries: async () => [...m], setMany: async () => {}, clear: async () => m.clear() }; };
beforeEach(() => store.__resetStore({ storage: memory() }));
let root;
afterEach(() => { if (root) { render(null, root); root.remove(); root = null; } });

const item = { key: 'words:A1:season', collection: 'words', id: 'A1:season', en: 'season', ru: 'сезон; время года', pos: 'noun', cl: 5, band: 'A1' };
const details = {
  synonyms: ['time of year'],
  senses: [
    { pos: 'noun', ru: 'время года; сезон', def: 'one of the four parts of the year', ex: [{ en: 'My favourite season is summer.', ru: 'Моё любимое время года — лето.' }] },
    { pos: 'verb', lv: 'C1', ru: 'приправлять', def: 'to add salt to food', ex: [{ en: 'You should season the soup well.', ru: 'Суп нужно хорошо приправить.' }], syn: ['flavour'] },
  ],
  examples: [],
};

it('treats the meanings of a word as separate things to learn', () => {
  const list = practicableSenses(item, details);
  expect(list.map((s) => s.ru)).toEqual(['время года; сезон', 'приправлять']);
  let p = {};
  p = { ...p, ...senseResult(list[0].key, true)(p) };
  p = { ...p, ...senseResult(list[0].key, true)(p) };
  expect(senseState(p, list[0].key).state).toBe('known');
  expect(senseState(p, list[1].key).state).toBe('new');
  expect(nextSense(list, p).key).toBe(list[1].key);
  p = { ...p, ...senseResult(list[0].key, false)(p) };
  expect(senseState(p, list[0].key).state).toBe('shaky');
  expect(practicableSenses(item, { senses: [details.senses[0]] })).toEqual([]);
});

it('practises the meanings on the word page and keeps the result', async () => {
  root = document.createElement('div'); document.body.append(root);
  store.updateItem('words', 'A1:season', { status: 'learning' });
  await act(() => render(<SenseDrill item={item} details={details} onClose={() => {}} rng={() => 0.4} />, root));
  const right = [...root.querySelectorAll('.option')].find((b) => b.textContent.includes('время года'));
  await act(() => right.click());
  expect(Object.values(store.getItem('words', 'A1:season').sense)[0].slice(0, 2)).toEqual([1, 0]);
});

it('offers wrong options of the same part of speech and shape before anything else', () => {
  const w = (en, ru, pos, cl = 5) => ({ key: en, en, ru, pos, cl, band: 'A1' });
  const pool = [w('add', 'добавлять', 'verb'), w('green', 'зелёный', 'adjective'), w('schedule', 'расписание', 'noun'), w('period', 'срок', 'noun'), w('length', 'продолжительность', 'noun'), w('soon', 'скоро', 'adverb')];
  expect(pickDistractors(item, pool).map((x) => x.pos)).toEqual(['noun', 'noun', 'noun']);
  // Overlapping meanings are never options.
  expect(pickDistractors(item, [w('time', 'время', 'noun'), w('weather', 'погода', 'noun')], {}).map((x) => x.en)).toEqual(['weather']);
  const lesson = new Set(['period', 'length', 'schedule']);
  const more = [...pool, w('garden', 'сад', 'noun', 1), w('lamp', 'лампа', 'noun', 2), w('river', 'река', 'noun', 3)];
  expect(buildOptions(item, more, { avoid: lesson }).some((o) => lesson.has(o.key))).toBe(false);
});

it('does not rate a guess as high as a word written from memory', () => {
  const card = { due: '2026-01-01T00:00:00Z', stability: 10, difficulty: 5, elapsed_days: 5, scheduled_days: 5, reps: 3, lapses: 0, state: 2, last_review: '2025-12-20T00:00:00Z' };
  const s = createSession({ reviews: [{ c: 'words', id: 'A1:season', item: { card } }] });
  const at = (step, res = { correct: true, ms: 6000 }) => answer({ ...s, queue: [{ ...s.queue[0], step }] }, res).events.find((e) => e.type === 'review').rating;
  expect(at('recognition')).toBe(2);
  expect(at('recall')).toBe(3);
  for (let i = 0; i < 20; i++) expect(['recall', 'dictation']).toContain(chooseExercise({ card: { stability: 40 }, rng: () => i / 20 }));
});

it('counts abilities apart: recognised is passive, written is active', () => {
  let p = { status: 'review', card: { stability: 5 }, firstSeen: '2026-01-01' };
  const step = (s, day) => { p = { ...p, ...abilityPatch(s, new Date(day + 'T12:00:00'))(p) }; };
  step('recognition', '2026-01-01');
  expect(vocabularyOf(p)).toBe('passive');
  step('recall', '2026-01-01');
  expect(p.skill.later).toBeUndefined();
  step('recall', '2026-01-05');
  expect(p.skill.later[0]).toBe(1);
  expect(vocabularyOf(p)).toBe('active');
  expect(vocabulary(new Map([['a', p], ['b', { status: 'review', card: { stability: 5 }, skill: { see: [1, 'x'] } }]]))).toMatchObject({ active: 1, passive: 1, kept: 1, ready: ['b'] });
});

it('puts a mistake with a new word into «Мои ошибки» at once', () => {
  store.updateItem('words', 'A1:season', { status: 'learning' });
  applySessionEvents([{ type: 'step', c: 'words', id: 'A1:season', step: 'recognition', correct: false, clean: true, fresh: true, mode: 'choice', ms: 900 }]);
  expect(learningPlan(store.reviews.value, store.progress.value).mistakes).toEqual(['words:A1:season']);
});

it('replaces a usual task only for words that already hold', () => {
  const e = { kind: 'review', c: 'words', key: 'words:x', step: 'recall', relearn: false };
  const days = Array.from({ length: 40 }, (_, i) => 'd' + i);
  const of = (stability) => new Set(days.map((d) => specialTask(e, { card: { stability } }, d)));
  expect([...of(2)]).toEqual([null]);
  expect(of(8).has('own')).toBe(false);
  expect(of(8).has('sense')).toBe(true);
  expect(of(20).has('own')).toBe(true);
});

it('explains a mistake and lets the learner try again without a second result', async () => {
  root = document.createElement('div'); document.body.append(root);
  const results = [];
  const borrow = { key: 'words:A2:borrow', collection: 'words', id: 'A2:borrow', en: 'borrow', ru: 'брать взаймы', pos: 'verb', ex: 'Can I borrow your pen?', exRu: 'Можно взять твою ручку?' };
  const opts = [{ key: 'a', text: 'продавать', correct: false, item: { en: 'sell', ru: 'продавать' } }, { key: 'b', text: 'брать взаймы', correct: true, item: borrow }];
  await act(() => render(<ChoiceExercise item={borrow} details={{}} options={opts} onAnswer={(r) => results.push(r)} returns />, root));
  await act(() => root.querySelectorAll('.option')[0].click());
  const box = root.querySelector('.ex-mistake');
  expect(box.textContent).toContain('sell');
  expect(box.textContent).toContain('Можно взять твою ручку?');
  await act(() => [...box.querySelectorAll('button')].find((b) => b.textContent.includes('Разница с lend')).click());
  expect(box.textContent).toContain('дать на время');
  await act(() => [...box.querySelectorAll('button')].find((b) => b.textContent.includes('В трудные')).click());
  expect(store.getItem('words', 'A2:borrow').hard).toBe(true);
  await act(() => [...root.querySelectorAll('button')].find((b) => b.textContent.includes('Попробовать ещё раз')).click());
  await act(() => [...root.querySelectorAll('.option')].find((b) => b.textContent.includes('взаймы')).click());
  expect(results).toHaveLength(1);
  expect(explain({ en: 'be able to' }).why).toContain('will be able to');
  for (const [w, [, other, text]] of Object.entries(PAIRS)) if (other) expect(text, w).toBeTruthy();
});

it('keeps one journal of all skills, the same for every page', () => {
  let days = withWork({}, 'reading', 300, 120_000, '2026-03-10');
  days = withWork(days, 'grammar', 5, 60_000, '2026-03-02');
  const log = [{ k: 'words:a', r: 3, t: +new Date('2026-03-10T10:00'), mode: 'type', ms: 5000 }, { k: 'words:a', r: 3, t: +new Date('2026-03-10T11:00'), mode: 'listen', ms: 60_000 }];
  const work = workByDay(log, days, ['2026-03-05']);
  expect(work.size).toBe(3);
  expect(timeOf(work, ['2026-03-10'])).toBe(185_000);
  const rows = Object.fromEntries(skillTable(work, '2026-03-10').map((r) => [r.id, r]));
  expect(rows.vocab.today).toBe(1);
  expect(rows.listening.today).toBe(1);
  expect(rows.reading.week).toBe(300);
  expect(rows.grammar).toMatchObject({ week: 0, before: 5, change: -100 });
  expect(mergeDays(days, days)).toEqual(days);
  expect(withWork({}, 'nonsense', 5, 5)).toEqual({});
});
