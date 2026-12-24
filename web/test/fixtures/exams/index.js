// Small fixtures for the exam section (shape: content/exams/README.md, index as written by pipeline/src/exams.js).
import { INDEX as LESSONS, LESSON } from '../lessons.js';

export const TOPIC = {
  id: 'a1-a4', exam: 'demo', tasks: 'A1–A4', part: 'A', title: 'Артикли и **времена** в тексте', summary: 'Выбор формы в связном тексте.',
  grammar: ['01-simple', '99-missing'],
  theory: [
    { id: 'rule-1', kind: 'rule', title: 'Когда нужен Present Simple', blocks: [{ t: 'p', text: 'Берём **Present Simple** для привычек.' }] },
    { id: 'format-1', kind: 'format', title: 'Как выглядит задание', blocks: [{ t: 'p', text: 'Текст с пропусками.' }] },
    { id: 'trap-1', kind: 'trap', title: 'Ловушка с always', blocks: [{ t: 'p', text: 'Слово always не всегда значит Present Simple.' }] },
    { id: 'rule-2', kind: 'rule', title: 'Окончание -s', blocks: [{ t: 'p', text: 'he works' }] },
  ],
  sets: [
    {
      id: 'set-1', title: 'Набор 1', instruction: 'Прочитай текст и выбери один вариант. Запиши твой ответ.',
      passages: { p1: { title: 'My day', text: 'She (1) ___ early.\n\nThen she (2) ___ tea.' } },
      items: [
        { id: 's1-1', type: 'choice', q: 'Выбери вариант для пропуска (1).', passage: 'p1', options: ['wake', 'wakes', 'waking'], answer: 1, why: 'После she глагол получает окончание -s.', whyNot: ['Форма для I, you, we, they.', '', 'Нужен вспомогательный глагол.'], level: 'easy', hint: 'Посмотри на подлежащее she.' },
        { id: 's1-2', type: 'write', q: '(2) Then she ___ tea.', passage: 'p1', answers: ["doesn't drink", 'does not drink'], base: 'NOT DRINK', why: 'Отрицание с does.', level: 'medium' },
        { id: 's1-3', type: 'error', q: 'Найди ошибку.', parts: ['He', 'go', 'to school', 'every day.'], answer: 1, fix: 'goes', why: 'После he нужно goes.' },
      ],
    },
    {
      id: 'set-2', title: 'Набор 2', instruction: 'Впиши слово из рамки.', bank: ['since', 'for'],
      items: [
        { id: 's2-1', type: 'write', q: 'I have lived here ___ 2010.', answers: ['since'], why: 'Начало периода.' },
        { id: 's2-2', type: 'write', q: 'I have lived here ___ ten years.', answers: ['for'], why: 'Длина периода.' },
      ],
    },
  ],
};

export const TEST = {
  id: 'test-1', exam: 'demo', title: 'Полный тест 1', summary: 'Пробный вариант.', minutes: 30,
  sections: [
    {
      title: 'A1–A2', topic: 'a1-a4', instruction: 'Выбери один вариант.', passages: { p1: { title: 'A letter', text: 'Dear Ann, I (A1) ___ you.' } },
      items: [
        { id: 't1-a1', no: 'A1', type: 'choice', q: 'I ___ you.', passage: 'p1', options: ['miss', 'misses'], answer: 0, points: 1, why: 'Подлежащее I.', hint: 'Секретная подсказка' },
        { id: 't1-a2', no: 'A2', type: 'error', parts: ['She', 'have', 'a cat.'], answer: 1, fix: 'has', points: 1, why: 'После she нужно has.' },
      ],
    },
    {
      title: 'B1', topic: 'b1', instruction: 'Впиши одно слово.',
      items: [{ id: 't1-b1', no: 'B1', type: 'write', q: 'The favourite ___ is red.', answers: ['colour', 'color'], points: 2, why: 'Оба написания верны.' }],
    },
  ],
  scale: [[0, 0], [2, 40], [4, 100]],
};

const topicRow = (t) => ({
  id: t.id, tasks: t.tasks, part: t.part, title: t.title, summary: t.summary, grammar: t.grammar, theory: t.theory.length,
  sets: t.sets.map((s) => ({ id: s.id, title: s.title, items: s.items.length })),
  items: t.sets.reduce((n, s) => n + s.items.length, 0), file: `exams/${t.id}.json`,
});

export const EXAMS = {
  exams: [{
    id: 'demo', title: 'ЦЭ и ЦТ', subtitle: 'Английский язык', summary: 'Экзамен по английскому.', minutes: 120,
    facts: [['Длительность', '120 минут'], ['Заданий', '40']],
    structure: [
      { tasks: 'A1–A4', what: 'Грамматика в тексте', count: 4, points: 1, topic: 'a1-a4' },
      { tasks: 'B1', what: 'Словообразование', count: 1, points: 2, topic: 'not-ready' },
    ],
    topics: [topicRow(TOPIC)],
    tests: [{ id: 'test-1', title: TEST.title, summary: TEST.summary, minutes: TEST.minutes, items: 3, file: 'exams/test-1.json' }],
    note: 'Правила могут меняться.',
    sources: [{ title: 'Официальный сайт', url: 'https://example.org/' }, { title: 'Плохая ссылка', url: 'javascript:alert(1)' }],
  }],
};

const manifest = (files) => ({ version: 't', levels: [], files: { levels: {}, lessons: 'lessons/index.json', ...files } });

export const FILES = {
  'manifest.json': manifest({ exams: 'exams/index.json' }),
  'exams/index.json': EXAMS,
  'exams/a1-a4.json': TOPIC,
  'exams/test-1.json': TEST,
  'lessons/index.json': LESSONS,
  'lessons/g1.json': LESSON,
};
/** Data build without exams. */
export const NO_EXAMS = { ...FILES, 'manifest.json': manifest({}) };
