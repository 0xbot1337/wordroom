// «Ученики» (views/admin/Student*) and «Слова от преподавателя» (components/TeacherWords.jsx).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import * as store from '../src/lib/store.js';
import { createStorage } from '../src/lib/storage.js';
import { configureData, clearDataCache } from '../src/lib/data.js';
import { addDays, dayKey } from '../src/lib/date.js';
import { planDay } from '../src/lib/daily-plan.js';
import { resolveItem } from '../src/study/adapters.js';
import Students from '../src/views/admin/Students.jsx';
import { findToAssign, nameWords, siteKeys } from '../src/views/admin/StudentData.js';
import { lessonTasks, sheetText } from '../src/views/admin/StudentLesson.js';
import { Homework } from '../src/components/Homework.jsx';
import { dueOf, homeworkPath, progressOf } from '../src/lib/homework.js';
import { TeacherWords, learnAssigned } from '../src/components/TeacherWords.jsx';

const FILES = {
  'manifest.json': { version: 't', levels: ['A1'], chunkSize: 200, files: { search: 'search.json', phrasal: 'phrasal.json', colloc: 'colloc.json', levels: {}, details: {} } },
  'search.json': {
    fields: ['id', 'en', 'ru', 'level', 'pos', 'ix', 'lsrc'],
    rows: [['A1:give', 'give', 'давать, дать', 'A1', 'verb', 0, 'w'], ['A1:gift', 'gift', 'подарок', 'A1', 'noun', 1, 'w'], ['A1:forgive', 'forgive', 'прощать', 'A2', 'verb', 2, 'w']],
  },
  'phrasal.json': { entries: [{ id: 'give up', en: 'give up', ru: 'сдаваться', example: 'Do not give up.', exampleRu: 'Не сдавайся.', groups: [] }], lexicon: { 'give up': { ipa: 'ɡɪv ʌp' } }, groups: {} },
  'colloc.json': { fields: ['id', 'en', 'ru', 'head', 'level', 'fine', 'pattern', 'ex', 'exRu', 'n'], rows: [['give advice', 'give advice', 'дать совет', 'advice', 'B1', 'B1', 'vn', 'She gave me advice.', 'Она дала мне совет.', 5]], patterns: {} },
};
const reply = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => 'application/json' }, json: async () => body });
const dataFetch = async (url) => {
  const body = FILES[url.replace('http://test.local/data/', '')];
  return body ? reply(body) : reply({}, 404);
};
const word = (key, en, more = {}) => ({
  key, en, ru: `перевод ${en}`, level: 'A1', pos: 'noun', ipa: 'test', ex: `Example with ${en}.`, status: 'learning', firstSeen: '2026-12-01',
  hard: false, fav: false, lapses: 0, fails: 0, usedOn: null, times: 0, assigned: null, ...more,
});

let root;
let calls;
let routes; // 'METHOD /path' (without the query) → body | (request) => body
beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  configureData({ base: 'http://test.local/data/', fetch: dataFetch });
  clearDataCache?.();
  sessionStorage.clear();
  calls = [];
  routes = {};
  vi.stubGlobal('fetch', async (url, { method, body }) => {
    const [path, query = ''] = String(url).split('?');
    const call = { method, path, query: Object.fromEntries(new URLSearchParams(query)), body: body && JSON.parse(body) };
    calls.push(call);
    const route = routes[`${method} ${path}`];
    if (route === undefined) return reply({ error: { code: 'not_found', message: 'Нет такого адреса' } }, 404);
    const res = typeof route === 'function' ? route(call) : route;
    return res?.fail ? reply({ error: { code: 'x', message: 'Ошибка сервера' } }, res.fail) : reply(res);
  });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  act(() => { render(null, root); });
  root.remove();
  vi.unstubAllGlobals();
});

