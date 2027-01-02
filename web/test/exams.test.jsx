// Exam section: progress and its merge between devices, checking of answers, pages, practice, full test.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'preact';
import { configureData } from '../src/lib/data.js';
import { createStorage } from '../src/lib/storage.js';
import * as store from '../src/lib/store.js';
import { MAX_THEORY_BYTES, valueBytes } from '../src/lib/sync.js';
import {
  AGAIN_DAYS, LIMITS, examStep, examSummary, mergeExams, mistakes, pace, rechecks, sameExams, saveAnswer, saveSet, saveTest, setResult, testResult, topicSummary,
} from '../src/views/exams/progress.js';
import {
  MIX_SIZE, address, allQuestions, answerText, formatTimer, gapNumber, gradeTest, groupTheory, hasAddress, hasVariant, isAnswered, isRight, mixQuestions, orderPieces, outOf, randomTest, scaleScore, segments, taskLabel, taskName, topicGroups,
} from '../src/views/exams/model.js';
import { clearRun, newRun, readRun, runKey, runState, timeLeft, writeRun } from '../src/views/exams/run.js';
import Exams from '../src/views/exams/Exams.jsx';
import Exam from '../src/views/exams/Exam.jsx';
import ExamTopic from '../src/views/exams/ExamTopic.jsx';
import { stepView } from '../src/views/exams/ExamPlan.jsx';
import ExamTest from '../src/views/exams/ExamTest.jsx';
import GrammarLesson from '../src/views/grammar/GrammarLesson.jsx';
import { buildExams } from '../../pipeline/src/exams.js';
import { EXAMS, FILES, NO_EXAMS, TEST, TOPIC } from './fixtures/exams/index.js';

vi.mock('../src/lib/speech.js', async () => {
  const { signal } = await import('@preact/signals');
  return {
    play: vi.fn(async () => true), playSentence: vi.fn(async () => true), playSample: vi.fn(async () => true), stop: vi.fn(),
    isPlaying: signal(false), playingKey: signal(null), deviceVoices: signal([]),
    speechAvailable: () => true, canHear: () => true, hasEnglishDeviceVoice: () => true, neuralVoiceOn: () => true,
    initVoices: () => {}, rankVoices: () => [], voiceKey: () => '', RATES: [1], NEURAL_VOICES: ['heart'],
  };
});

const MIN = 60_000;
const NOW = Date.UTC(2026, 8, 1, 12);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { if (fn()) return; await tick(10); }
  throw new Error(`condition not met: ${fn}\n${root?.textContent}`);
}
const fakeFetch = (map) => async (url) => {
  const path = String(url).replace('http://test.local/data/', '');
  if (!(path in map)) return { ok: false, status: 404, headers: { get: () => 'text/plain' }, json: async () => ({}) };
  return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => structuredClone(map[path]) };
};
const useFiles = (map) => configureData({ base: 'http://test.local/data/', fetch: fakeFetch(map) });

let root;
const mount = (C, props = {}) => render(<C {...props} />, root);
const remount = (C, props) => { render(null, root); mount(C, props); };
const $ = (sel) => root.querySelector(sel);
const byText = (sel, text, from = root) => [...from.querySelectorAll(sel)].find((el) => el.textContent.includes(text));
const press = async (sel, text) => {
  const el = byText(sel, text) ?? byText(sel, text, document);
  if (!el) throw new Error(`no ${sel} with «${text}»: ${document.body.textContent}`);
  el.click();
  await tick(20);
};
const type = async (value) => {
  const el = $('input.exm-input');
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  await tick(10);
};
const submitForm = async () => { $('form.exm-write').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await tick(20); };

beforeEach(async () => {
  localStorage.clear();
  location.hash = '';
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  useFiles(FILES);
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => { render(null, root); root.remove(); vi.restoreAllMocks(); });

// ---------------------------------------------------------------- progress
describe('exam progress', () => {
  const apply = (theory, patch) => ({ ...theory, ...patch });

  it('works with profiles that have no exams yet', () => {
    for (const old of [undefined, null, {}, { grammar: {} }, { exams: null }, { exams: { demo: null } }, { exams: { demo: { sets: 5, wrong: 'x', tests: { t: { best: 'bad', log: {} } } } } }]) {
      expect(setResult(old, 'demo', 'a', 's')).toBeNull();
      expect(mistakes(old, 'demo', 'a')).toEqual([]);
      expect(testResult(old, 'demo', 't')).toEqual({ best: null, log: [] });
      expect(examSummary(old, EXAMS.exams[0])).toMatchObject({ sets: 2, done: 0, started: 0, best: null });
      expect(setResult(saveSet(old, 'demo', 'a', 's', 3, 4, NOW), 'demo', 'a', 's')).toEqual({ best: 75, ok: 3, total: 4 });
    }
    expect(store.theory.value.exams).toEqual({});
  });

  it('keeps the best and the last result of a set', () => {
    let t = saveSet({}, 'demo', 'a', 's', 4, 5, NOW);
    t = saveSet(t, 'demo', 'a', 's', 2, 5, NOW + MIN);
    expect(setResult(t, 'demo', 'a', 's')).toEqual({ best: 80, ok: 2, total: 5 });
  });

  it('adds mistakes and removes corrected ones', () => {
    expect(saveAnswer({}, 'demo', 'a', 'q1', true, NOW)).toBeNull();
    let t = saveAnswer({}, 'demo', 'a', 'q1', false, NOW);
    t = saveAnswer(t, 'demo', 'a', 'q2', false, NOW + MIN);
    expect(mistakes(t, 'demo', 'a')).toEqual(['q2', 'q1']);
    t = saveAnswer(t, 'demo', 'a', 'q1', true, NOW + MIN);
    expect(mistakes(t, 'demo', 'a')).toEqual(['q2']);
    t = saveAnswer(t, 'demo', 'a', 'q1', false, NOW + MIN);
    expect(mistakes(t, 'demo', 'a')).toContain('q1');
  });

  it('takes every answer of one minute', () => {
    const after = (...answers) => mistakes(answers.reduce((t, right) => ({ ...t, ...saveAnswer(t, 'demo', 'a', 'q', right) }), {}), 'demo', 'a');
    expect(after(false, false, true)).toEqual([]);
    expect(after(false, true, false)).toEqual(['q']);
    expect(after(false, true, false, false, true)).toEqual([]);
  });

  it('keeps the best test and a short history', () => {
    let t = {};
    for (let i = 0; i < 12; i++) t = saveTest(t, 'demo', 'test-1', { points: i === 3 ? 30 : 10, max: 40, scaled: i === 3 ? 80 : 20, minutes: 50 }, NOW + i * MIN);
    const r = testResult(t, 'demo', 'test-1');
    expect(r.best).toMatchObject({ points: 30, max: 40, scaled: 80 });
    expect(r.log).toHaveLength(LIMITS.log);
    expect(r.log[0].at).toBe(NOW + 11 * MIN);
  });

  it('merges two devices the same way in any order', () => {
    const base = saveAnswer({}, 'demo', 'a', 'old', false, NOW);
    let a = apply(base, saveSet(base, 'demo', 'a', 's', 5, 5, NOW));
    a = apply(a, saveAnswer(a, 'demo', 'a', 'old', true, NOW + 5 * MIN));
    a = apply(a, saveTest(a, 'demo', 't', { points: 5, max: 10, scaled: null, minutes: 9 }, NOW));
    let b = apply(base, saveSet(base, 'demo', 'a', 's', 1, 5, NOW + MIN));
    b = apply(b, saveAnswer(b, 'demo', 'b', 'new', false, NOW));
    b = apply(b, saveTest(b, 'sat', 't', { points: 7, max: 10, scaled: 600, minutes: 9 }, NOW));
    const ab = mergeExams(a.exams, b.exams);
    const ba = mergeExams(b.exams, a.exams);
    expect(sameExams(ab, ba)).toBe(true);
    expect(sameExams(mergeExams(ab, a.exams), ab)).toBe(true);
    expect(sameExams(mergeExams(ab, ab), ab)).toBe(true);
    const t = { exams: ab };
    expect(setResult(t, 'demo', 'a', 's')).toEqual({ best: 100, ok: 1, total: 5 });
    expect(mistakes(t, 'demo', 'a')).toEqual([]);
    expect(mistakes(t, 'demo', 'b')).toEqual(['new']);
    expect(testResult(t, 'sat', 't').best.scaled).toBe(600);
    expect(testResult(t, 'demo', 't').log).toHaveLength(1);
  });

  it('gives the same merge in any order when the limits cut records', () => {
    const side = (from) => ({ demo: { wrong: { a: Object.fromEntries(Array.from({ length: LIMITS.wrong }, (_, i) => [`${from}-${i}`, 1000 + i])) } } });
    const ab = mergeExams(side('x'), side('y'));
    expect(sameExams(ab, mergeExams(side('y'), side('x')))).toBe(true);
    expect(sameExams(mergeExams(ab, side('x')), ab)).toBe(true);
    expect(Object.keys(ab.demo.wrong.a)).toHaveLength(LIMITS.wrong);
  });

  it('compares values without the order of keys and leaves broken records out', () => {
    expect(sameExams({ a: { x: [1], y: 2 } }, { a: { y: 2, x: [1] } })).toBe(true);
    expect(sameExams({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
    const dirty = JSON.parse('{"demo":{"sets":{"a":{"s":[1,2]}},"wrong":{"a":{"q":"x","__proto__":5}},"later":{"k":1}},"__proto__":{"sets":{}}}');
    expect(mergeExams({}, dirty)).toEqual({ demo: { later: { k: 1 } } });
  });

  it('stays far below the sync limit at worst', () => {
    const big = {};
    for (let e = 0; e < 4; e++) {
      const exam = { sets: {}, wrong: {}, tests: {} };
      for (let t = 0; t < 12; t++) {
        const topic = `long-topic-name-${t}`;
        exam.sets[topic] = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`training-${i}`, [100, 150, 150, 525_000 + i]]));
        exam.wrong[topic] = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`training-12-${i}`, (i % 2 ? 1 : -1) * (525_000 + i)]));
        exam.tests[`full-test-${t}`] = { best: [62, 62, 100, 525_000], log: Array.from({ length: 30 }, (_, i) => [525_000 + i, 62, 62, 100, 120]) };
      }
      big[`exam-${e}`] = exam;
    }
    const bytes = valueBytes({ exams: mergeExams({}, big) });
    expect(bytes).toBeLessThan(MAX_THEORY_BYTES / 2);
  });
});

