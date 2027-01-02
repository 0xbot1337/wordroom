// A running variant and what is said about it afterwards, on the published data: digits of the confidence question,
// a bank that changes, two tabs, the clock, an old attempt, remarks, the texts about the forecast.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'preact';
import { configureData, getExamsIndex, getLessonFile } from '../src/lib/data.js';
import { createStorage } from '../src/lib/storage.js';
import * as store from '../src/lib/store.js';
import { joinBank } from '../src/views/admin/exam-bank.js';
import { rowsOf } from '../src/views/admin/exam-dupes.js';
import ExamTest from '../src/views/exams/ExamTest.jsx';
import ExamTopic from '../src/views/exams/ExamTopic.jsx';
import { allQuestions, bankPlace, randomTest } from '../src/views/exams/model.js';
import { mistakes, saveAnswer } from '../src/views/exams/progress.js';
import ExamMap from '../src/views/exams/prep/Map.jsx';
import Tries from '../src/views/exams/prep/Tries.jsx';
import { distance, forecastOf } from '../src/views/exams/prep/forecast.js';
import { answersOf } from '../src/views/exams/prep/log.js';
import { attemptList, events, record, recordAttempt, rowOf, savePlan } from '../src/views/exams/prep/state.js';
import { newRun, readRun, runKey, runState, writeRun } from '../src/views/exams/run.js';

vi.mock('../src/lib/speech.js', async () => {
  const { signal } = await import('@preact/signals');
  return { play: vi.fn(), playSentence: vi.fn(), playSample: vi.fn(), stop: vi.fn(), isPlaying: signal(false), playingKey: signal(null), deviceVoices: signal([]), speechAvailable: () => false, canHear: () => false, hasEnglishDeviceVoice: () => false, neuralVoiceOn: () => false, initVoices: () => {}, rankVoices: () => [], voiceKey: () => '', RATES: [1], NEURAL_VOICES: ['heart'] };
});

const DATA = resolve(import.meta.dirname, '../public/data'), MIN = 60_000, DAY = 86_400_000;
const BASE = 'http://test.local/data/';
const diskFetch = async (url) => {
  const file = resolve(DATA, String(url).replace(BASE, ''));
  if (!String(url).startsWith(BASE) || !existsSync(file)) return { ok: false, status: 404, headers: { get: () => 'text/plain' }, json: async () => ({}) };
  return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => JSON.parse(readFileSync(file, 'utf8')) };
};
let root, exam;
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const until = async (fn) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > 8000) throw new Error(`not met: ${fn}\n${root.textContent.slice(0, 600)}`); await tick(15); } };
const show = async (C, props, text) => { render(null, root); render(<C params={{ exam: 'ct' }} {...props} />, root); await until(() => root.textContent.includes(text)); };
const open = (test, text, query = {}) => show(ExamTest, { params: { exam: 'ct', test }, query }, text);
const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(text));
const press = async (text) => { const b = button(text); if (!b) throw new Error(`no «${text}»: ${root.textContent.slice(0, 600)}`); b.click(); await tick(40); };
const hit = async (key) => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); await tick(40); };
const counted = () => root.querySelector('.exm-bar__count').textContent.replace('Ответы: ', '').replace('/', '');
/** The question takes the focus in the effects of the page: from then on it listens. */
const ready = () => until(() => root.querySelector('[data-question]') && document.activeElement === root.querySelector('[data-question]'));
const key = (test) => runKey('ct', test);
const fileOf = (test) => getLessonFile(exam.tests.find((t) => t.id === test).file);
const topicFiles = () => Promise.all(exam.topics.map((t) => getLessonFile(t.file)));
const good = (q) => (q.item.type === 'write' ? q.item.answers[0] : q.item.answer);
const bad = (q) => (q.item.type === 'write' ? 'zzz' : q.item.answer ? 0 : 1);
const mapOf = (qs, f) => Object.fromEntries(qs.map((q) => [q.id, f(q)]));
/** Another tab writes the run. */
const elsewhere = async (k, run) => { localStorage.setItem(k, JSON.stringify(run)); window.dispatchEvent(new StorageEvent('storage', { key: k })); await tick(50); };
const pastRandom = async (seed) => {
  const qs = allQuestions(randomTest(exam, await topicFiles(), seed).sections);
  recordAttempt('ct', { test: 'random', title: 'Случайный вариант', seed, at: Date.now() - DAY, minutes: 90, allowed: 120, points: 62, max: 62, scaled: 100, strict: true, tasks: [], rows: qs.map((q) => [q.id, q.topic, 1, good(q), 60, 0, '', '']), seen: 0 });
  return attemptList('ct')[0].id;
};
/** One solved variant in the log: enough for a forecast. */
const solved = async (test, share = 1) => {
  const qs = allQuestions((await fileOf(test)).sections);
  record('ct', qs.map((q, i) => rowOf({ q, topic: q.topic, id: `test:${test}:${q.id}`, value: 'x', right: (i * 7) % 10 < share * 10, seconds: 60, mode: 't', at: Date.now() - DAY })));
};
const sent = async () => {
  await press('Неправильный ключ'); await press('Отправить на проверку');
  await until(() => localStorage.getItem('wr_reports'));
  return JSON.parse(localStorage.getItem('wr_reports'))[0].exam;
};
/** Tasks of the panel «Задания экзамена» that get the remark. */
const attached = async (r) => {
  const files = [...await topicFiles(), ...await Promise.all(exam.tests.map((t) => getLessonFile(t.file)))];
  return joinBank(rowsOf(files), { queue: [], edits: [], reports: [{ id: '1', grp: r.group, item: r.item, category: 'key', message: 'm' }] }).filter((x) => x.reports.length);
};

