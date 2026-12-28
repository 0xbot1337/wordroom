// Russian labels for codes used in data and state. UI copy only — no logic.

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/** What a person of the level can do, in plain words. */
export const LEVEL_CAN = {
  A1: 'Знаю простые слова, могу представиться и понять короткую медленную фразу.',
  A2: 'Могу рассказать о себе и семье, купить что-то в магазине, спросить дорогу.',
  B1: 'Могу рассказать о своём опыте, поддержать разговор на знакомую тему и понять основное в несложном тексте.',
  B2: 'Могу спорить и объяснять своё мнение, понимаю большинство фильмов и статей, хотя не каждое слово.',
  C1: 'Говорю бегло и точно, понимаю длинные сложные тексты и намёки, пишу связные эссе.',
  C2: 'Понимаю практически всё, передаю тонкие оттенки смысла даже в трудной теме.',
};

export const LEVEL_NAMES = {
  A1: 'Начальный',
  A2: 'Элементарный',
  B1: 'Средний',
  B2: 'Выше среднего',
  C1: 'Продвинутый',
  C2: 'Профессиональный',
};

export const POS = {
  noun: { label: 'существительное', short: 'сущ.' },
  verb: { label: 'глагол', short: 'гл.' },
  adj: { label: 'прилагательное', short: 'прил.' },
  adv: { label: 'наречие', short: 'нар.' },
  pron: { label: 'местоимение', short: 'мест.' },
  prep: { label: 'предлог', short: 'предл.' },
  conj: { label: 'союз', short: 'союз' },
  det: { label: 'определитель', short: 'опр.' },
  num: { label: 'числительное', short: 'числ.' },
  interj: { label: 'междометие', short: 'межд.' },
  phrase: { label: 'выражение', short: 'выраж.' },
  phrasal: { label: 'фразовый глагол', short: 'фраз. гл.' },
  modal: { label: 'модальный глагол', short: 'мод. гл.' },
  particle: { label: 'частица', short: 'част.' },
};

export const POS_CODES = Object.keys(POS);

/** Russian label for a POS code; unknown codes are returned as is. */
export function posLabel(code, { short = false } = {}) {
  const p = POS[code];
  if (!p) return code ? String(code) : '';
  return short ? p.short : p.label;
}

// Old Russian POS names (vocabulary.js, image materials, custom words) → codes.
const RU_TO_POS = {
  'существительное': 'noun',
  'глагол': 'verb',
  'прилагательное': 'adj',
  'наречие': 'adv',
  'местоимение': 'pron',
  'предлог': 'prep',
  'союз': 'conj',
  'определитель': 'det',
  'артикль': 'det',
  'числительное': 'num',
  'междометие': 'interj',
  'фразовый глагол': 'phrasal',
  'модальный глагол': 'modal',
  'частица': 'particle',
  'выражение': 'phrase',
  'идиома': 'phrase',
  'фраза': 'phrase',
  'речевая связка': 'phrase',
  'устойчивое выражение': 'phrase',
};

/** Maps an old Russian POS string to a code (free-form image POS → 'phrase'). */
export function posFromRu(ru) {
  if (!ru) return 'phrase';
  const key = String(ru).trim().toLowerCase();
  if (POS[key]) return key;
  return RU_TO_POS[key] ?? 'phrase';
}

export const STATUS = {
  new: 'Новое',
  learning: 'Учу',
  review: 'Повторяю',
  known: 'Знаю',
  paused: 'Отложено',
};

export const statusLabel = (s) => STATUS[s] ?? STATUS.new;

export const RATINGS = { 1: 'Снова', 2: 'Трудно', 3: 'Хорошо', 4: 'Легко' };

export const MODES = {
  card: 'Карточка',
  choice: 'Выбор перевода',
  type: 'Ввод слова',
  listen: 'На слух',
  sentence: 'Предложение',
};

export const EXERCISES = {
  intro: 'Знакомство',
  recognition: 'Выбери перевод',
  listening: 'Узнай на слух',
  recall: 'Напиши по-английски',
  sentence: 'Вставь в предложение',
  dictation: 'Диктант',
};

export const COLLECTIONS = {
  words: 'Слова',
  phrasal: 'Фразовые глаголы',
  images: 'С картинок',
  custom: 'Мои слова',
  colloc: 'Коллокации',
};

/** Fine levels (spec/v3-plan.md §1.1): information only, learning groups stay A1–C2. */
export const FINE_LEVELS = ['A1', 'A1+', 'A2', 'A2+', 'B1', 'B1+', 'B2', 'B2+', 'C1', 'C1+', 'C2', 'C2+'];

export const LSRC = {
  wordroom: { label: 'Список Wordroom', hint: 'уровень из исходного списка Wordroom' },
  cefrj: { label: 'CEFR-J', hint: 'уровень по списку CEFR-J' },
  octanove: { label: 'Octanove', hint: 'уровень по списку Octanove C1/C2' },
  freq: { label: 'Оценка по частоте', hint: 'уровень оценён по частоте' },
};

/** Level text for a chip: "B2", or "≈B2" for frequency-estimated levels. */
export function levelText(level, lsrc, fine = null) {
  if (!level) return '';
  const shown = fine && fine.startsWith(level) ? fine : level;
  return lsrc === 'freq' ? `≈${shown}` : shown;
}

/** Tooltip for a level chip. */
export function levelHint(level, lsrc, fine = null) {
  const upper = fine && fine.startsWith(level) && fine.endsWith('+') ? `, верхняя часть уровня ${level}` : '';
  if (lsrc === 'freq') return `уровень оценён по частоте${upper}`;
  const name = LEVEL_NAMES[level];
  return name ? `${level} — ${name.toLowerCase()} уровень${upper}` : '';
}

export const REGISTERS = {
  formal: 'официальное',
  informal: 'разговорное',
  slang: 'сленг',
  BrE: 'британское',
  AmE: 'американское',
};

export const VOICES = {
  heart: 'Heart — мягкий, США',
  bella: 'Bella — выразительный, США',
};


export const DIRECTIONS = {
  'en-ru': 'Английский → русский',
  'ru-en': 'Русский → английский',
  mixed: 'Вперемешку',
};

/**
 * Russian plural: plural(5, ['слово', 'слова', 'слов']) → 'слов'.
 */
export function plural(n, forms) {
  const a = Math.abs(Math.trunc(n)) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

const nf = typeof Intl !== 'undefined' ? new Intl.NumberFormat('ru-RU') : null;
export const formatNumber = (n) => (nf ? nf.format(n) : String(n));

/** «12 слов» with a ru-RU formatted number. */
export const countLabel = (n, forms) => `${formatNumber(n)} ${plural(n, forms)}`;

export const WORD_FORMS = ['слово', 'слова', 'слов'];
export const REVIEW_FORMS = ['повторение', 'повторения', 'повторений'];
export const MINUTE_FORMS = ['минута', 'минуты', 'минут'];
export const DAY_FORMS = ['день', 'дня', 'дней'];
