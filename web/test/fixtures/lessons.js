// Small fixtures for the grammar / speaking view tests (shape: spec/v3-plan.md §1.7, §2).
export const INDEX = {
  grammar: [
    { id: '01-simple', n: 1, title: 'Simple Tenses', subtitle: 'Present · Past', levels: 'A1–B2', group: 'Времена', file: 'lessons/g1.json', practice: 'lessons/p1.json', exercises: 2 },
    { id: '02-cont', n: 2, title: 'Continuous Tenses', subtitle: '', levels: 'A2–C1', group: 'Времена', file: 'lessons/g2.json', practice: null, exercises: 0 },
  ],
  speaking: [
    { id: '01-food', n: 1, title: 'Food and eating out', subtitle: 'Restaurants', levels: 'A2–B2', file: 'lessons/s1.json' },
  ],
  order: null,
};

export const LESSON = {
  id: '01-simple', n: 1, title: 'Simple Tenses', summary: 'Три простых времени.',
  sections: [
    { title: 'Present Simple', blocks: [
      { t: 'p', text: 'Используем **Present Simple** для привычек <script>x</script>.' },
      { t: 'forms', items: [{ label: 'Утверждение', sign: '+', lines: ['I / you + V'], examples: [{ en: 'I work.' }] }] },
      { t: 'note', tone: 'tip', title: 'Запомните', text: 'he / she / it + -s' },
      { t: 'quiz', items: [{ q: 'She ___ tea.', options: ['drink', 'drinks'], answer: 1, explain: '-s' }] },
    ] },
    { title: 'Past Simple', blocks: [{ t: 'examples', items: [{ en: 'I visited London.', ru: 'Я посетил Лондон.' }] }] },
  ],
};

export const PRACTICE = {
  id: '01-simple', lesson: '01-simple', title: 'Simple Tenses',
  parts: [{ title: 'Часть 1', exercises: [
    { id: '01-1', n: 1, title: 'Add -s', level: 'A1', complex: false, instruction: 'Напиши форму.', example: 'play → plays', kind: 'items',
      items: [{ n: 1, q: 'watch → ___', answers: ['watches'], note: '💡 -ch → -es' }, { n: 2, q: 'play → ___', answers: ['plays'] }] },
    { id: '01-2', n: 2, title: 'Choose', level: 'B1', complex: true, instruction: 'Выбери.', kind: 'choice',
      items: [{ n: 1, q: 'She ___ tea.', options: ['a) drink', 'b) drinks'], answers: ['b'] }] },
  ] }],
};

export const SPEAKING = {
  id: '01-food', n: 1, title: 'Food and eating out',
  sections: [{ title: 'Warm-up', blocks: [
    { t: 'questions', title: 'Warm-up', groups: [{ level: 'A2–B1', items: ["What's your favourite food?"] }] },
    { t: 'vocab', title: 'Key words', level: 'A2', items: [{ en: 'book a table', ru: 'забронировать столик', ex: "I've booked a table." }] },
    { t: 'dialogue', title: 'At a cafe', lines: [{ who: 'Waiter', en: 'Ready to order?', ru: 'Готовы заказать?' }, { who: 'Guest', en: 'Yes, please.' }] },
    { t: 'task', title: 'Role-play', level: 'B1', text: 'Order a meal.', roles: [{ name: 'A', text: 'You are a waiter.' }], minutes: 2 },
  ] }],
};

export const FILES = {
  'manifest.json': { version: 't', levels: ['A1'], counts: { total: 0 }, files: { lessons: 'lessons/index.json', levels: {}, search: 'search.json' } },
  'lessons/index.json': INDEX,
  'lessons/g1.json': LESSON,
  'lessons/g2.json': { id: '02-cont', sections: [] },
  'lessons/p1.json': PRACTICE,
  'lessons/s1.json': SPEAKING,
};