beforeEach(async () => {
  localStorage.clear(); location.hash = '';
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  configureData({ base: BASE, fetch: diskFetch });
  exam = (await getExamsIndex()).exams.find((e) => e.id === 'ct');
  root = document.body.appendChild(document.createElement('div'));
});
afterEach(() => { render(null, root); root.remove(); vi.restoreAllMocks(); delete document.hidden; });

describe('a running variant', () => {
  it('digits set the confidence once the question is answered (ui0)', async () => {
    store.updateSettings({ examSure: true });
    await open('test-2', 'Перед началом');
    await press('Начать тест');
    await ready();
    const first = allQuestions((await fileOf('test-2')).sections)[0].id, run = () => readRun(key('test-2'));
    await hit('2');
    expect(run()).toMatchObject({ answers: { [first]: 1 }, sure: {} });
    expect(root.querySelector('.prep-sure')).not.toBeNull();
    await hit('4');
    expect(run().answers).toEqual({ [first]: 1 });
    expect(run().sure).toEqual({ [first]: 4 });
    root.querySelectorAll('.exm-opt')[2].click(); await tick(40); // the answer still changes by a click
    expect(run().answers).toEqual({ [first]: 2 });
  });

  it('no digits are promised where they go into the field (ui0)', async () => {
    store.updateSettings({ examSure: true });
    const qs = allQuestions((await fileOf('test-2')).sections), typed = qs.find((q) => q.item.type === 'write');
    for (const [q, n] of [[qs[0], 5], [typed, 0]]) {
      writeRun(key('test-2'), { ...newRun(120), answers: { [q.id]: good(q) }, at: qs.indexOf(q) });
      await open('test-2', 'Насколько уверен?');
      expect(root.querySelectorAll('.prep-sure__b')).toHaveLength(5);
      expect(root.querySelectorAll('.prep-sure kbd')).toHaveLength(n);
    }
  });

  it('digits keep choosing the answer when nobody asks about the confidence (ui0)', async () => {
    await open('test-2', 'Перед началом');
    await press('Начать тест');
    await ready();
    await hit('2'); await hit('3');
    expect(Object.values(readRun(key('test-2')).answers)).toEqual([2]);
  });

  it('a random variant keeps its tasks when the bank changes (ui1)', async () => {
    await open('random', 'Перед началом');
    await press('Начать тест');
    await until(() => root.querySelector('.exm-run'));
    const run = readRun(key('random')), qs = allQuestions(run.sections ?? randomTest(exam, await topicFiles(), run.seed).sections);
    expect(qs).toHaveLength(40);
    writeRun(key('random'), { ...run, answers: mapOf(qs, good), time: mapOf(qs, () => 60) });
    render(null, root);
    // The next release: every topic has lost one set.
    const topics = new Set(exam.topics.map((t) => `${BASE}${t.file}`));
    configureData({ base: BASE, fetch: async (u) => {
      const r = await diskFetch(u);
      if (!topics.has(String(u).split('?')[0])) return r;
      const f = await r.json(), gone = f.sets.find((s) => s.exam);
      return { ...r, json: async () => ({ ...f, sets: f.sets.filter((s) => s !== gone) }) };
    } });
    const changed = allQuestions(randomTest(exam, await topicFiles(), run.seed).sections).map((q) => q.id);
    expect(changed).not.toEqual(qs.map((q) => q.id));
    await open('random', 'Задание');
    expect(counted()).toBe('40 из 40');
    await press('Сдать'); await press('Сдать тест');
    await open('random', 'Разбор ответов', { view: 'result' });
    expect(root.querySelector('.exm-result__title').textContent).toContain('62 из 62');
  });

  it('a run of an older version has only the seed and still opens (ui1)', async () => {
    const qs = allQuestions(randomTest(exam, await topicFiles(), 'old').sections);
    writeRun(key('random'), { ...newRun(120), seed: 'old', answers: mapOf(qs, good) });
    await open('random', 'Задание');
    expect(counted()).toBe('40 из 40');
    localStorage.setItem(key('random'), JSON.stringify({ ...newRun(120), seed: 'old', sections: [null] }));
    expect(readRun(key('random')).sections).toBeUndefined();
  });

  it('a tab with an expired test goes on with the one started in another tab (ui2)', async () => {
    const k = key('test-2'), [a, b, c] = allQuestions((await fileOf('test-2')).sections).map((q) => q.id);
    writeRun(k, { ...newRun(120, Date.now() - 300 * MIN), answers: { [a]: 0 } });
    await open('test-2', 'Время теста вышло');
    await elsewhere(k, { ...newRun(120), answers: { [b]: 1, [c]: 1 } });
    expect(root.textContent).not.toContain('Время теста вышло');
    expect(counted()).toBe('2 из 40');
    expect(runState(readRun(k))).toBe('active');
  });

  it('«Показать результат» never submits a test that still has time (ui2)', async () => {
    const k = key('test-2'), [a, b] = allQuestions((await fileOf('test-2')).sections).map((q) => q.id);
    writeRun(k, { ...newRun(120, Date.now() - 300 * MIN), answers: { [a]: 0 } });
    await open('test-2', 'Время теста вышло');
    localStorage.setItem(k, JSON.stringify({ ...newRun(120), answers: { [b]: 1 } })); // the event has not come yet
    await press('Показать результат');
    expect(readRun(k).doneAt).toBeUndefined();
    expect(readRun(k).answers).toEqual({ [b]: 1 });
    expect(attemptList('ct')).toHaveLength(0);
    expect(root.querySelector('.exm-run')).not.toBeNull();
  });

  it('the free clock leaves out the time of a hidden tab (ui8)', async () => {
    await open('test-2', 'Перед началом');
    await press('Свободно'); await press('Начать тест');
    await ready();
    let hidden = true;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event('visibilitychange'));
    const real = Date.now.bind(Date);
    vi.spyOn(Date, 'now').mockImplementation(() => real() + 30 * MIN);
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    await tick(700);
    expect(root.querySelector('[role=timer]').textContent).toMatch(/^0:0\d$/);
  });
});