const tick = (ms = 0) => new Promise((r) => { setTimeout(r, ms); });
async function until(fn, timeout = 3000) {
  const t0 = Date.now();
  for (;;) {
    let value = false;
    await act(async () => { await tick(5); });
    try { value = fn(); } catch { value = false; }
    if (value) return value;
    if (Date.now() - t0 > timeout) throw new Error(`condition not met: ${fn}\n${text()}`);
  }
}
const text = () => root.textContent.replace(/\s+/g, ' ');
const button = (name) => [...root.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(name));
const click = async (name) => {
  const b = button(name);
  if (!b) throw new Error(`no button «${name}»: ${text()}`);
  await act(async () => { b.click(); });
};
const type = (el, value) => act(async () => { el.value = value; el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); });
const field = (name) => [...root.querySelectorAll('label')].find((l) => l.textContent.trim().startsWith(name)).querySelector('input,select,textarea');
const last = (method, end) => calls.filter((c) => c.method === method && c.path.endsWith(end)).at(-1);

// ---------------------------------------------------------------- the lesson sheet
describe('lesson sheet', () => {
  const words = ['time', 'work', 'happy', 'run', 'give up', 'car', 'home', 'cold', 'write', 'money', 'road', 'say']
    .map((en, i) => word(`words:A1:${en}`, en, { pos: ['noun', 'verb', 'adj', null][i % 4] }));

  it('gives every chosen word to exactly one task, for any size and round', () => {
    for (let n = 1; n <= words.length; n++) {
      for (let round = 0; round < 12; round++) {
        const tasks = lessonTasks(words.slice(0, n), round);
        const said = tasks.join('\n');
        for (const w of words.slice(0, n)) expect(said.split(`«${w.en}»`).length - 1).toBe(1);
        expect(tasks.length).toBe(new Set(tasks).size);
      }
    }
    expect(lessonTasks([])).toEqual([]);
    expect(lessonTasks(words, 1)).not.toEqual(lessonTasks(words, 0));
    expect(lessonTasks(words, 1)).toEqual(lessonTasks(words, 1));
  });

  it('makes a text with transcription, translation, example and an empty line', () => {
    const list = [words[0], word('custom:x', 'by the way', { ru: 'кстати', ipa: '', ex: '' })];
    const sheet = sheetText({ student: 'Анна', date: '2026-12-08', words: list, tasks: ['Задание.'] });
    expect(sheet).toContain('Анна, 8 декабря');
    expect(sheet).toContain('1. time /test/ — перевод time\n   Пример: Example with time.\n   Твоё предложение: ____');
    expect(sheet).toContain('2. by the way — кстати\n   Твоё предложение: ____');
    expect(sheet).toContain('Говорим вслух\n1. Задание.');
  });
});

describe('dictionary lookups', () => {
  it('names site words the server does not know and keeps own words', async () => {
    const [phrasal, colloc, own, lost] = await nameWords([
      word('phrasal:give up', null, { ru: null, ipa: '', ex: '', pos: null }), word('colloc:give advice', 'give advice', { ru: null, ex: '' }),
      word('custom:1', 'by the way'), word('phrasal:gone', null, { ru: null }),
    ]);
    expect([phrasal.en, phrasal.ru, phrasal.ipa, phrasal.ex, phrasal.pos]).toEqual(['give up', 'сдаваться', 'ɡɪv ʌp', 'Do not give up.', 'phrasal']);
    expect(colloc.ru).toBe('дать совет');
    expect(own.ru).toBe('перевод by the way');
    expect([lost.en, lost.ru]).toEqual(['gone', '']);
  });

  it('finds words to assign: exact first, then the beginning, then inside', async () => {
    expect((await findToAssign('give')).map((w) => w.key)).toEqual(['words:A1:give', 'phrasal:give up', 'colloc:give advice', 'words:A1:forgive']);
    expect((await findToAssign('дать')).map((w) => w.key)[0]).toBe('words:A1:give');
    expect(await findToAssign('g')).toEqual([]);
    expect(await siteKeys('сдав', 'en')).toEqual(['phrasal:give up']);
  });

  it('names every match of a broad search, not only the first hundreds', async () => {
    const original = FILES['colloc.json'];
    const many = Array.from({ length: 900 }, (_, i) => [`c:${i}`, `make ${i}`, `сделать ${i}`, 'make', 'B1', 'B1', 'vn', '', '', 1]);
    FILES['colloc.json'] = { ...original, rows: many };
    clearDataCache?.();
    try { expect(await siteKeys('де', 'en')).toHaveLength(900); } finally { FILES['colloc.json'] = original; }
  });
});