describe('exam progress in the synced theory key', () => {
  const remote = (value, updatedAt) => store.applyRemote({ key: 'theory', value, updatedAt });

  it('joins results of another device instead of replacing them', () => {
    store.updateTheory((t) => saveSet(t, 'demo', 'a', 'mine', 5, 5, NOW));
    const mine = store.theory.value.updatedAt;
    remote({ grammar: { '01-simple': { read: 1 } }, exams: saveSet({}, 'demo', 'a', 'other', 2, 5, NOW).exams }, mine + 1000);
    const t = store.theory.value;
    expect(t.grammar['01-simple']).toBeTruthy();
    expect(setResult(t, 'demo', 'a', 'mine').best).toBe(100);
    expect(setResult(t, 'demo', 'a', 'other').best).toBe(40);
    // The server does not know «mine» yet, so the joined value goes up.
    expect(store.syncMeta.value.pending).toContain('theory');
  });

  it('takes exam results even from an older record and keeps the newer rest', () => {
    store.updateTheory((t) => ({ ...saveSet(t, 'demo', 'a', 'mine', 5, 5, NOW), grammar: { new: { read: 1 } } }));
    remote({ grammar: {}, exams: saveSet({}, 'demo', 'a', 'other', 2, 5, NOW).exams }, 1);
    expect(store.theory.value.grammar.new).toBeTruthy();
    expect(setResult(store.theory.value, 'demo', 'a', 'other')).not.toBeNull();
    expect(setResult(store.theory.value, 'demo', 'a', 'mine')).not.toBeNull();
  });

  it('does not lose results when the other device has no exams (older version of the site)', () => {
    store.updateTheory((t) => saveSet(t, 'demo', 'a', 'mine', 5, 5, NOW));
    remote({ grammar: {}, speaking: {} }, store.theory.value.updatedAt + 1000);
    expect(setResult(store.theory.value, 'demo', 'a', 'mine').best).toBe(100);
  });

  it('settles: an equal value is not sent back', () => {
    store.updateTheory((t) => saveSet(t, 'demo', 'a', 'mine', 5, 5, NOW));
    const value = JSON.parse(JSON.stringify(store.theory.value));
    remote(value, value.updatedAt + 1000);
    expect(store.syncMeta.value.pending).not.toContain('theory');
  });
});