describe('past attempts while a variant is running', () => {
  it('the review of another random variant opens and the running one stays (ui7)', async () => {
    const id = await pastRandom('old'), run = { ...newRun(120, Date.now(), { free: true }), seed: 'new', answers: {} };
    writeRun(key('random'), run);
    await open('random', 'Разбор ответов', { try: id });
    expect(root.querySelector('.exm-run')).toBeNull();
    expect(readRun(key('random'))).toMatchObject({ seed: 'new', startedAt: run.startedAt });
    expect(readRun(key('random')).doneAt).toBeUndefined();
    await open('random', 'Задание');
    expect(root.querySelector('.exm-run')).not.toBeNull();
  });

  it('the review of the same fixed test waits and says so (ui7)', async () => {
    const qs = allQuestions((await fileOf('test-2')).sections);
    recordAttempt('ct', { test: 'test-2', title: 'Вариант 2', at: Date.now() - DAY, minutes: 90, allowed: 120, points: 62, max: 62, scaled: 100, strict: true, tasks: [], rows: qs.map((q) => [q.id, q.topic, 1, good(q), 60, 0, '', '']), seen: 0 });
    writeRun(key('test-2'), newRun(120));
    await open('test-2', 'Разбор прошлой попытки откроется, когда сдашь этот вариант', { try: attemptList('ct')[0].id });
    expect(root.querySelector('.exm-run')).not.toBeNull();
    expect(root.textContent).not.toContain('Разбор ответов');
  });
});