// ---------------------------------------------------------------- «Ученики»
const student = { id: '5', name: 'Анна', email: 'a@example.com', telegram: null, createdAt: '2026-11-01T10:00:00Z', active: '2026-12-07T10:00:00Z' };
const overview = {
  student, level: 'B1', goal: { id: 'travel', minutes: 15, dailyNew: 10 }, placement: { level: 'B1', vocab: 3000 }, streak: 4, today: null,
  collections: { words: { known: 12, learning: 7, hard: 1 }, custom: { known: 0, learning: 2, hard: 0 } },
  levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((level, i) => ({ level, known: i ? 0 : 12, learning: i ? 0 : 7 })),
  days: Array.from({ length: 90 }, (_, i) => ({ date: dayKey(new Date(2026, 8, 10 + i)), reviews: i === 89 ? 20 : 0, wrong: i === 89 ? 5 : 0, fresh: i === 89 ? 3 : 0 })),
  weak: [word('words:A1:weak', 'weak', { lapses: 3, fails: 2 })],
  grammar: [{ id: 'present-simple', read: true, exercises: 2, ok: 9, total: 10, at: Date.UTC(2026, 11, 1) }], speaking: [],
  exams: [{ id: 'ct', topics: [{ id: 'a1', sets: 2, average: 80, mistakes: 1, at: null }], tests: [{ id: 't1', points: 31, max: 40, scaled: 78, at: null }] }],
};
const base = '/api/admin/students';