// ---------------------------------------------------------------- answers and scores
describe('exam answers', () => {
  const write = { type: 'write', answers: ["doesn't drink", 'does not drink'] };

  it('compares typed answers without case, spaces, apostrophes and final punctuation', () => {
    for (const v of ["doesn't drink", 'Doesn’t  drink.', '  DOES NOT DRINK ', 'doesn`t drink!']) expect(isRight(write, v), v).toBe(true);
    for (const v of ['', '  ', 'drinks', "don't drink", null, undefined]) expect(isRight(write, v), String(v)).toBe(false);
    expect(isRight({ type: 'write', answers: ['colour', 'color'] }, 'Color')).toBe(true);
  });

  it('accepts several gaps typed into their fields or with any sign between', () => {
    const item = { type: 'write', q: '___ Danube flows through ___ Vienna.', answers: ['the; –', 'the, –', 'the … –', 'the –'] };
    for (const v of ['the … –', 'The … -', 'the; -', 'the, – … ', 'the / —']) expect(isRight(item, v), v).toBe(true);
    for (const v of ['the … ', 'the', '– … the', 'the … the']) expect(isRight(item, v), v).toBe(false);
    expect(answerText(item)).toBe('the; –');
    expect(answerText({ type: 'write', answers: ['colour', 'color'] })).toBe('colour / color');
    // One gap: the sign is a part of the answer.
    expect(isRight({ type: 'write', q: 'He ___.', answers: ['came, saw'] }, 'came saw')).toBe(false);
  });

  it('knows an empty answer from a given one', () => {
    expect(isAnswered(write, ' . ')).toBe(false);
    expect(isAnswered({ type: 'choice', options: ['a', 'b'] }, 0)).toBe(true);
    expect(isAnswered({ type: 'choice', options: ['a', 'b'] }, 2)).toBe(false);
    expect(isAnswered({ type: 'error', parts: ['a', 'b', 'c'] }, undefined)).toBe(false);
  });

  it('grades a test by points and tasks', () => {
    const g = gradeTest(TEST, { 't1-a1': 0, 't1-a2': 0, 't1-b1': 'color' });
    expect(g).toMatchObject({ points: 3, max: 4, ok: 2, answered: 3, total: 3, scaled: 70 });
    expect(g.tasks).toEqual([
      { title: 'A1–A2', topic: 'a1-a4', ok: 1, total: 2, points: 1, max: 2, weak: true },
      { title: 'B1', topic: 'b1', ok: 1, total: 1, points: 2, max: 2, weak: false },
    ]);
    expect(gradeTest({ ...TEST, scale: undefined }, {}).scaled).toBeNull();
  });

  it('converts points approximately', () => {
    const sat = [[0, 200], [27, 520], [54, 800]];
    expect(scaleScore(sat, 0)).toBe(200);
    expect(scaleScore(sat, 60)).toBe(800);
    expect(scaleScore(sat, 40) % 10).toBe(0);
    expect(scaleScore([[0, 0], [30, 48], [62, 100]], 15)).toBe(24);
    expect(scaleScore(null, 5)).toBeNull();
  });

  it('names points, tasks and parts', () => {
    expect(outOf(2, 4)).toBe('2 из 4 баллов');
    expect(outOf(1.5, 21)).toBe('1,5 из 21 балла');
    expect(taskName('A1–A4')).toBe('Задания A1–A4');
    expect(taskName('B1')).toBe('Задание B1');
    expect(taskName('Words in Context')).toBe('Words in Context');
    expect(taskLabel({ tasks: 'Transitions', title: 'Связки' })).toBe('Связки');
    expect(topicGroups([{ part: 'A' }, { part: 'A' }, { part: 'All domains' }, { part: 'A' }]).map((g) => [g.title, g.topics.length]))
      .toEqual([['Часть A', 2], ['All domains', 1], ['Часть A', 1]]);
  });

  it('formats the timer', () => {
    expect(formatTimer(65 * MIN + 9000)).toBe('1:05:09');
    expect(formatTimer(45 * MIN)).toBe('45:00');
    expect(formatTimer(-5)).toBe('0:00');
  });
});

describe('exam texts', () => {
  it('switches instructions between «ты» and «вы»', () => {
    expect(address('Прочитай текст и выбери вариант. Запиши твой ответ.', 'vy')).toBe('Прочитайте текст и выберите вариант. Запишите ваш ответ.');
    expect(address('Выберите вариант, который вы считаете верным.', 'ty')).toBe('Выбери вариант, который ты считаешь верным.');
    expect(address('Реши сам, потом прочитай. Разбери сам текст.', 'vy')).toBe('Решите сами, потом прочитайте. Разберите сам текст.');
    expect(address('Переведи: «Ты читай».', 'vy')).toBe('Переведите: «Ты читай».');
    expect(address('Если вы закончили, проверьте себя.', 'ty')).toBe('Если вы закончили, проверьте себя.'); // unknown form: left alone
    expect(address('Which choice completes the text?', 'vy')).toBe('Which choice completes the text?');
    expect(hasAddress(['Which choice?', ''])).toBe(false);
  });

  it('finds gaps, English pieces and the number of a gap', () => {
    expect(segments('She ___ tea.')).toEqual([{ s: 'She ' }, { gap: true }, { s: ' tea.' }]);
    expect(segments('Форма had been нужна')).toEqual([{ s: 'Форма ' }, { s: 'had been', lang: 'en' }, { s: ' нужна' }]);
    expect(gapNumber('Выбери вариант для пропуска (12).')).toBe(12);
    expect(gapNumber('She ___')).toBeNull();
  });

  it('groups the theory by kind', () => {
    const g = groupTheory(TOPIC.theory);
    expect(g.map((x) => x.id)).toEqual(['format', 'rule', 'trap']);
    expect(g.flatMap((x) => x.items.map((i) => i.n))).toEqual([0, 1, 2, 3]);
  });

  it('mixes whole passages and keeps a round short', () => {
    const items = (id, n, passage) => ({ id, title: id, passages: { p: { text: 't' } }, items: Array.from({ length: n }, (_, i) => ({ id: `${id}-${i}`, passage: passage ? 'p' : undefined })) });
    const sets = [items('a', 12, true), items('b', 12, true), items('c', 60, false)];
    for (let i = 0; i < 20; i++) {
      const qs = mixQuestions(sets);
      expect(qs.length).toBeGreaterThanOrEqual(MIX_SIZE);
      expect(qs.length).toBeLessThanOrEqual(MIX_SIZE + 4);
      expect(new Set(qs.map((q) => q.id)).size).toBe(qs.length);
      for (const s of ['a', 'b']) expect([0, 12]).toContain(qs.filter((q) => q.id.startsWith(`${s}-`)).length);
    }
  });
});