describe('a past random variant after the bank has changed', () => {
  /** A release without the exam sets that hold these tasks. */
  const release = (ids) => { const gone = new Set(ids); configureData({ base: BASE, fetch: async (u) => {
    const r = await diskFetch(u); if (!r.ok) return r;
    const f = await r.json(); if (!f.sets) return { ...r, json: async () => f };
    return { ...r, json: async () => ({ ...f, sets: f.sets.map((s) => ({ ...s, items: s.items.filter((i) => !gone.has(`${f.id}:${i.id}`)) })).filter((s) => s.items.length).reverse() }) };
  } }); };
  const solve = async () => {
    const run = { ...newRun(120), seed: 'kept', sections: randomTest(exam, await topicFiles(), 'kept').sections }, qs = allQuestions(run.sections);
    writeRun(key('random'), { ...run, answers: mapOf(qs, good), time: mapOf(qs, () => 60) });
    await open('random', 'Задание'); await press('Сдать'); await press('Сдать тест');
    localStorage.removeItem(key('random'));
    return { qs, a: attemptList('ct')[0] };
  };

  it('is put together from the ids of its tasks', async () => {
    const { qs, a } = await solve();
    expect(a.ids.flatMap(([, topic, , list]) => list.map((id) => `${topic}:${id}`))).toEqual(qs.map((q) => q.id));
    expect(JSON.stringify(a.ids).length).toBeLessThan(2000);
    release([]); // the same tasks in another order: the seed gives another variant now
    expect(allQuestions(randomTest(exam, await topicFiles(), 'kept').sections).map((q) => q.id)).not.toEqual(qs.map((q) => q.id));
    await open('random', 'Разбор ответов', { try: a.id });
    expect(root.querySelector('.exm-result__title').textContent).toContain('62 из 62');
    expect(root.textContent).not.toContain('больше нет в базе');
  });
  it('leaves out only the tasks that are gone and says how many', async () => {
    const { qs, a } = await solve(), gone = [qs[0], qs.at(-1)];
    release(gone.map((q) => q.id));
    await open('random', 'Разбор ответов', { try: a.id });
    expect(root.textContent).toContain('Заданий, которых больше нет в базе: 2.'); expect(root.textContent).toContain('Тогда вышло: 62 из 62');
    expect(root.textContent).toContain('38 из 38');
  });
  it('an attempt without ids is still made from its seed', async () => {
    const id = await pastRandom('old');
    await open('random', 'Разбор ответов', { try: id });
    release([]);
    await open('random', 'Разбор больше не собрать', { try: id });
  });
});

