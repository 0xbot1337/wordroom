// The skills an exam task checks: one tree for every exam of English. Pure: the pipeline (pipeline/src/exam-skills.js)
// marks the tasks with these ids, the site reads them. An id is stored in the answers of learners: never rename one,
// only add. Grammar skills carry the lesson that explains them (content/grammar).
//
// [id, title, lesson | null]
const GRAMMAR = [
  ['g.tense', 'Времена глагола', '29-tense-system-overview'],
  ['g.tense.perfect', 'Времена Perfect', '03-perfect-tenses'],
  ['g.tense.cont', 'Времена Continuous', '02-continuous-tenses'],
  ['g.tense.future', 'Способы выразить будущее', '33-future-forms'],
  ['g.seq', 'Согласование времён', '05-future-in-the-past'],
  ['g.article', 'Артикли', '06-articles'],
  ['g.prep', 'Предлоги времени, места и движения', '23-prepositions-linkers'],
  ['g.modal', 'Модальные глаголы', '10-modal-verbs'],
  ['g.cond', 'Условные предложения и wish', '08-conditionals'],
  ['g.passive', 'Пассивный залог', '07-passive-voice'],
  ['g.report', 'Косвенная речь', '11-reported-speech'],
  ['g.nonfin', 'Герундий и инфинитив', '12-non-finite-forms'],
  ['g.part', 'Причастия и прилагательные на -ed, -ing', '12-non-finite-forms'],
  ['g.inv', 'Инверсия, усиление, so do I', '19-inversion-emphasis-cleft'],
  ['g.agree', 'Согласование подлежащего и сказуемого', '01-simple-tenses'],
  ['g.comp', 'Степени сравнения', '09-degrees-of-comparison'],
  ['g.pron', 'Местоимения', '21-determiners-pronouns'],
  ['g.det', 'Определители и количество', '21-determiners-pronouns'],
  ['g.count', 'Исчисляемость и число существительных', '20-nouns'],
  ['g.adv', 'Прилагательное или наречие', '22-adjectives-adverbs'],
  ['g.order', 'Порядок слов', '36-sentence-structure-word-order'],
  ['g.clause', 'Придаточные предложения', '17-subordinate-clauses'],
  ['g.link', 'Союзы и связки', '23-prepositions-linkers'],
  ['g.quest', 'Вопросы, отрицания и хвостики', '18-questions-negatives-tags'],
  ['g.there', 'There и it', '26-there-and-it'],
  ['g.habit', 'Used to и be used to', '34-past-habits-used-to'],
  ['g.double', 'Лишнее повторение в предложении', '36-sentence-structure-word-order'],
  ['g.other', 'Другие темы грамматики', null],
];
const VOCABULARY = [
  ['v.form', 'Словообразование', '25-word-formation-spelling'],
  ['v.form.noun', 'Образование существительных', '25-word-formation-spelling'],
  ['v.form.adj', 'Образование прилагательных', '25-word-formation-spelling'],
  ['v.form.adv', 'Образование наречий', '25-word-formation-spelling'],
  ['v.form.verb', 'Образование глаголов', '25-word-formation-spelling'],
  ['v.form.neg', 'Отрицательные приставки и суффиксы', '25-word-formation-spelling'],
  ['v.phrasal', 'Фразовые глаголы', '24-phrasal-verbs'],
  ['v.colloc', 'Сочетаемость слов', null],
  ['v.fixed', 'Устойчивые выражения', null],
  ['v.govern', 'Управление: какой предлог после слова', '23-prepositions-linkers'],
  ['v.syn', 'Близкие по смыслу слова', null],
  ['v.ant', 'Антонимы', null],
  ['v.poly', 'Многозначные слова', null],
  ['v.confuse', 'Слова, которые путают', null],
  ['v.context', 'Слово по смыслу предложения', null],
];
const READING = [
  ['r.main', 'Основная мысль', null],
  ['r.detail', 'Деталь текста', null],
  ['r.implicit', 'То, что не сказано прямо', null],
  ['r.infer', 'Вывод из текста', null],
  ['r.word', 'Слово и фраза в контексте', null],
  ['r.author', 'Позиция и цель автора', null],
  ['r.cohesion', 'К чему относится слово, связь частей', null],
  ['r.para', 'Перефраз', null],
];
const OTHER = [
  ['s.react', 'Реакция в диалоге', null],
  ['s.polite', 'Просьбы, предложения, вежливость', null],
  ['s.culture', 'Социокультурные знания', null],
  ['x.strategy', 'Приёмы на экзамене', null],
];

export const AREAS = [
  { id: 'g', title: 'Грамматика' }, { id: 'v', title: 'Лексика' }, { id: 'r', title: 'Чтение' },
  { id: 's', title: 'Общение' }, { id: 'x', title: 'Стратегия' },
];

export const SKILLS = [...GRAMMAR, ...VOCABULARY, ...READING, ...OTHER].map(([id, title, lesson]) => ({ id, title, lesson, area: id[0] }));
const BY_ID = new Map(SKILLS.map((s) => [s.id, s]));

export const skillOf = (id) => BY_ID.get(id) ?? null;
export const isSkill = (id) => BY_ID.has(id);
export const skillTitle = (id) => BY_ID.get(id)?.title ?? 'Другое';
/** «g.tense.perfect» → «g.tense»; null for a skill of the first level. */
export const parentOf = (id) => { const p = id.split('.').slice(0, -1).join('.'); return BY_ID.has(p) ? p : null; };
/** The skill with the one above it: an answer about Present Perfect says something about the tenses too. */
export const withParents = (ids) => [...new Set(ids.flatMap((id) => [id, parentOf(id)].filter(Boolean)))];
/** Does `id` belong to `skill` (itself or below)? */
export const inSkill = (id, skill) => id === skill || id.startsWith(`${skill}.`);