// ---------------------------------------------------------------- list, exam page, theory
describe('exam pages', () => {
  it('lists exams with progress and offers filters by format', async () => {
    store.updateTheory((t) => saveSet(t, 'demo', 'a1-a4', 'set-1', 3, 3, NOW));
    store.updateTheory((t) => saveTest(t, 'demo', 'test-1', { points: 3, max: 4, scaled: 70, minutes: 20 }, NOW));
    mount(Exams);
    await until(() => $('.exm-card'));
    expect($('.exm-card').getAttribute('href')).toBe('#/exams/demo');
    expect(root.textContent).toContain('Наборы: 1 из 2');
    expect(root.textContent).toContain('3 из 4 баллов, примерно 70');
    expect(root.textContent).toContain('С пробниками');
    expect(root.textContent).toContain('Только темы');
  });

  it('shows an empty state before exams are published', async () => {
    useFiles(NO_EXAMS);
    mount(Exams);
    await until(() => root.textContent.includes('Экзамены ещё не загружены'));
  });

  it('a long list of variants is compact, and no result is lost', async () => {
    const index = structuredClone(FILES['exams/index.json']), exam = index.exams.find((e) => e.id === 'demo');
    exam.tests = Array.from({ length: 30 }, (_, i) => ({ ...exam.tests[0], id: `test-${i + 1}`, title: `Вариант ${i + 1}` }));
    useFiles({ ...FILES, 'exams/index.json': index });
    // Every variant of every exam: 30 of this one and 25 of the others.
    for (let i = 0; i < 55; i++) store.updateTheory((t) => saveTest(t, i < 29 ? 'demo' : 'other', `test-${i < 29 ? i + 1 : i}`, { points: 3, max: 4, minutes: 20 }, NOW + i * MIN));
    mount(Exam, { params: { exam: 'demo' } });
    await until(() => $('.exm-tile'));
    expect(root.querySelectorAll('.exm-tile')).toHaveLength(30);
    expect(root.querySelectorAll('.exm-tile.is-done')).toHaveLength(29);
    expect(root.textContent).toContain('Решено вариантов: 29 из 30');
    expect($('.exm-test').textContent).toContain('Вариант 30');
  });

  it('shows facts, structure, topics, tests, note and safe sources', async () => {
    store.updateTheory((t) => saveAnswer(t, 'demo', 'a1-a4', 's1-1', false, NOW));
    mount(Exam, { params: { exam: 'demo' } });
    await until(() => $('.exm-topic'));
    expect($('.exm-facts').textContent).toContain('120 минут');
    const rows = root.querySelectorAll('.exm-table tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector('a').getAttribute('href')).toBe('#/exams/demo/a1-a4');
    expect(rows[1].querySelector('a')).toBeNull(); // the topic is not published
    expect($('.exm-topic').textContent).toContain('1 ошибка');
    expect($('.exm-test').textContent).toContain('Результата пока нет');
    expect(root.textContent).toContain('Правила могут меняться.');
    const links = [...root.querySelectorAll('.exm-sources a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://example.org/']);
    expect(links[0].rel).toContain('noopener');
  });

  it('offers to continue a running test', async () => {
    writeRun(runKey('demo', 'test-1'), newRun(30));
    mount(Exam, { params: { exam: 'demo' } });
    await until(() => byText('a', 'Продолжить, осталось 30 мин'));
  });

  it('explains unknown addresses', async () => {
    mount(Exam, { params: { exam: 'nope' } });
    await until(() => root.textContent.includes('Такого экзамена нет'));
    remount(ExamTopic, { params: { exam: 'demo', topic: 'nope' } });
    await until(() => root.textContent.includes('Такого задания нет'));
    remount(ExamTest, { params: { exam: 'demo', test: 'nope' } });
    await until(() => root.textContent.includes('Такого теста нет'));
  });

  it('shows an error with a retry when a topic file is missing', async () => {
    const { 'exams/a1-a4.json': _, ...rest } = FILES;
    useFiles(rest);
    mount(ExamTopic, { params: { exam: 'demo', topic: 'a1-a4' } });
    await until(() => byText('button', 'Повторить') || byText('button', 'Попробовать'));
  });

  it('shows the theory by kinds with links to the grammar', async () => {
    mount(ExamTopic, { params: { exam: 'demo', topic: 'a1-a4' } });
    await until(() => $('.exm-kind') && $('.exm-grammar'));
    expect([...root.querySelectorAll('.exm-kind__title')].map((h) => h.textContent)).toEqual(['Формат задания', 'Правила', 'Ловушки']);
    expect(root.querySelectorAll('.exm-section')).toHaveLength(4);
    expect([...$('.gl-aside').querySelectorAll('.gl-toc__link')].map((b) => b.textContent)[0]).toBe('Как выглядит задание');
    const grammar = [...root.querySelectorAll('.exm-grammar a')];
    expect(grammar.map((a) => a.getAttribute('href'))).toEqual(['#/grammar/01-simple']); // the unpublished lesson is left out
    expect(byText('a', 'К практике').getAttribute('href')).toBe('#/exams/demo/a1-a4?view=practice');
    expect(root.querySelector('[data-gloss]')).not.toBeNull();
  });

  it('links a grammar lesson back to the exam tasks', async () => {
    mount(GrammarLesson, { params: { id: '01-simple' } });
    await until(() => $('.exm-from'));
    expect($('.exm-from').textContent).toContain('Встречается на экзамене');
    expect($('.exm-from a').getAttribute('href')).toBe('#/exams/demo/a1-a4');
    remount(GrammarLesson, { params: { id: '02-cont' } });
    await tick(60);
    expect($('.exm-from')).toBeNull();
  });
});

// ---------------------------------------------------------------- practice
describe('exam practice', () => {
  const props = (query) => ({ params: { exam: 'demo', topic: 'a1-a4' }, query: { view: 'practice', ...query } });
  const topicTheory = () => topicSummary(store.theory.value, 'demo', EXAMS.exams[0].topics[0]);

  it('offers sets, a mix and mistakes', async () => {
    mount(ExamTopic, props());
    await until(() => $('.exm-set'));
    expect(root.querySelectorAll('.exm-set')).toHaveLength(2);
    expect(byText('.exm-mode', 'Вперемешку').querySelector('a').getAttribute('href')).toBe('#/exams/demo/a1-a4?view=practice&run=mix');
    expect(byText('.exm-mode', 'Мои ошибки').querySelector('a')).toBeNull();
  });

  it('leads to the sets in the exam format first and goes on with them', async () => {
    const real = (n) => ({ id: `exam-1-${n}`, exam: true, title: `Как на ЦТ ${n}`, instruction: 'Выбери один вариант.', items: [{ id: `exam-1-${n}-1`, type: 'choice', q: `He ___ ${n}.`, options: ['is', 'are'], answer: 0, why: 'После he нужно is.' }] });
    const files = structuredClone(FILES);
    const topic = Object.keys(files).find((k) => files[k]?.sets && files[k]?.theory);
    files[topic].sets.push(real(1), real(2));
    useFiles(files);
    mount(ExamTopic, props());
    await until(() => $('.exm-real'));
    expect($('.exm-real').textContent).toContain('с вариантами ответа');
    expect($('.exm-real a').getAttribute('href')).toBe('#/exams/demo/a1-a4?view=practice&set=exam-1-1');
    expect(byText('.exm-mode', 'Вперемешку').textContent).toContain('5');
    remount(ExamTopic, props({ set: 'exam-1-1' }));
    await until(() => $('.exm-question'));
    await press('.exm-question button, .exm-question label', 'is');
    await press('button', 'Показать итог');
    expect(byText('a', 'Следующий набор').getAttribute('href')).toBe('#/exams/demo/a1-a4?view=practice&set=exam-1-2');
    remount(ExamTopic, props());
    await until(() => $('.exm-real'));
    expect($('.exm-real a').getAttribute('href')).toBe('#/exams/demo/a1-a4?view=practice&set=exam-1-2');
    expect($('.exm-real a').textContent).toContain('Решать дальше');
    useFiles(FILES);
  });

  it('switches instructions to «вы»', async () => {
    mount(ExamTopic, props());
    await until(() => $('.exm-address'));
    ($('.exm-address input') ?? $('.exm-address button') ?? $('.exm-address')).click();
    await tick(20);
    remount(ExamTopic, props({ set: 'set-1' }));
    await until(() => $('.exm-instr'));
    expect($('.exm-instr').textContent).toBe('Прочитайте текст и выберите один вариант. Запишите ваш ответ.');
    expect($('.exm-q').textContent).toBe('Выберите вариант для пропуска (1).');
  });

  it('runs a set: answer, explanation, result, mistakes', async () => {
    mount(ExamTopic, props({ set: 'set-1' }));
    await until(() => $('.exm-opt'));
    expect($('.exm-passage').textContent).toContain('My day');
    expect($('.exm-pgap.is-current').textContent).toContain('(1)');
    expect($('.exm-fb')).toBeNull();
    await press('button', 'Подсказка');
    expect($('.exm-hint').textContent).toContain('подлежащее');

    await press('.exm-opt', 'wakes');
    expect($('.exm-fb').textContent).toContain('Верно');
    expect($('.exm-fb').textContent).toContain('окончание -s');
    expect(root.textContent).toContain('Форма для I, you, we, they.');
    await until(() => document.activeElement.textContent.includes('Дальше'));
    await press('button', 'Дальше');

    expect($('input.exm-input').getAttribute('lang')).toBe('en');
    expect(root.textContent).toContain('NOT DRINK');
    await type('do not drink');
    await submitForm();
    expect($('.exm-fb').textContent).toContain('Неверно');
    expect($('.exm-fb').textContent).toContain("Верный ответ: doesn't drinkЗасчитываются и: does not drink");
    expect(mistakes(store.theory.value, 'demo', 'a1-a4')).toEqual(['s1-2']);
    await press('button', 'Дальше');

    await press('.exm-part', 'go');
    expect($('.exm-fb').textContent).toContain('He goes to school every day.');
    expect(setResult(store.theory.value, 'demo', 'a1-a4', 'set-1')).toBeNull(); // not finished yet
    await press('button', 'Показать итог');

    expect($('.exm-summary__title').textContent).toBe('Верно 2 из 3');
    expect(setResult(store.theory.value, 'demo', 'a1-a4', 'set-1')).toEqual({ best: 67, ok: 2, total: 3 });
    expect(root.querySelectorAll('.exm-review')).toHaveLength(1);
    expect(byText('a', 'Следующий набор').getAttribute('href')).toContain('set=set-2');
    expect(topicTheory()).toMatchObject({ done: 1, average: 67, mistakes: 1 });
  });

  it('repeats only the mistakes and removes a corrected one', async () => {
    store.updateTheory((t) => saveAnswer(t, 'demo', 'a1-a4', 's2-1', false, NOW));
    mount(ExamTopic, props({ run: 'mistakes' }));
    await until(() => $('input.exm-input'));
    expect($('.exm-bank').textContent).toBe('sincefor');
    await press('.exm-bank button', 'since');
    await press('button', 'Проверить');
    expect($('.exm-fb').textContent).toContain('Верно');
    await press('button', 'Показать итог');
    expect($('.exm-summary__title').textContent).toBe('Верно 1 из 1');
    expect(mistakes(store.theory.value, 'demo', 'a1-a4')).toEqual([]);
    expect(store.theory.value.exams.demo.sets).toBeUndefined();
    remount(ExamTopic, props({ run: 'mistakes' }));
    await until(() => root.textContent.includes('Ошибок не осталось'));
  });

  it('keeps a run of mistakes from two tests in place while they get corrected', async () => {
    const second = { ...structuredClone(TEST), id: 'test-2', title: 'Полный тест 2' };
    const index = structuredClone(EXAMS);
    index.exams[0].tests.push({ ...index.exams[0].tests[0], id: 'test-2', title: second.title, file: 'exams/test-2.json' });
    useFiles({ ...FILES, 'exams/index.json': index, 'exams/test-2.json': second });
    for (const id of ['test:test-1:t1-a1', 'test:test-2:t1-a1']) store.updateTheory((t) => saveAnswer(t, 'demo', 'a1-a4', id, false, NOW));
    mount(ExamTopic, props({ run: 'mistakes' }));
    await until(() => $('.exm-opt'));
    const run = $('.exm-question');
    await press('.exm-opt', 'miss');
    await tick(60);
    expect(mistakes(store.theory.value, 'demo', 'a1-a4')).toHaveLength(1);
    expect($('.exm-question')).toBe(run); // neither a skeleton nor a new run
    expect($('.exm-fb').textContent).toContain('Верно');
    await press('button', 'Дальше');
    await press('.exm-opt', 'misses');
    await press('button', 'Показать итог');
    expect($('.exm-summary__title').textContent).toBe('Верно 1 из 2');
    expect(byText('button', 'Ещё раз')).toBeTruthy(); // the mistake of a full test is still there
  });

  it('ends the check of corrected mistakes without a dead end', async () => {
    store.updateTheory((t) => saveAnswer(t, 'demo', 'a1-a4', 's2-1', false, NOW));
    store.updateTheory((t) => saveAnswer(t, 'demo', 'a1-a4', 's2-1', true, NOW + MIN));
    mount(ExamTopic, props({ run: 'again' }));
    await until(() => $('input.exm-input'));
    await type('since');
    await submitForm();
    await press('button', 'Показать итог');
    expect($('.exm-summary__title').textContent).toBe('Верно 1 из 1');
    expect(byText('button', 'Ещё раз')).toBeUndefined();
    remount(ExamTopic, props({ run: 'again' }));
    await until(() => root.textContent.includes('Всё проверено'));
  });

  it('does not call the exam done for today after one answer', async () => {
    mount(ExamTopic, props({ set: 'set-1' }));
    await until(() => $('.exm-opt'));
    await press('.exm-opt', 'wakes');
    $('button[aria-label="Закончить набор"]').click();
    await until(() => byText('button', 'Закончить', document.querySelector('dialog, [role=dialog], [role=alertdialog]') ?? document));
    [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Закончить').click();
    await until(() => $('.exm-summary__title'));
    expect($('.exm-summary__title').textContent).toBe('Верно 1 из 1');
    expect(store.daily.value.exam ?? 0).toBe(0);
  });

  it('mixes all sets without writing a set result', async () => {
    mount(ExamTopic, props({ run: 'mix' }));
    await until(() => $('.exm-question'));
    for (let i = 0; i < 5; i++) {
      const option = $('.exm-opt, .exm-part');
      if (option) { option.click(); await tick(20); } else await press('button', 'Не знаю');
      await press('button', i < 4 ? 'Дальше' : 'Показать итог');
    }
    expect($('.exm-summary__title').textContent).toContain('из 5');
    expect(store.theory.value.exams.demo?.sets).toBeUndefined();
  });

  it('keeps an unfinished set while the learner looks at another page', async () => {
    mount(ExamTopic, props({ set: 'set-2' }));
    await until(() => $('input.exm-input'));
    await type('since');
    await submitForm();
    await press('button', 'Дальше');
    remount(ExamTopic, props());
    await until(() => $('.exm-resume'));
    expect($('.exm-resume').textContent).toContain('вопрос 2 из 2');
    remount(ExamTopic, props({ set: 'set-2' }));
    await until(() => $('input.exm-input'));
    expect(root.textContent).toContain('ten years');
    await type('for');
    await submitForm();
    await press('button', 'Показать итог');
    expect(setResult(store.theory.value, 'demo', 'a1-a4', 'set-2')).toEqual({ best: 100, ok: 2, total: 2 });
  });

  it('answers with number keys and goes on with Enter', async () => {
    mount(ExamTopic, props({ set: 'set-1' }));
    await until(() => $('.exm-opt'));
    await tick(60); // effects register the keys
    const key = (k) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    key('2');
    await until(() => $('.exm-fb'));
    expect($('.exm-fb').textContent).toContain('Верно');
  });

  it('puts words of the bank into the gaps one after another', async () => {
    const set = { id: 'set-gaps', title: 'Артикли', instruction: 'Вставь a, the или «–».', bank: ['a', 'the', '–'], items: [
      { id: 'g1', type: 'write', q: 'I saw ___ dog. ___ dog was black.', answers: ['a; the', 'a … the'], why: 'Сначала a, потом the.' },
      { id: 'g2', type: 'write', q: 'Rewrite: They build houses.', answers: ['Houses are built by them every single year.'], why: 'Пассив.' }] };
    useFiles({ ...FILES, 'exams/a1-a4.json': { ...TOPIC, sets: [set] } });
    mount(ExamTopic, props({ set: 'set-gaps' }));
    await until(() => root.querySelectorAll('input.exm-input').length === 2);
    await press('.exm-bank button', 'a');
    await press('.exm-bank button', 'the');
    expect([...root.querySelectorAll('input.exm-input')].map((i) => i.value)).toEqual(['a', 'the']);
    await press('button', 'Проверить');
    expect($('.exm-fb').textContent).toContain('Верно');
    expect($('.exm-fb').textContent).not.toContain('Засчитываются');
    await press('button', 'Дальше');
    expect($('textarea.exm-input')).not.toBeNull(); // a whole sentence gets more room
  });

  it('goes to the empty gap on Enter instead of checking half an answer', async () => {
    const set = { id: 'set-enter', title: 'Артикли', items: [{ id: 'g1', type: 'write', q: 'I saw ___ dog. ___ dog was black.', answers: ['a; the', 'a … the'], why: 'Сначала a, потом the.' }] };
    useFiles({ ...FILES, 'exams/a1-a4.json': { ...TOPIC, sets: [set] } });
    mount(ExamTopic, props({ set: 'set-enter' }));
    await until(() => root.querySelectorAll('input.exm-input').length === 2);
    await type('a');
    await submitForm();
    expect($('.exm-fb')).toBeNull();
    const second = root.querySelectorAll('input.exm-input')[1];
    expect(document.activeElement).toBe(second);
    second.value = 'the';
    second.dispatchEvent(new Event('input', { bubbles: true }));
    await tick(10);
    await submitForm();
    expect($('.exm-fb').textContent).toContain('Верно');
  });
});

// ---------------------------------------------------------------- full test
describe('full exam test', () => {
  const props = (query = {}) => ({ params: { exam: 'demo', test: 'test-1' }, query });
  const key = () => runKey('demo', 'test-1');
  const start = async () => {
    mount(ExamTest, props());
    await until(() => byText('button', 'Начать тест'));
    await press('button', 'Начать тест');
    await until(() => $('[role=timer]'));
  };

  it('tells about the rules before the start', async () => {
    mount(ExamTest, props());
    await until(() => byText('button', 'Начать тест'));
    expect(root.textContent).toContain('30 минут');
    expect(root.textContent).toContain('4 балла');
    expect(root.textContent).toContain('Таймер идёт и тогда, когда страница закрыта');
    expect(readRun(key())).toBeNull();
  });

  it('gives no help while the test runs', async () => {
    await start();
    for (let i = 0; i < 3; i++) {
      expect(root.querySelector('[data-gloss]')).toBeNull();
      expect(root.querySelector('[data-phrase-context]')).toBeNull();
      expect(byText('button', 'Подсказка')).toBeUndefined();
      expect(root.textContent).not.toContain('Секретная подсказка');
      expect($('.exm-fb')).toBeNull();
      const pick = $('.exm-opt, .exm-part');
      if (pick) { pick.click(); await tick(20); }
      expect(root.querySelector('.is-right, .is-wrong')).toBeNull();
      if (i < 2) await press('button', 'Дальше');
    }
  });

  it('keeps answers, flags, the place and the timer over a reload', async () => {
    await start();
    await press('.exm-opt', 'misses');
    await press('button', 'Отметить');
    await press('button', 'Дальше');
    const before = readRun(key());
    expect(before).toMatchObject({ answers: { 't1-a1': 1 }, flags: ['t1-a1'], at: 1 });
    remount(ExamTest, props());
    await until(() => $('[role=timer]'));
    expect($('.exm-head__title').textContent).toBe('Задание A2');
    expect(readRun(key()).endsAt).toBe(before.endsAt);
    await press('button', 'Предыдущий') .catch(() => $('[aria-label="Предыдущий вопрос"]').click());
    await tick(20);
    expect(byText('.exm-opt', 'misses').getAttribute('aria-pressed')).toBe('true');
    byText('.exm-opt', 'misses').click(); // a second click takes the answer back
    await tick(20);
    expect(readRun(key()).answers).toEqual({});
  });

  it('is not synced and belongs to one account', async () => {
    await start();
    await press('.exm-opt', 'misses');
    expect(store.theory.value.exams).toEqual({});
    expect(store.syncMeta.value.pending).not.toContain('theory');
    expect(key()).toContain('"guest"');
    const guest = key();
    store.auth.value = { user: { id: 7 } };
    expect(key()).not.toBe(guest);
    expect(readRun(key())).toBeNull();
    store.auth.value = null;
  });

  it('shows all questions with their state', async () => {
    await start();
    await press('.exm-opt', 'misses');
    await press('button', 'Отметить');
    $('[aria-label="Бланк ответов"]').click();
    await tick(20);
    const list = [...root.querySelectorAll('.exm-nav__q')];
    expect(list.map((b) => b.getAttribute('aria-label'))).toEqual(['A1: ответ B, отмечен', 'A2: без ответа', 'B1: без ответа']);
    expect(list[0].getAttribute('aria-current')).toBe('true');
    list[2].click();
    await tick(20);
    expect($('.exm-head__title').textContent).toBe('Задание B1');
    expect($('.exm-passage')).toBeNull();
  });

  it('warns about unanswered questions, then shows points, breakdown and review', async () => {
    await start();
    expect($('.exm-passage').textContent).toContain('A letter');
    await press('.exm-opt', 'misses');
    await press('button', 'Дальше');
    await press('button', 'Дальше');
    await type('Color.');
    await press('button', 'Сдать');
    const dialog = document.querySelector('[role=dialog], [role=alertdialog], dialog');
    expect(dialog.textContent).toContain('Без ответа 1 вопрос');
    expect(dialog.textContent).toContain('A2');
    await press('button', 'Вернуться');
    expect(readRun(key()).doneAt).toBeUndefined();
    await press('button', 'Сдать');
    await press('button', 'Сдать тест');
    expect(readRun(key()).doneAt).toBeGreaterThan(0);
    expect(location.hash).toContain('view=result');

    remount(ExamTest, props({ view: 'result' }));
    await until(() => $('.exm-result'));
    expect($('.exm-result__title').textContent).toBe('Полный тест 1: 2 из 4 баллов');
    expect($('.exm-result').textContent).toContain('Примерный балл');
    expect($('.exm-result').textContent).toContain('40 из 100');
    expect($('.exm-result').textContent).toContain('приблизительно');
    const again = byText('td a', 'Повторить');
    expect(again.getAttribute('href')).toBe('#/exams/demo/a1-a4');
    expect(root.querySelectorAll('.exm-review')).toHaveLength(3);
    expect(root.textContent).toContain('Подлежащее I.');
    expect(root.textContent).toContain('Оба написания верны.');
    expect(root.querySelector('[data-gloss]')).not.toBeNull();
    await press('button', 'Ошибки (1)').catch(() => press('label', 'Ошибки (1)'));
    expect(root.querySelectorAll('.exm-review')).toHaveLength(1);
    const r = testResult(store.theory.value, 'demo', 'test-1');
    expect(r.best).toMatchObject({ points: 2, max: 4, scaled: 40 });
    expect(r.log).toHaveLength(1);
    // The mistake waits in the practice of its topic; the question without a topic page stays in the review only.
    expect(mistakes(store.theory.value, 'demo', 'a1-a4')).toEqual(['test:test-1:t1-a1']);
    expect(store.theory.value.exams.demo.wrong.b1).toBeUndefined();
    remount(ExamTopic, { params: { exam: 'demo', topic: 'a1-a4' }, query: { view: 'practice' } });
    await until(() => root.textContent.includes('1 вопрос с неверным ответом'));
    remount(ExamTopic, { params: { exam: 'demo', topic: 'a1-a4' }, query: { view: 'practice', run: 'mistakes' } });
    await until(() => $('.exm-opt'));
    expect($('.exm-passage').textContent).toContain('A letter');
    await press('.exm-opt', 'miss');
    expect(mistakes(store.theory.value, 'demo', 'a1-a4')).toEqual([]);

    remount(ExamTest, props());
    await until(() => byText('button', 'Начать тест'));
    expect(root.textContent).toContain('Прошлые попытки');
    expect(byText('a', 'Разбор прошлой попытки').getAttribute('href')).toBe('#/exams/demo/test/test-1?view=result');
  });

  it('submits by itself when the time runs out', async () => {
    writeRun(key(), { ...newRun(30, Date.now() - 30 * MIN + 700), answers: { 't1-a1': 0 } });
    mount(ExamTest, props());
    await until(() => $('[role=timer]'));
    await until(() => readRun(key()).doneAt, 4000);
    expect(readRun(key()).auto).toBe(true);
    expect(testResult(store.theory.value, 'demo', 'test-1').log).toHaveLength(1);
  });

  it('asks what to do when the time ran out while the page was closed', async () => {
    writeRun(key(), { ...newRun(30, Date.now() - 90 * MIN), answers: { 't1-a1': 0 } });
    mount(ExamTest, props());
    await until(() => root.textContent.includes('Время теста вышло'));
    expect(testResult(store.theory.value, 'demo', 'test-1').log).toHaveLength(0);
    await press('button', 'Показать результат');
    const r = testResult(store.theory.value, 'demo', 'test-1');
    expect(r.best.points).toBe(1);
    expect(r.log[0].minutes).toBe(30);
  });

  it('grades the latest answers when the browser stops saving in the middle of a test', async () => {
    await start();
    await press('.exm-opt', 'misses'); // saved, wrong
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    await press('.exm-opt', 'miss'); // the first option: right, only this tab knows it
    expect(root.textContent).toContain('Браузер не даёт сохранить ответы');
    expect(readRun(key()).answers).toEqual({ 't1-a1': 0 });
    await press('button', 'Сдать');
    await press('button', 'Сдать тест');
    expect(testResult(store.theory.value, 'demo', 'test-1').best.points).toBe(1);
    full.mockRestore();
    clearRun(key()); // the copy in memory
  });

  it('brings the list of questions into view and closes it on a phone after a choice', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const focused = () => until(() => document.activeElement === $('[data-question]'));
    await start();
    await focused();
    scroll.mockClear();
    $('[aria-label="Бланк ответов"]').click();
    await until(() => $('.exm-nav') && scroll.mock.calls.length);
    expect(scroll).toHaveBeenCalledWith(0, 0);
    root.querySelectorAll('.exm-nav__q')[1].click();
    await until(() => !$('.exm-nav'));
    expect($('.exm-head__title').textContent).toBe('Задание A2');
    await focused();
    $('[aria-label="Бланк ответов"]').click();
    await until(() => $('.exm-nav'));
    root.querySelectorAll('.exm-nav__q')[1].focus();
    root.querySelectorAll('.exm-nav__q')[1].click(); // the same question: the focus must not get lost
    await until(() => !$('.exm-nav'));
    await focused();
  });

  it('goes on with Enter', async () => {
    await start();
    await until(() => document.activeElement === $('[data-question]'));
    $('[data-question]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await until(() => $('.exm-head__title').textContent === 'Задание A2');
  });

  it('names weak tasks that have no topic page yet', async () => {
    writeRun(key(), { ...newRun(30), answers: { 't1-a1': 0, 't1-a2': 1, 't1-b1': 'red' }, doneAt: Date.now() });
    mount(ExamTest, props({ view: 'result' }));
    await until(() => $('.exm-result'));
    expect(root.textContent).not.toContain('Слабых мест нет');
    expect(root.textContent).toContain('Меньше 70% баллов: B1');
  });

  it('ignores a broken saved run', async () => {
    localStorage.setItem(key(), '{"v":1,"answers":[]}');
    expect(readRun(key())).toBeNull();
    localStorage.setItem(key(), 'oops');
    expect(readRun(key())).toBeNull();
    const run = newRun(30, NOW);
    expect(runState(run, NOW + MIN)).toBe('active');
    expect(timeLeft(run, NOW - 60 * MIN)).toBe(30 * MIN); // the clock moved back
    expect(runState(run, NOW + 31 * MIN)).toBe('expired');
  });
});

// ---------------------------------------------------------------- published content, when there is any
describe('what to do next', () => {
  const DAY = 24 * 60 * MIN;
  const sets = (n) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, items: 10 }));
  const exam = { id: 'ct', topics: [{ id: 'a', sets: sets(2) }, { id: 'b', sets: sets(2) }], tests: [{ id: 't' }] };
  const add = (t, p) => ({ ...t, ...p });

  it('asks a corrected mistake once more after three days, then never again', () => {
    let t = add({}, saveAnswer({}, 'ct', 'a', 'i1', false, NOW));
    t = add(t, saveAnswer(t, 'ct', 'a', 'i1', true, NOW + MIN));
    expect(mistakes(t, 'ct', 'a')).toEqual([]);
    expect(rechecks(t, 'ct', 'a', NOW + DAY)).toEqual([]);
    expect(saveAnswer(t, 'ct', 'a', 'i1', true, NOW + DAY)).toBeNull();
    const later = NOW + (AGAIN_DAYS + 1) * DAY;
    expect(rechecks(t, 'ct', 'a', later)).toEqual(['i1']);
    const wrong = add(t, saveAnswer(t, 'ct', 'a', 'i1', false, later));
    expect(mistakes(wrong, 'ct', 'a')).toEqual(['i1']);
    const right = add(t, saveAnswer(t, 'ct', 'a', 'i1', true, later));
    expect(rechecks(right, 'ct', 'a', later + 30 * DAY)).toEqual([]);
    expect(mistakes(right, 'ct', 'a')).toEqual([]);
    // Another device still has the older mark: the later answer wins in both directions.
    expect(sameExams(mergeExams(t.exams, right.exams), mergeExams(right.exams, t.exams))).toBe(true);
    expect(rechecks({ exams: mergeExams(right.exams, t.exams) }, 'ct', 'a', later + 30 * DAY)).toEqual([]);
  });

  it('goes from new topics to mistakes, weak topics, a test and the sets left', () => {
    let t = {};
    const set = (topic, id, ok) => { t = add(t, saveSet(t, 'ct', topic, id, ok, 10, NOW)); };
    expect(examStep(t, exam, NOW)).toMatchObject({ kind: 'topic', topic: { id: 'a' } });
    set('a', 's0', 6);
    expect(examStep(t, exam, NOW)).toMatchObject({ kind: 'topic', topic: { id: 'b' } });
    set('b', 's0', 9);
    expect(examStep(t, exam, NOW)).toMatchObject({ kind: 'weak', topic: { id: 'a' }, average: 60 });
    set('a', 's0', 10);
    expect(examStep(t, exam, NOW)).toEqual({ kind: 'test' });
    t = add(t, saveTest(t, 'ct', 't', { points: 5, max: 10 }, NOW));
    expect(examStep(t, exam, NOW + DAY)).toMatchObject({ kind: 'practice', done: 1, sets: 2 });
    expect(examStep(t, exam, NOW + 8 * DAY)).toEqual({ kind: 'test' });
    for (let i = 0; i < 5; i++) t = add(t, saveAnswer(t, 'ct', 'b', `i${i}`, false, NOW));
    expect(examStep(t, exam, NOW)).toMatchObject({ kind: 'mistakes', topic: { id: 'b' }, n: 5 });
  });

  it('a finished weak topic does not hide the other weak ones', () => {
    const three = { ...exam, topics: [...exam.topics, { id: 'c', sets: sets(9) }] };
    let t = {};
    for (const [topic, id, ok] of [['a', 's0', 4], ['a', 's1', 4], ['b', 's0', 5], ['c', 's0', 10]]) t = add(t, saveSet(t, 'ct', topic, id, ok, 10, NOW));
    expect(examStep(t, three, NOW)).toMatchObject({ kind: 'weak', topic: { id: 'b' } });
  });

  it('closed mistakes do not push out the ones that wait for a check', () => {
    const wait = Object.fromEntries(Array.from({ length: LIMITS.fixed }, (_, i) => [`w${i}`, -(1000 + i)]));
    const closed = Object.fromEntries(Array.from({ length: LIMITS.closed + 20 }, (_, i) => [`c${i}`, -(9000 + i) - 0.5]));
    const kept = Object.keys(mergeExams({}, { ct: { wrong: { a: { ...wait, ...closed } } } }).ct.wrong.a);
    expect(kept.filter((id) => id[0] === 'w')).toHaveLength(LIMITS.fixed);
    expect(kept.filter((id) => id[0] === 'c')).toHaveLength(LIMITS.closed);
  });

  it('leads to a test that can be opened from the exam page itself', () => {
    const e = { id: 'ct', topics: [], tests: [{ id: 't1' }, { id: 't2' }] };
    expect(stepView(e, { kind: 'test' }).to).toBe('/exams/ct/test/t1');
    store.updateTheory((t) => saveTest(t, 'ct', 't1', { points: 5, max: 10 }, NOW));
    expect(stepView(e, { kind: 'test' }).to).toBe('/exams/ct/test/t2');
    expect(stepView(e, { kind: 'again', topic: { id: 'a', tasks: 'A1', title: 'x' }, n: 21 }).text).toContain('21 ошибку ты');
  });

  it('counts the pace up to the last week before the exam', () => {
    expect(pace({}, exam, null, '2026-12-25')).toEqual({ days: null, left: 4, perWeek: null });
    expect(pace({}, exam, '2027-01-15', '2026-12-25')).toEqual({ days: 21, left: 4, perWeek: 2 });
    expect(pace({}, exam, '2026-12-28', '2026-12-25').perWeek).toBe(4);
    expect(pace({}, exam, '2026-12-20', '2026-12-25')).toMatchObject({ days: -5, perWeek: null });
  });

  it('the exam page remembers the exam and its date', async () => {
    mount(Exam, { params: { exam: 'demo' } });
    await until(() => byText('button', 'Да, это мой экзамен'));
    await press('button', 'Да, это мой экзамен');
    expect(store.settings.value.exam).toEqual({ id: 'demo', date: null });
    await until(() => root.textContent.includes('Следующий шаг'));
    expect(byText('.exm-plan a', 'Открыть').getAttribute('href')).toBe('#/exams/demo/a1-a4');
    const input = $('.exm-plan input[type=date]');
    input.value = '2099-01-01';
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => root.textContent.includes('Осталось 2 набора'));
    expect(store.settings.value.exam.date).toBe('2099-01-01');
    await press('button', 'Больше не готовлюсь');
    expect(store.settings.value.exam).toBeNull();
  });
});