describe('«Ученики»', () => {
  let errors;
  const list = [{ id: '5', name: 'Анна', email: 'a@example.com', telegram: null, active: null, known: 12, learning: 9, fresh: 3, reviews: 20, streak: 4 }];
  beforeEach(() => {
    errors = [];
    routes[`GET ${base}`] = ({ query }) => (query.q === 'нет' ? { total: 0, pageSize: 30, students: [] } : { total: 1, pageSize: 30, students: list });
    routes[`GET ${base}/5`] = overview;
    routes[`POST ${base}/5/words`] = { total: 2, pageSize: 40, words: [word('words:A1:gift', 'gift'), word('custom:1', 'by the way', { status: 'known' })] };
    routes[`GET ${base}/5/pick`] = ({ query }) => ({ total: 2, words: [{ ...word(`words:A1:p${query.page}`, `pick${query.page}`), recent: true, weak: false }] });
    routes[`POST ${base}/5/lesson`] = ({ body }) => ({ ok: true, changed: body.keys.length });
    routes[`GET ${base}/5/assigned`] = { items: [{ id: '9', key: 'words:A1:old', en: 'old', ru: 'старый', note: 'К пятнице', state: 'added', created_at: '2026-12-01T10:00:00Z', decided_at: null }] };
    routes[`POST ${base}/5/assigned`] = { ok: true, assigned: 1 };
    routes[`DELETE ${base}/5/assigned/9`] = { ok: true };
    routes[`GET ${base}/5/folders`] = { folders: [{ id: '3', name: 'Поездка', course: 'en', published: false, size: 1, updated_at: '2026-12-01T10:00:00Z' }] };
    routes[`GET ${base}/5/folders/3`] = { words: [word('words:A1:bag', 'bag')] };
  });
  const show = async () => {
    await act(async () => { render(<Students fail={(e) => errors.push(e.message)} />, root); });
    await until(() => button('Анна'));
  };
  const openStudent = async () => { await show(); await click('Анна'); await until(() => text().includes('Слабые слова')); };

  it('lists, searches and sorts', async () => {
    await show();
    expect(text()).toContain('1 ученик');
    expect(button('Анна').textContent).toContain('серия 4 дня');
    await type(field('Порядок'), 'known');
    await until(() => calls.at(-1).query.sort === 'known');
    await type(field('Поиск'), 'нет');
    await until(() => text().includes('Никого не нашли'));
    expect(calls.at(-1).query).toMatchObject({ q: 'нет', page: '0', tz: String(new Date().getTimezoneOffset()) });
  });

  it('reports errors to the panel', async () => {
    routes[`GET ${base}`] = { fail: 403 };
    await act(async () => { render(<Students fail={(e) => errors.push(e.message)} />, root); });
    await until(() => errors.length);
    expect(errors).toEqual(['Ошибка сервера']);
  });

  it('shows the overview with results', async () => {
    await openStudent();
    for (const part of ['12 слов', '9 слов', 'Путешествия', 'Дней с занятиями: 1 из 90', 'верно 75%', '31 из 40', 'present-simple', '80%']) expect(text()).toContain(part);
    expect(document.activeElement.textContent).toBe('Анна');
  });

  it('keeps the words chosen for the lesson when the page is loaded again', async () => {
    await openStudent();
    await act(async () => { root.querySelector('.st-word__pick input').click(); });
    await until(() => text().includes('Выбрано: 1 слово'));
    act(() => { render(null, root); });
    await openStudent();
    expect(text()).toContain('Выбрано: 1 слово');
  });

  it('sums up the work since the last lesson, the grammar route and the exam mistakes', async () => {
    FILES['manifest.json'].files.lessons = 'lessons.json';
    FILES['manifest.json'].files.exams = 'exams.json';
    FILES['lessons.json'] = { grammar: [{ id: 'present-simple', title: 'Present Simple' }], speaking: [], route: [{ id: '1.1', level: 'B1', title: 'Порядок слов' }, { id: '1.2', level: 'B1', title: 'Артикли' }] };
    FILES['exams.json'] = { exams: [{ id: 'ct', title: 'ЦТ', topics: [{ id: 'a1', title: 'Времена', file: 'a1.json', sets: [] }], tests: [{ id: 't1', title: 'Тест 1', file: 't1.json' }] }] };
    FILES['t1.json'] = { sections: [{ title: 'A1', topic: 'a1', items: [{ id: 'q9', type: 'choice', q: 'Test question ___.', options: ['one', 'two'], answer: 0, why: 'Из теста.' }] }] };
    FILES['a1.json'] = { sets: [{ id: 's', passages: { p: { text: 'We met Ann. She (1) ___ now. Bye.' } }, items: [{ id: 'i1', type: 'choice', passage: 'p', q: 'Выбери вариант для пропуска (1).', options: ['sleeps', 'is sleeping'], answer: 1, why: 'Now значит «сейчас».' }] }] };
    routes[`GET ${base}/5`] = {
      ...overview, lastLesson: '2026-11-30', route: { level: 'B1', steps: [{ id: '1.1', stage: 2, ok: 5, total: 5 }, { id: '1.2', stage: 0, ok: 1, total: 4 }] },
      exams: [{ id: 'ct', topics: [{ id: 'a1', sets: 2, average: 80, mistakes: 2, wrong: ['i1', 'test:t1:q9'], at: Date.UTC(2026, 11, 2) }], tests: [] }],
    };
    await openStudent();
    await until(() => text().includes('Грамматика: Present Simple (90%).'));
    for (const part of ['С прошлого урока, 30 ноября', 'Дней со словами: 1 из 8. 20 повторений, верно 75%, начато новых слов: 3.', 'Задания экзамена: Времена (80%).', 'Уровень маршрута B1. Пройден']) expect(text()).toContain(part);
    expect(text()).toContain('Артикли');
    expect(text()).not.toContain('Порядок слов');
    await act(async () => { const d = root.querySelector('.st-mistakes'); d.open = true; d.dispatchEvent(new Event('toggle')); });
    await until(() => text().includes('She (1) ___ now.'));
    expect(text()).toContain('Ответ: is sleeping');
  });

  it('sets homework: a lesson with a number of exercises and a date, a task in own words, and takes it back', async () => {
    FILES['manifest.json'].files.lessons = 'lessons.json';
    FILES['lessons.json'] = { grammar: [{ id: 'g-1', title: 'Present Simple', group: 'Времена', exercises: 5 }], speaking: [], route: [] };
    const row = { id: '3', kind: 'grammar', ref: 'g-1', title: 'Articles', note: '', need: 3, due: '2020-01-01', created_at: '2026-12-01T10:00:00Z', done_at: null, count: 1, ok: 4, total: 5 };
    routes[`GET ${base}/5/homework`] = { items: [row] };
    routes[`POST ${base}/5/homework`] = { ok: true, id: '4' };
    routes[`DELETE ${base}/5/homework/3`] = { ok: true };
    await openStudent();
    await click('Домашнее задание');
    await until(() => text().includes('Articles'));
    expect(text()).toContain('Срок был 1 января 2020');
    expect(text()).toContain('Сделано 1 из 3 упражнений, верно 80%');
    await until(() => !field('Материал').disabled);
    await type(field('Материал'), 'g-1');
    await type(field('Сколько упражнений'), '9');
    await click('через неделю');
    await click('Задать');
    await until(() => text().includes('Задано: Present Simple.'));
    expect(last('POST', '/homework').body).toEqual({ kind: 'grammar', ref: 'g-1', title: 'Present Simple', note: '', need: 5, due: addDays(dayKey(), 7) });
    await click('Своё задание');
    await type(field('Что сделать'), 'Рассказ о выходных');
    await click('Задать');
    await until(() => last('POST', '/homework').body.kind === 'task');
    expect(last('POST', '/homework').body).toMatchObject({ title: 'Рассказ о выходных', due: addDays(dayKey(), 7) });
    await click('Убрать задание «Articles»');
    await until(() => last('DELETE', '/homework/3'));
    expect(errors).toEqual([]);
  });

  it('collects words from different tabs into a sheet, copies it and marks the lesson', async () => {
    await openStudent();
    await act(async () => { root.querySelector('.st-words input').click(); }); // weak
    await click('Слова');
    await until(() => text().includes('Найдено: 2 слова'));
    await type(field('Начаты'), '7');
    await type(field('Состояние'), 'hard');
    await until(() => last('POST', '/words').body.status === 'hard');
    expect(last('POST', '/words').body).toMatchObject({ days: 7, course: 'en', source: 'all', page: 0 });
    await until(() => button('Отметить всю страницу'));
    await click('Отметить всю страницу');
    await click('Подборки');
    await until(() => button('Поездка'));
    await click('Поездка');
    await until(() => text().includes('bag'));
    await act(async () => { [...root.querySelectorAll('.st-word')].find((x) => x.textContent.includes('bag')).querySelector('input').click(); });
    expect(text()).toContain('Выбрано: 4 слова');

    await click('Лист урока');
    expect(document.activeElement.id).toBe('student-sheet-title');
    const paper = document.querySelector('body > .st-paper');
    for (const en of ['weak', 'gift', 'by the way', 'bag']) expect(paper.textContent).toContain(en);
    expect(document.documentElement.classList.contains('st-printing')).toBe(true);
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await click('Скопировать текст');
    expect(writeText.mock.calls[0][0]).toContain('1. weak /test/ — перевод weak');
    writeText.mockRejectedValueOnce(new Error('denied'));
    await click('Скопировать текст');
    await until(() => root.querySelector('textarea')?.value.includes('Слова для урока'));

    await click('Отметить: слова были на уроке');
    await until(() => text().includes('Отмечено за'));
    expect(last('POST', '/lesson').body).toEqual({ keys: ['words:A1:weak', 'words:A1:gift', 'custom:1', 'words:A1:bag'], date: dayKey(), used: true });
    await click('Снять отметку');
    await until(() => last('POST', '/lesson').body.used === false);
    await click('← К словам ученика');
    expect(document.querySelector('.st-paper')).toBeNull();
    expect(document.documentElement.classList.contains('st-printing')).toBe(false);
    expect(text()).toContain('Выбрано: 4 слова');
  });

  it('offers ten words and replaces them with others', async () => {
    await openStudent();
    await click('Подобрать 10 слов на сегодня');
    await until(() => text().includes('pick0'));
    expect(text()).toContain('Выбрано: 1 слово');
    routes[`GET ${base}/5/pick`] = { total: 20, words: [word('words:A1:p1', 'pick1')] };
    await click('Подобрать другие слова');
    await until(() => text().includes('pick1'));
    expect(text()).not.toContain('pick0');
    expect(text()).toContain('Выбрано: 1 слово');
  });

  it('starts the offers again after a lesson mark and refreshes the overview', async () => {
    routes[`GET ${base}/5/pick`] = ({ query }) => ({ total: 40, words: [word(`words:A1:q${query.page}`, `pick${query.page}`)] });
    await openStudent();
    await click('Подобрать 10 слов на сегодня');
    await until(() => text().includes('pick0'));
    await click('Подобрать другие слова');
    await until(() => text().includes('pick1'));
    await click('Лист урока');
    routes[`GET ${base}/5`] = { ...overview, weak: [word('words:A1:weak', 'weak', { usedOn: dayKey(), times: 1 })] };
    await click('Отметить: слова были на уроке');
    await until(() => text().includes('Отмечено за'));
    await click('← К словам ученика');
    await until(() => text().includes('На уроке'));
    // The marked words are out of the server's list now: page 2 would skip ten candidates.
    await click('Подобрать другие слова');
    await until(() => text().includes('pick0'));
    expect(last('GET', '/pick').query.page).toBe('0');
  });

  it('returns the focus to the student in the list', async () => {
    await openStudent();
    await click('← Все ученики');
    await until(() => document.activeElement === button('Анна'));
  });

  it('assigns dictionary words and own ones with a comment, and takes them back', async () => {
    await openStudent();
    await click('Назначить слова');
    await until(() => text().includes('Добавлено в обучение'));
    await type(field('Найти в словаре'), 'подарок');
    await until(() => button('gift'));
    await click('gift');
    await type(field('По-английски'), 'by the way');
    await type(field('Перевод'), 'кстати');
    await click('Добавить к назначению');
    await type(field('Комментарий'), 'К пятнице');
    await click('Назначить (2)');
    await until(() => text().includes('Назначено: 2 слова'));
    expect(last('POST', '/assigned').body).toEqual({ note: 'К пятнице', words: [{ key: 'words:A1:gift', en: 'gift', ru: 'подарок' }, { en: 'by the way', ru: 'кстати' }] });
    await click('Отменить назначение «old»');
    await until(() => last('DELETE', '/assigned/9'));
    expect(errors).toEqual([]);
  });
});

