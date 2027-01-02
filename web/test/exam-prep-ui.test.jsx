// Pages of the exam preparation on the published data: a newcomer, a training, an account change, a given up variant.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'preact';
import { configureData, getExamsIndex, getLessonFile } from '../src/lib/data.js';
import { addDays, formatDay } from '../src/lib/date.js';
import { createStorage } from '../src/lib/storage.js';
import * as store from '../src/lib/store.js';
import { allQuestions, gradeTest } from '../src/views/exams/model.js';
import ExamTest from '../src/views/exams/ExamTest.jsx';
import Errors from '../src/views/exams/prep/Errors.jsx';
import ExamMap from '../src/views/exams/prep/Map.jsx';
import { buildPlan, defaultPlan, planState } from '../src/views/exams/prep/plan.js';
import { PrepCard } from '../src/views/exams/prep/PrepCard.jsx';
import { diagnosticSize } from '../src/views/exams/prep/pick.js';
import Plan from '../src/views/exams/prep/Plan.jsx';
import Train from '../src/views/exams/prep/Train.jsx';
import Tries from '../src/views/exams/prep/Tries.jsx';
import { attemptList, events, prepState, record, recordAttempt, rowOf, savePlan, savedPlan } from '../src/views/exams/prep/state.js';

vi.mock('../src/lib/speech.js', async () => {
  const { signal } = await import('@preact/signals');
  return { play: vi.fn(), playSentence: vi.fn(), playSample: vi.fn(), stop: vi.fn(), isPlaying: signal(false), playingKey: signal(null), deviceVoices: signal([]), speechAvailable: () => false, canHear: () => false, hasEnglishDeviceVoice: () => false, neuralVoiceOn: () => false, initVoices: () => {}, rankVoices: () => [], voiceKey: () => '', RATES: [1], NEURAL_VOICES: ['heart'] };
});

const DATA = resolve(import.meta.dirname, '../public/data'), DAY = 86_400_000;
const diskFetch = async (url) => {
  const file = resolve(DATA, String(url).replace('http://test.local/data/', ''));
  if (!String(url).startsWith('http://test.local/data/') || !existsSync(file)) return { ok: false, status: 404, headers: { get: () => 'text/plain' }, json: async () => ({}) };
  return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => JSON.parse(readFileSync(file, 'utf8')) };
};
let root, exam;
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const until = async (fn) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > 8000) throw new Error(`not met: ${fn}\n${root.textContent.slice(0, 600)}`); await tick(15); } };
const show = async (C, props, text) => { render(null, root); render(<C params={{ exam: 'ct' }} {...props} />, root); await until(() => root.textContent.includes(text)); };
const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(text));
const press = async (text) => { const b = button(text); if (!b) throw new Error(`no «${text}»: ${root.textContent.slice(0, 600)}`); b.click(); await tick(40); };

beforeEach(async () => {
  localStorage.clear(); location.hash = '';
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  configureData({ base: 'http://test.local/data/', fetch: diskFetch });
  exam = (await getExamsIndex()).exams.find((e) => e.id === 'ct');
  root = document.body.appendChild(document.createElement('div'));
});
afterEach(() => { render(null, root); root.remove(); });