describe('what is said after a variant', () => {
  it('an unfinished variant counts as training, and both pages say so (ui3, ui4)', async () => {
    await solved('test-3');
    const before = forecastOf(exam, answersOf(events('ct')), []);
    const qs = allQuestions((await fileOf('test-2')).sections), some = qs.slice(0, 20);
    writeRun(key('test-2'), { ...newRun(120), answers: mapOf(some, bad), time: mapOf(some, () => 60) });
    await open('test-2', 'Задание');
    await press('Сдать'); await press('Сдать тест');
    expect(forecastOf(exam, answersOf(events('ct')), attemptList('ct')).points).toBeLessThan(before.points);
    await open('test-2', 'решён не до конца', { view: 'result' });
    expect(root.textContent).not.toContain('в прогноз он не войдёт');
    expect(root.textContent).toContain('учтутся в прогнозе как тренировка');
    await show(Tries, {}, 'Все попытки');
    expect(root.textContent).toContain('Решён не до конца или слишком быстро: в прогнозе как тренировка считаются только ответы, на которые ушло хотя бы 5 секунд.');
    expect(root.textContent).not.toMatch(/Знакомых заданий|прогноз почти не изменился/);
  });

  it('a variant clicked through does not count, and both pages say so (ui3)', async () => {
    await solved('test-3');
    const before = forecastOf(exam, answersOf(events('ct')), []), qs = allQuestions((await fileOf('test-2')).sections);
    writeRun(key('test-2'), { ...newRun(120), answers: mapOf(qs, bad), time: mapOf(qs, () => 1) });
    await open('test-2', 'Задание');
    await press('Сдать'); await press('Сдать тест');
    const after = forecastOf(exam, answersOf(events('ct')), attemptList('ct'));
    expect([after.answers, after.lo, after.hi]).toEqual([before.answers, before.lo, before.hi]);
    await open('test-2', 'Вариант решён не до конца или слишком быстро', { view: 'result' });
    expect(root.textContent).toContain('Ответы, на которые ушло хотя бы 5 секунд, учтутся в прогнозе как тренировка');
    await show(Tries, {}, 'Все попытки');
    expect(root.textContent).toContain('Решён не до конца или слишком быстро');
  });

  it('a finished variant with familiar tasks names their number (ui4)', async () => {
    const qs = allQuestions((await fileOf('test-2')).sections);
    recordAttempt('ct', { test: 'test-2', title: 'Вариант 2', at: Date.now() - DAY, minutes: 90, allowed: 120, points: 62, max: 62, scaled: 100, strict: true, tasks: [], rows: qs.map((q) => [q.id, q.topic, 1, good(q), 60, 0, '', '']), seen: 3 });
    await show(Tries, {}, 'Все попытки');
    expect(root.textContent).toContain('Знакомых заданий: 3, они прогноз не меняют.');
  });

  it('a goal at the middle of the forecast does not lack «0 баллов» (ui9)', async () => {
    await solved('test-3', 0.7);
    const f = forecastOf(exam, answersOf(events('ct')), []), goals = Array.from({ length: 101 }, (_, i) => i).map((t) => ({ t, d: distance(exam, f, t) }));
    const near = goals.filter(({ d }) => d.inside && !d.done && d.gap === 0), far = goals.find(({ d }) => d.inside && d.gap > 0);
    expect(near.length).toBeGreaterThan(0);
    const mid = Math.round(f.scaled.mid), even = near.findLast(({ t }) => t <= mid), above = near.find(({ t }) => t > mid);
    savePlan('ct', { target: even.t });
    await show(ExamMap, {}, 'внутри диапазона');
    expect(root.textContent).toContain(`Цель ${even.t} внутри диапазона: вероятный результат уже не ниже неё, но запаса пока нет.`);
    savePlan('ct', { target: above.t });
    await show(ExamMap, {}, `Цель ${above.t} внутри диапазона, до неё не хватает меньше одного первичного балла.`);
    expect(root.textContent).not.toMatch(/примерно 0 баллов|уже не ниже неё/);
    savePlan('ct', { target: far.t });
    await show(ExamMap, {}, 'До неё не хватает примерно');
  });
});