// ---------------------------------------------------------------- the learner's side
describe('<Homework/>', () => {
  const url = '/api/homework';
  const work = (more) => ({ id: '1', kind: 'topic', ref: 'ct/a5', title: 'ЦТ: A5. Артикли', note: 'Повтори географию', need: 2, due: null, created_at: '2026-12-01T10:00:00Z', done_at: null, count: 1, ok: 8, total: 10, ...more });
  const show = () => act(async () => { render(<Homework />, root); });

  it('words dates, progress and links', () => {
    // the year is written only when it is not the current one, so the clock must stand still
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T12:00:00') });
    expect(dueOf({ due: '2026-12-25' }, '2026-12-25').text).toBe('Сдать сегодня');
    expect(dueOf({ due: '2026-12-24' }, '2026-12-25')).toEqual({ text: 'Срок был 24 декабря', late: true });
    expect(dueOf({ due: '2026-12-24', done_at: 'x' }, '2026-12-25').late).toBe(false);
    vi.useRealTimers();
    expect(progressOf(work())).toBe('Сделано 1 из 2 наборов, верно 80%');
    expect(progressOf(work({ need: 1 }))).toBe('Верно 80%');
    expect(homeworkPath(work())).toBe('/exams/ct/a5?view=practice');
    expect(homeworkPath({ kind: 'test', ref: 'ct/random' })).toBe('/exams/ct/test/random');
    expect(homeworkPath({ kind: 'task', ref: '' })).toBeNull();
  });

  it('is empty when signed out and without a server', async () => {
    routes[`GET ${url}`] = { items: [work()] };
    await show();
    expect(root.innerHTML).toBe('');
    delete routes[`GET ${url}`];
    store.setAuth({ token: 't', user: { id: 7, email: 'bo@example.com', name: 'Бо' } });
    await until(() => calls.length);
    expect(root.innerHTML).toBe('');
  });

  it('links to the work and lets the student tick off only a task in words', async () => {
    routes[`GET ${url}`] = { items: [work(), work({ id: '2', kind: 'task', ref: '', title: 'Рассказ', note: '', count: 0, ok: 0, total: 0 })] };
    routes[`POST ${url}/2`] = { ok: true };
    store.setAuth({ token: 't', user: { id: 7, email: 'bo@example.com', name: 'Бо' } });
    await show();
    await until(() => text().includes('Домашнее задание'));
    expect(root.querySelector('a.btn').getAttribute('href')).toBe('#/exams/ct/a5?view=practice');
    expect(text()).toContain('Повтори географию');
    await click('Сделано: Рассказ');
    await until(() => text().includes('Сделано за неделю: 1'));
    expect(last('POST', '/homework/2').body).toEqual({ done: true });
    await click('Вернуть: Рассказ');
    await until(() => !text().includes('Сделано за неделю'));
  });
});