describe('exam content in the repository', () => {
  const files = {}; // what the data build would publish; nothing is written
  buildExams((name, json) => { files[name] = structuredClone(json); return name; }, () => {});
  const exams = files['exams/index.json']?.exams ?? [];

  const keysOf = (item) => {
    if (item.type === 'write') return item.answers;
    if (item.type === 'essay' || item.type === 'speak') return [{ shown: true, checks: item.checks.map((_, i) => i) }];
    if (item.type !== 'order') return [item.answer];
    const used = new Set();
    const pieces = orderPieces(item);
    return [item.parts.map((p) => { const i = pieces.findIndex((x, k) => x === p && !used.has(k)); used.add(i); return i; })];
  };

  it('every key is accepted by the answer check', () => {
    for (const [name, file] of Object.entries(files)) {
      for (const { id, item } of allQuestions(file.sets ?? file.sections)) {
        for (const k of keysOf(item)) expect(isRight(item, k), `${name} ${id}`).toBe(true);
      }
    }
  });

  it('a random CT variant is a whole exam, repeats for its seed and differs from the next one', () => {
    const ct = exams.find((e) => e.id === 'ct');
    expect(hasVariant(ct)).toBe(true);
    const topics = ct.topics.map((t) => files[t.file]);
    const ids = new Set();
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const test = randomTest(ct, topics, seed);
      const qs = allQuestions(test.sections);
      expect(qs.map((q) => q.no)).toEqual([...Array.from({ length: 18 }, (_, i) => `A${i + 1}`), ...Array.from({ length: 22 }, (_, i) => `B${i + 1}`)]);
      expect(new Set(qs.map((q) => q.id)).size).toBe(40);
      expect(gradeTest(test, {}).max).toBe(62);
      // Part A is answered by choice only; a question about a text brings its text.
      for (const q of qs) {
        expect(q.item.type === 'write', q.no).toBe(q.no.startsWith('B'));
        expect(Boolean(q.passage), q.no).toBe(['a1-a4', 'a9-a12', 'a15-a18', 'b4-b8', 'b19-b22'].includes(q.topic));
      }
      ids.add(qs.map((q) => q.id).join());
    }
    expect(randomTest(ct, topics, 'a')).toEqual(randomTest(ct, topics, 'a'));
    expect(ids.size).toBe(6);
  });

  it('every exam, topic and test opens', async () => {
    useFiles({ ...FILES, ...files, 'manifest.json': FILES['manifest.json'] });
    for (const exam of exams) {
      remount(Exam, { params: { exam: exam.id } });
      await until(() => $('h1')?.textContent === exam.title);
      expect(root.querySelectorAll('.exm-topic')).toHaveLength(exam.topics.length);
      for (const t of exam.topics) {
        remount(ExamTopic, { params: { exam: exam.id, topic: t.id } });
        await until(() => $('.exm-section'));
        expect(root.querySelectorAll('.exm-section'), t.id).toHaveLength(t.theory);
        // big topics have dozens of sets of one kind: twenty spread evenly are enough here, exams.js checks every item
        const step = Math.max(1, t.sets.length / 20);
        for (const s of t.sets.filter((_, k) => Math.floor(k / step) !== Math.floor((k - 1) / step))) {
          remount(ExamTopic, { params: { exam: exam.id, topic: t.id }, query: { view: 'practice', set: s.id } });
          await until(() => $('.exm-question'));
        }
      }
      for (const t of exam.tests) {
        localStorage.clear();
        remount(ExamTest, { params: { exam: exam.id, test: t.id } });
        await until(() => byText('button', 'Начать тест'));
        await press('button', 'Начать тест');
        await until(() => $('.exm-question'));
        writeRun(runKey(exam.id, t.id), { ...newRun(t.minutes), doneAt: Date.now() });
        remount(ExamTest, { params: { exam: exam.id, test: t.id }, query: { view: 'result' } });
        await until(() => root.querySelectorAll('.exm-review').length === t.items);
      }
    }
  }, 120_000);
});