describe('remarks on tasks', () => {
  it('knows where the bank keeps a question (ui5)', () => {
    expect(bankPlace('a1-a4', 'a1-a4:exam-4-2-5')).toEqual({ group: 'a1-a4', item: 'exam-4-2-5' });
    expect(bankPlace('a5', 'test:test-2:a5')).toEqual({ group: 'test-2', item: 'a5' });
    expect(bankPlace('a5', 'exam-1-1-1')).toEqual({ group: 'a5', item: 'exam-1-1-1' });
  });

  it('a remark from a random variant reaches its task (ui5, server2)', async () => {
    writeRun(key('random'), { ...newRun(120), seed: 'seedabcd', doneAt: Date.now() });
    await open('random', 'Разбор ответов', { view: 'result' });
    const q = allQuestions(randomTest(exam, await topicFiles(), 'seedabcd').sections)[0];
    root.querySelector('.exm-review .report-open').click(); await tick(60);
    const r = await sent();
    expect(r).toMatchObject({ exam: 'ct', group: q.topic, item: q.id.slice(q.topic.length + 1) });
    expect(await attached(r)).toHaveLength(1);
  });

  it('a remark from «Мои ошибки» reaches the task of its variant (ui5, server2)', async () => {
    const q = allQuestions((await fileOf('test-2')).sections).find((x) => x.item.type === 'choice' && !x.passage);
    store.updateTheory((t) => saveAnswer(t, 'ct', q.topic, `test:test-2:${q.id}`, false));
    await show(ExamTopic, { params: { exam: 'ct', topic: q.topic }, query: { view: 'practice', run: 'mistakes' } }, 'Вопрос 1');
    await until(() => root.querySelector('.exm-opt'));
    root.querySelectorAll('.exm-opt')[bad(q)].click(); await tick(40);
    root.querySelector('.exm-links .report-open').click(); await tick(60);
    const r = await sent();
    expect(r).toMatchObject({ exam: 'ct', group: 'test-2', item: q.id });
    expect(await attached(r)).toHaveLength(1);
  });
});

describe('an expired variant submitted days later', () => {
  it('does not bring back a mistake corrected in the meantime (ui6)', async () => {
    const q = allQuestions((await fileOf('test-2')).sections)[0], id = `test:test-2:${q.id}`, now = Date.now();
    store.updateTheory((t) => saveAnswer(t, 'ct', q.topic, id, false, now - 5 * DAY));
    store.updateTheory((t) => saveAnswer(t, 'ct', q.topic, id, true, now - DAY));
    writeRun(key('test-2'), { ...newRun(120, now - 3 * DAY - 120 * MIN), answers: { [q.id]: bad(q) } });
    await open('test-2', 'Время теста вышло');
    await press('Показать результат');
    expect(readRun(key('test-2')).doneAt).toBeLessThan(now - 2 * DAY);
    expect(mistakes(store.theory.value, 'ct', q.topic)).toEqual([]);
  });

  it('does not win over answers given in the minute in which it is submitted', async () => {
    const q = allQuestions((await fileOf('test-2')).sections)[0], id = `test:test-2:${q.id}`;
    vi.spyOn(Date, 'now').mockReturnValue(Math.floor(Date.now() / MIN) * MIN + 1000); // one minute for everything
    for (const right of [false, false, true]) store.updateTheory((t) => saveAnswer(t, 'ct', q.topic, id, right));
    expect(mistakes(store.theory.value, 'ct', q.topic)).toEqual([]);
    const run = { ...newRun(120, Date.now() - 125 * MIN), answers: { [q.id]: bad(q) } };
    vi.restoreAllMocks();
    writeRun(key('test-2'), run);
    await open('test-2', 'Время теста вышло');
    await press('Показать результат');
    expect(readRun(key('test-2')).doneAt).toBeLessThan(Date.now());
    expect(mistakes(store.theory.value, 'ct', q.topic)).toEqual([]);
  });

  it('a live answer always counts, a late one only when it is the newer one', () => {
    const now = Date.now(), on = (t, right, ...o) => ({ ...t, ...saveAnswer(t, 'ct', 'a5', 'q', right, ...o) }), open = (t) => mistakes(t, 'ct', 'a5').length;
    let t = {};
    for (let i = 0; i < 9; i++) { t = on(t, i % 2 > 0, now); expect(open(t)).toBe(i % 2 ? 0 : 1); } // all in one minute
    expect(saveAnswer(t, 'ct', 'a5', 'q', true, now - MIN, true)).toBeNull();
    expect(saveAnswer(t, 'ct', 'a5', 'q', true, now, true)).toBeNull();
    expect(open(on(t, true, now + 20 * MIN, true))).toBe(0);
  });

  it('a mark from a fast clock can still be corrected (ui6)', () => {
    const t = { ...saveAnswer({}, 'ct', 'a5', 'q', false, Date.now() + 5 * DAY) };
    expect(mistakes({ ...t, ...saveAnswer(t, 'ct', 'a5', 'q', true) }, 'ct', 'a5')).toEqual([]);
  });
});