describe('exam preparation pages', () => {
  it('show a newcomer no numbers that are not known', async () => {
    await show(ExamMap, {}, 'Карта готовности');
    await until(() => /данных мало|Пока/.test(root.textContent));
    expect(root.textContent).not.toMatch(/\d+–\d+ из 100/);
    expect(root.textContent).toMatch(/Нужно ещё \d+ \S+ на новые задания в вариантах, диагностике или по видам заданий\./);
    await show(Plan, {}, 'Диагностика');
    await show(PrepCard, { exam }, 'Двадцать два задания покажут, с чего начать.');
    expect(diagnosticSize(exam, 'quick')).toBe(22);
    await show(Errors, {}, 'Мои ошибки');
    await show(Tries, {}, 'Мои варианты');
  });

  it('a training writes the answer down, explains it and the mistake gets a date', async () => {
    await show(Train, { query: { mode: 'weak', skills: 'v.form.noun', n: '5' } }, 'Не знаю');
    await press('Не знаю');
    expect(events('ct').filter((e) => e.kind === 'answer')).toHaveLength(1);
    expect(root.textContent).toContain('Верный ответ');
    await press('Подробный разбор');
    await until(() => /Навык:/.test(root.textContent));
    expect(prepState(exam).errors).toHaveLength(1);
  });

  it('a check of one skill is marked in the log, a check of a kind of task is not', async () => {
    for (const [query, by] of [[{ skill: 'v.form.noun' }, true], [{ topic: 'b19-b22' }, false]]) {
      await show(Train, { query: { mode: 'check', ...query } }, 'Не знаю');
      await press('Не знаю');
      await until(() => events('ct').filter((e) => e.kind === 'answer').length === (by ? 1 : 2));
      expect(events('ct').filter((e) => e.kind === 'answer').map((e) => [e.mode, e.bySkill])).toContainEqual(['c', by]);
    }
  });

  describe('the dialog of a day', () => {
    const plan = { ...defaultPlan(), mix: 100, mode: 'intense', week: [30, 30, 30, 30, 30, 90, 0] };
    /** Opens the day of the second variant: the first one may be too near to move. */
    const openDay = async () => {
      savePlan('ct', plan);
      await show(Plan, {}, 'Дальше'); await press('Ещё две недели');
      const day = buildPlan(exam, savedPlan('ct'), planState(exam, events('ct')), { length: 28 }).filter((d) => d.test)[1].date;
      root.querySelector(`[aria-label="Изменить ${formatDay(day)}"]`).click();
      await until(() => document.querySelector('[role=dialog], dialog'));
      return day;
    };
    const moveTo = async (date) => { const el = document.querySelector('input[type=date]'); el.value = date; el.dispatchEvent(new Event('input', { bubbles: true })); await tick(40); };
    const alert = () => document.querySelector('.prep-form [role=alert]')?.textContent ?? '';

    it('says before the move that a variant gets lost', async () => {
      const day = await openDay();
      await moveTo(addDays(day, 1)); expect(alert()).toBe('');
      await moveTo(addDays(day, 4)); expect(alert()).toContain(`Полный вариант ${formatDay(addDays(day, 7))} выпадет из плана.`);
      await moveTo(addDays(day, 8)); expect(alert()).toContain(`Полный вариант ${formatDay(day)} выпадет`);
      expect(savedPlan('ct').days).toEqual({});
      await press('Перенести');
      expect(savedPlan('ct').days).toMatchObject({ [day]: { off: true } });
    });
    it('asks once more when a shorter day takes the variant away', async () => {
      const day = await openDay(), field = () => document.querySelector('.prep-form [role=combobox]');
      const choose = async (v) => { field().click(); await tick(40); [...document.querySelectorAll('[role=option]')].find((o) => o.textContent.trim() === v).click(); await tick(40); };
      await choose('15 мин');
      expect(alert()).toContain(`Полный вариант ${formatDay(day)} выпадет`); expect(savedPlan('ct').days).toEqual({});
      await press('Оставить как есть');
      expect(alert()).toBe(''); expect(field().textContent).toContain('90 мин');
      await choose('15 мин'); await press('Всё равно изменить');
      expect(savedPlan('ct').days).toEqual({ [day]: { min: 15 } });
      expect(document.querySelector('.prep-form')).toBeNull();
    });
  });

  it('keys of the training never come from the full variants', async () => {
    const control = new Set();
    for (const t of exam.tests) for (const q of allQuestions((await getLessonFile(t.file)).sections)) control.add(q.item.q ?? q.item.parts.join(' '));
    let same = 0;
    for (const t of exam.topics) for (const s of (await getLessonFile(t.file)).sets) for (const it of s.items) if (it.passage == null && (it.q ?? it.parts?.join(' ') ?? '').length > 25 && control.has(it.q ?? it.parts?.join(' '))) same++;
    expect(same).toBe(0);
  });

  it('a variant that was given up is kept, but stays out of the forecast', async () => {
    await show(ExamTest, { params: { exam: 'ct', test: 'test-2' } }, 'Перед началом');
    expect(root.textContent).toContain('Свободно, без лимита');
    await press('Начать тест');
    await until(() => root.querySelector('.exm-opt'));
    root.querySelector('.exm-opt').click(); await tick(30);
    await press('Сдать');
    await until(() => document.querySelector('[role=alertdialog],[role=dialog]'));
    [...document.querySelectorAll('[role=alertdialog] button,[role=dialog] button')].find((b) => b.textContent.includes('Сдать')).click();
    await until(() => attemptList('ct').length === 1);
    expect(attemptList('ct')[0]).toMatchObject({ whole: false, fresh: false });
    expect(events('ct').filter((e) => e.kind === 'answer' && !e.blank).length).toBeLessThanOrEqual(1);
  });

  it('compares two solved variants', async () => {
    for (const [n, share] of [[0, 0.5], [1, 0.8]]) {
      const test = await getLessonFile(exam.tests[n].file), qs = allQuestions(test.sections), answers = {};
      qs.forEach((q, i) => { answers[q.id] = i / qs.length < share ? (q.item.type === 'write' ? q.item.answers[0] : q.item.answer) : q.item.type === 'choice' ? (q.item.answer + 1) % q.item.options.length : 'zzz'; });
      const g = gradeTest(test, answers), at = Date.now() - (9 - n * 5) * DAY;
      record('ct', qs.map((q) => rowOf({ q, topic: q.topic, id: `test:${test.id}:${q.id}`, value: answers[q.id], right: g.marks[q.id], seconds: 60, mode: 't', at })));
      recordAttempt('ct', { test: test.id, title: test.title, at, minutes: 90, allowed: 120, points: g.points, max: g.max, scaled: g.scaled, strict: true, tasks: [], rows: qs.map((q) => [q.id, q.topic, g.marks[q.id] ? 1 : 0, answers[q.id], 60, 0, q.item.sk[0], q.item.level]), seen: 0 });
    }
    await show(Tries, {}, 'процентных пункт');
    await show(ExamMap, {}, 'из 100');
    expect(root.textContent).toContain('Повторно решённые задания и раунды по слабым темам и ошибкам не учитываются.');
    expect(root.textContent).toMatch(/\d+–\d+ из 100/);
    expect(root.textContent).toContain('не обещание');
  });
});