describe('<TeacherWords/>', () => {
  const url = '/api/teacher-words';
  const items = [
    { id: '1', key: 'words:A1:gift', en: 'gift', ru: 'подарок', note: 'К пятнице', state: 'new', created_at: '2026-12-01T10:00:00Z' },
    { id: '2', key: 'custom:teacher-ab', en: 'by the way', ru: 'кстати', note: 'К пятнице', state: 'new', created_at: '2026-12-01T10:00:00Z' },
    { id: '3', key: 'words:A1:old', en: 'old', ru: 'старый', note: '', state: 'added', created_at: '2026-12-01T10:00:00Z' },
  ];
  const signIn = (id = 7, { synced = true } = {}) => {
    store.setAuth({ token: 't', user: { id, email: 'bo@example.com', name: 'Бо' } });
    if (synced) store.updateSyncMeta({ syncedUser: id });
  };
  const show = () => act(async () => { render(<TeacherWords />, root); });
  const settle = () => act(async () => { await tick(30); });

  it('renders nothing when signed out, without a server and without words', async () => {
    await show();
    await settle();
    expect(calls).toEqual([]);
    expect(root.innerHTML).toBe('');
    signIn();
    await settle();
    expect(calls).toHaveLength(1);
    expect(root.innerHTML).toBe('');
    routes[`GET ${url}`] = { items: [items[2]] };
    await act(async () => { render(null, root); });
    await show();
    await settle();
    expect(root.innerHTML).toBe('');
  });

  it('waits for the first sync, so progress made on another device is not overwritten', async () => {
    routes[`GET ${url}`] = { items: [items[0]] };
    routes[`POST ${url}/1`] = { ok: true };
    signIn(7, { synced: false });
    await show();
    await settle();
    expect(calls).toEqual([]);
    expect(root.innerHTML).toBe('');
    // The first pull brings the word this learner has studied for a month elsewhere.
    const studied = { ...store.defaultItem('words', 'A1:gift'), status: 'review', card: { due: '2026-12-30T10:00:00.000Z', lapses: 2, reps: 9 } };
    store.applyRemote({ key: 'p:words:A1:gift', value: studied, updatedAt: Date.now() - 1000, deleted: false });
    await act(async () => { store.updateSyncMeta({ syncedUser: 7 }); });
    await until(() => button('Учить «gift»'));
    await click('Учить «gift»');
    await until(() => root.innerHTML === '');
    expect(store.getItem('words', 'A1:gift')).toMatchObject({ status: 'review', card: { lapses: 2, reps: 9 } });
    expect(store.getItem('words', 'A1:gift').queued).toBeUndefined();
  });

  it('puts a word into the queue of the daily lesson after the server agreed', async () => {
    routes[`GET ${url}`] = { items };
    routes[`POST ${url}/1`] = { fail: 500 };
    signIn();
    await show();
    await until(() => text().includes('Слова от преподавателя'));
    expect(text().split('К пятнице').length - 1).toBe(1); // one comment for both words
    expect(text()).not.toContain('старый');
    await click('Учить «gift»');
    await settle();
    expect(store.getItem('words', 'A1:gift')).toBeFalsy();
    expect(text()).toContain('gift');
    routes[`POST ${url}/1`] = { ok: true };
    await click('Учить «gift»');
    await until(() => !text().includes('gift'));
    expect(last('POST', '/1').body).toEqual({ state: 'added' });
    expect(store.getItem('words', 'A1:gift')).toMatchObject({ status: 'new' });
    expect(store.getItem('words', 'A1:gift').queued).toBeGreaterThan(0);
  });

  it('dismisses a word without touching the progress', async () => {
    routes[`GET ${url}`] = { items: [items[0]] };
    routes[`POST ${url}/1`] = { ok: true };
    signIn();
    await show();
    await until(() => button('Убрать «gift»'));
    await click('Убрать «gift»');
    await until(() => root.innerHTML === '');
    expect(last('POST', '/1').body).toEqual({ state: 'dismissed' });
    expect(store.getItem('words', 'A1:gift')).toBeFalsy();
  });

  it('adds all of them at once; an own word gets its text', async () => {
    routes[`GET ${url}`] = { items };
    routes[`POST ${url}`] = ({ body }) => ({ ok: true, ids: body.ids });
    signIn();
    await show();
    await until(() => button('Добавить все'));
    await click('Добавить все');
    await until(() => root.innerHTML === '');
    expect(last('POST', url).body).toEqual({ ids: ['1', '2'], state: 'added' });
    expect(store.getItem('custom', 'teacher-ab')).toMatchObject({ en: 'by the way', ru: 'кстати', origin: 'custom', status: 'new' });
  });

  it('does not show the words of the previous account', async () => {
    routes[`GET ${url}`] = { items };
    signIn(7);
    await show();
    await until(() => button('Добавить все'));
    routes[`GET ${url}`] = { items: [] };
    await act(async () => { signIn(8); });
    await settle();
    expect(root.innerHTML).toBe('');
  });

  it('brings the added words into the next daily lesson, own ones too', async () => {
    learnAssigned([{ key: 'words:A1:gift', en: 'gift', ru: 'подарок' }, { key: 'custom:teacher-ab', en: 'by the way', ru: 'кстати' }]);
    const plan = planDay({ items: store.progress.value, settings: store.settings.value });
    expect(plan.fresh.map((w) => `${w.c}:${w.id}`)).toEqual(['words:A1:gift', 'custom:teacher-ab']);
    expect(await resolveItem('custom:teacher-ab')).toMatchObject({ en: 'by the way', ru: 'кстати' });
  });

  it('returns known and postponed words to reviews and leaves the ones in progress alone', () => {
    store.updateItem('words', 'A1:gift', { status: 'known' });
    store.updateItem('words', 'A1:give', { status: 'learning', fav: true });
    const before = store.getItem('words', 'A1:give');
    learnAssigned([{ key: 'words:A1:gift', en: 'gift', ru: '' }, { key: 'words:A1:give', en: 'give', ru: '' }]);
    expect(store.getItem('words', 'A1:gift')).toMatchObject({ status: 'review' });
    expect(store.getItem('words', 'A1:gift').card).toBeTruthy();
    expect(store.getItem('words', 'A1:give')).toBe(before);
  });
});
