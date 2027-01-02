// Pure logic of the exam section: kinds of theory, questions, answers, scores, wording. No DOM, no signals.
import { checkGaps, itemLayout, normalizeAnswer } from '../grammar/model.js';

// ---------------------------------------------------------------- theory
/** Order of the contents list. */
export const KINDS = [
  { id: 'format', title: 'Формат задания' },
  { id: 'algorithm', title: 'Алгоритм' },
  { id: 'rule', title: 'Правила' },
  { id: 'trap', title: 'Ловушки' },
  { id: 'example', title: 'Разобранные примеры' },
  { id: 'cheatsheet', title: 'Шпаргалки' },
];

/** Groups theory sections by kind: [{ id, title, items: [{ n, section }] }]; `n` runs through the whole page. */
export function groupTheory(theory) {
  let n = 0;
  return KINDS
    .map((k) => ({ ...k, items: (theory ?? []).filter((s) => s.kind === k.id).map((section) => ({ n: n++, section })) }))
    .filter((g) => g.items.length);
}

export const LEVELS = { easy: 'Лёгкий', medium: 'Средний', hard: 'Сложный', top: 'Высший' };

// ---------------------------------------------------------------- language of a string
/** 'ru' when there is a Cyrillic letter, 'en' when there are only Latin ones, else undefined. */
export const langOf = (s) => (/[а-яё]/i.test(s ?? '') ? 'ru' : /[a-z]/i.test(s ?? '') ? 'en' : undefined);

const RUN = /[A-Za-z][A-Za-z'’-]+(?:[\s,/…]+[A-Za-z][A-Za-z'’-]*)*/g;

/**
 * Splits text into gaps «___», English pieces and the rest: [{ gap } | { s, lang? }]. `russian`: the text
 * around is Russian, so English pieces get their own language.
 */
export function segments(text, russian = langOf(text) === 'ru') {
  const src = String(text ?? '');
  const out = [];
  const plain = (s) => {
    if (!s) return;
    if (!russian) { out.push({ s }); return; }
    if (langOf(s) === 'en') { out.push({ s, lang: 'en' }); return; }
    let last = 0;
    for (const m of s.matchAll(RUN)) {
      if (m.index > last) out.push({ s: s.slice(last, m.index) });
      out.push({ s: m[0], lang: 'en' });
      last = m.index + m[0].length;
    }
    if (last < s.length) out.push({ s: s.slice(last) });
  };
  src.split(/_{2,}/).forEach((s, i) => {
    if (i) out.push({ gap: true });
    plain(s);
  });
  return out;
}

/** Number of the passage gap a question is about: «Впиши слово в пропуск (3)», «(3) She ___ …» → 3. */
export function gapNumber(q) {
  const m = /\((\d{1,2})\)/.exec(q ?? '');
  return m ? Number(m[1]) : null;
}

// ---------------------------------------------------------------- «ты» / «вы» in instructions
const VERBS = `выбери впиши прочитай найди образуй выпиши заполни ответь вставь укажи определи используй поставь раскрой
  переведи запиши перепиши дополни соотнеси установи расположи отметь нажми посмотри подумай исправь измени замени
  составь напиши обрати помни проверь сравни подбери закончи преобразуй употреби назови реши послушай прослушай добавь
  убери объясни соедини распредели вспомни продолжи начни следи учти рассмотри изучи подчеркни вычеркни зачеркни
  соблюдай придумай сформулируй предскажи разбери оцени открывай закрой раздели решай
  допиши восстанови забудь пропусти пиши читай выбирай ставь смотри оставь сделай дай сформируй объедини`.split(/\s+/);
const PRESENT = [
  ['хочешь', 'хотите'], ['можешь', 'можете'], ['знаешь', 'знаете'], ['видишь', 'видите'], ['считаешь', 'считаете'],
  ['думаешь', 'думаете'], ['слышишь', 'слышите'], ['читаешь', 'читаете'], ['пишешь', 'пишете'], ['будешь', 'будете'],
  ['делаешь', 'делаете'], ['сделаешь', 'сделаете'], ['сможешь', 'сможете'], ['понимаешь', 'понимаете'],
];
const FORMS = [
  ...VERBS.map((v) => [v, `${v}те`]), ...PRESENT,
  ['ознакомься', 'ознакомьтесь'], ['убедись', 'убедитесь'], ['постарайся', 'постарайтесь'], ['пользуйся', 'пользуйтесь'],
  ['опирайся', 'опирайтесь'],
  ['тебя', 'вас'], ['тебе', 'вам'], ['тобой', 'вами'], ['твой', 'ваш'], ['твоя', 'ваша'], ['твоё', 'ваше'], ['твои', 'ваши'],
  ['твоего', 'вашего'], ['твоей', 'вашей'], ['твоему', 'вашему'], ['твоим', 'вашим'], ['твоём', 'вашем'], ['твою', 'вашу'],
  ['твоих', 'ваших'], ['твоими', 'вашими'],
];
const TO = { ty: new Map(FORMS.map(([ty, vy]) => [vy, ty])), vy: new Map(FORMS) };
const WITH_SUBJECT = new Set(PRESENT.flat());

/**
 * An instruction addressed as «ты» or «вы». Only known verb and pronoun forms change; text in «quotes» never
 * does, and a sentence with «ты / вы» and an unknown verb form is left as the author wrote it.
 */
export function address(text, form) {
  const map = TO[form];
  if (!map || langOf(text) !== 'ru') return text ?? '';
  const [from, to] = form === 'vy' ? ['ты', 'вы'] : ['вы', 'ты'];
  return String(text).split(/(«[^»]*»)/).map((chunk) => {
    if (chunk.startsWith('«')) return chunk;
    return (chunk.match(/[^.!?…]+[.!?…]*|[.!?…]+/g) ?? []).map((sentence) => {
      const words = sentence.toLowerCase().match(/[а-яё]+/g) ?? [];
      if (words.includes(from) && !words.some((w) => WITH_SUBJECT.has(w) && map.has(w))) return sentence;
      const out = sentence.replace(/[А-Яа-яЁё]+/g, (w) => {
        const low = w.toLowerCase();
        const next = low === from ? to : map.get(low);
        if (!next) return w;
        return w[0] === low[0] ? next : next[0].toUpperCase() + next.slice(1);
      });
      // «Реши сам, потом …»: only right before a sign, «сам текст» is about something else.
      return out === sentence ? out : out.replace(form === 'vy' ? /(\s)сам(?=[,.!?])/g : /(\s)сами(?=[,.!?])/g, form === 'vy' ? '$1сами' : '$1сам');
    }).join('');
  }).join('');
}

/** Does the wording switch change anything in these texts? */
export const hasAddress = (texts) => texts.some((t) => address(t, 'ty') !== address(t, 'vy'));

// ---------------------------------------------------------------- questions
/**
 * Flat list of the questions of a set or test section:
 * { id, no, item, title, instruction, bank, passage, passageKey, topic }.
 */
export function questionsOf(group, ix = 0) {
  return (group?.items ?? []).map((item, i) => ({
    id: item.id,
    no: item.no ?? String(i + 1),
    item,
    title: group.title,
    instruction: group.instruction ?? '',
    bank: group.bank ?? null,
    passage: item.passage != null ? group.passages?.[item.passage] ?? null : null,
    passageKey: item.passage != null ? `${group.id ?? ix}:${item.passage}` : null,
    topic: group.topic ?? null,
  }));
}

export const allQuestions = (groups) => (groups ?? []).flatMap(questionsOf);

function shuffle(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Questions on one passage stay together and in order; a question without a passage is a block of its own. */
function blocksOf(questions) {
  const map = new Map();
  for (const q of questions) {
    const key = q.passageKey ?? `#${q.id}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(q);
  }
  return [...map.values()];
}

/** Length of one «вперемешку» round: a topic can hold 150 questions, too many for one sitting. */
export const MIX_SIZE = 20;

/** Random questions from all sets: whole passages, about MIX_SIZE questions. */
export function mixQuestions(sets, { size = MIX_SIZE, rng = Math.random } = {}) {
  const out = [];
  for (const block of shuffle(blocksOf(allQuestions(sets)), rng)) {
    if (out.length >= size) break;
    if (out.length && out.length + block.length > size + 4) continue;
    out.push(...block);
  }
  return out;
}

/** Sets in the exact format of the exam (content/exams/README.md, bank), and all the others. */
export const examSets = (sets) => (sets ?? []).filter((s) => s.exam);
export const ownSets = (sets) => (sets ?? []).filter((s) => !s.exam);

/** Letter and first number of the tasks of a row: «A1–A4». */
const CODE_OF = /^([A-ZА-Я])(\d+)/;
/** Repeatable random numbers 0…1 from a text seed. */
export function seeded(seed) {
  let h = 1779033703;
  for (const c of String(seed)) h = Math.imul(h ^ c.codePointAt(0), 3432918353) >>> 0;
  return () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A full test put together from the sets in the exam format, always the same for one seed. Every row of
 * exam.structure takes `count` questions: a whole text, a whole set when it is as long as the task (a story of ten
 * lines), or single questions from different sets. Ids carry the topic: «a5:exam-1-1-3».
 */
export function randomTest(exam, topics, seed) {
  const rng = seeded(seed);
  const sections = [];
  for (const row of exam.structure ?? []) {
    const topic = topics.find((t) => t.id === row.topic);
    const sets = examSets(topic?.sets);
    if (!sets.length) continue;
    const texts = sets.flatMap((s) => Object.keys(s.passages ?? {}).map((p) => ({ set: s, items: s.items.filter((i) => i.passage === p) })))
      .filter((b) => b.items.length === row.count);
    const whole = sets.filter((s) => !s.passages && s.items.length === row.count);
    let items; let from = sets[0];
    if (texts.length || whole.length) {
      const b = shuffle(texts.length ? texts : whole.map((s) => ({ set: s, items: s.items })), rng)[0];
      items = b.items; from = b.set;
    } else {
      items = shuffle(sets, rng).slice(0, row.count).map((s) => s.items[Math.floor(rng() * s.items.length)]);
    }
    const [, letterOf, first] = CODE_OF.exec(row.tasks) ?? [null, '', '1'];
    sections.push({
      title: row.tasks, topic: row.topic, instruction: from.instruction, passages: from.passages ?? {},
      items: items.map((item, i) => ({ ...item, id: `${row.topic}:${item.id}`, no: `${letterOf}${Number(first) + i}`, points: row.points })),
    });
  }
  return { ...RANDOM, minutes: exam.variant.minutes, scale: exam.variant.scale, sections };
}
/** The tasks of a random variant, to put it together again: [[title, topic, points, [ids in the bank]]…]. */
export const idsOf = (sections) => sections.map((s) => [s.title, s.topic, s.items[0]?.points ?? 1, s.items.map((i) => i.id.slice(s.topic.length + 1))]);
/** The same variant from today's bank: { test, missing }, `missing` counts the tasks the bank does not have any more. */
export function testFromIds(exam, topics, ids) {
  let missing = 0;
  const sections = ids.map(([title, topic, points, list]) => {
    const bank = new Map((topics.find((t) => t.id === topic)?.sets ?? []).flatMap((set) => set.items.map((item) => [item.id, { item, set }])));
    const found = list.map((id, i) => ({ ...bank.get(id), i })).filter((x) => x.item);
    missing += list.length - found.length;
    const [, letterOf, first] = CODE_OF.exec(title) ?? [null, '', '1'];
    return {
      title, topic, instruction: found[0]?.set.instruction, passages: Object.assign({}, ...found.map((x) => x.set.passages)),
      items: found.map(({ item, i }) => ({ ...item, id: `${topic}:${item.id}`, no: `${letterOf}${Number(first) + i}`, points })),
    };
  }).filter((s) => s.items.length);
  return { test: { ...RANDOM, minutes: exam.variant.minutes, scale: exam.variant.scale, sections }, missing };
}
/** A random variant needs its settings and every task of the exam in the bank. */
export const hasVariant = (exam) => Boolean(exam?.variant) && exam.structure.every((r) => exam.topics.find((t) => t.id === r.topic)?.sets?.some((s) => s.exam));

export const RANDOM = {
  id: 'random', title: 'Случайный вариант', summary: 'Каждый раз новый вариант из базы заданий: тот же порядок, баллы и время, что на экзамене.',
};

/** Questions answered wrongly before, in the order of the sets. */
export function mistakeQuestions(sets, ids) {
  const want = new Set(ids);
  return allQuestions(sets).filter((q) => want.has(q.id));
}

/** Sections of full tests on one topic as sets: ids are the ones «Мои ошибки» keeps (progress.js testItem). */
export const testSets = (tests, topic) => tests.flatMap((t) => (t.sections ?? []).map((s, i) => ({ s, i })).filter(({ s }) => s.topic === topic)
  .map(({ s, i }) => ({ ...s, id: `test:${t.id}:${i}`, items: s.items.map((item) => ({ ...item, id: `test:${t.id}:${item.id}` })) })));

/**
 * Where the bank keeps a question: { group, item }. «test:test-2:A5» from «Мои ошибки» belongs to the test, and
 * «a5:exam-1-1-3» of a random variant carries its topic.
 */
export function bankPlace(group, id) {
  const m = /^test:([^:]+):(.+)$/.exec(id);
  if (m) return { group: m[1], item: m[2] };
  return { group, item: id.startsWith(`${group}:`) ? id.slice(group.length + 1) : id };
}

/** Topics of writing and speaking: one task takes minutes, so a mixed round is short. */
export const mixSize = (sets) => ((sets ?? []).some((s) => s.items.some(isOpen)) ? 4 : MIX_SIZE);

// ---------------------------------------------------------------- answers
/** Marked by the learner with a checklist after seeing a model answer. */
export const isOpen = (item) => item.type === 'essay' || item.type === 'speak';
/** The answer is put together and then sent with a button; a choice is sent by the click itself. */
export const needsSubmit = (item) => item.type === 'write' || item.type === 'order' || isOpen(item);
/** Share of the checklist an open answer needs to count as good. */
export const GOOD_SHARE = 0.7;

export const countWords = (text) => String(text ?? '').match(/[\p{L}\p{N}][\p{L}\p{N}'’.,-]*/gu)?.length ?? 0;

/** Pieces of an «order» question in a shuffled order that stays the same for the question. */
export function orderPieces(item) {
  const all = [...item.parts, ...(item.extra ?? [])];
  const hash = (s) => { let h = 7; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 2654435761) >>> 0; return h; };
  const mixed = all.map((p, i) => ({ p, h: hash(`${item.id}:${i}:${p}`) })).sort((a, b) => a.h - b.h).map((x) => x.p);
  return mixed.slice(0, item.parts.length).join(' ') === item.parts.join(' ') ? [...mixed].reverse() : mixed;
}
const orderText = (item, value) => { const pieces = orderPieces(item); return value.map((i) => pieces[i]).join(' ').toLowerCase(); };

/** Answers: an index for choice and error, a string for write, piece numbers for order, { shown, checks } for open tasks. */
export function isAnswered(item, value) {
  if (item.type === 'order') return Array.isArray(value) && value.length >= item.parts.length;
  if (isOpen(item)) return Boolean(value?.shown);
  if (item.type === 'write') return typeof value === 'string' && normalizeAnswer(value).replace(/[\s…]/g, '') !== '';
  const n = (item.type === 'error' ? item.parts : item.options)?.length ?? 0;
  return Number.isInteger(value) && value >= 0 && value < n;
}

/** Several gaps of one sentence are one answer: «a … the», the same separator as in the grammar keys. */
export const GAP_JOIN = ' … ';
const signs = (s) => normalizeAnswer(s).replace(/\s*[;,/…]\s*/g, ' ');

/**
 * Right or wrong. Typed answers ignore case, spaces, the kind of apostrophe and dash, final punctuation; with
 * several gaps also the sign between the answers («a; the» in the first field is as good as two fields).
 */
export function isRight(item, value) {
  if (!isAnswered(item, value)) return false;
  if (isOpen(item)) return (value.checks?.length ?? 0) / item.checks.length >= GOOD_SHARE;
  if (item.type === 'order') return [item.parts.join(' '), ...(item.also ?? [])].some((s) => s.toLowerCase() === orderText(item, value));
  if (item.type !== 'write') return value === item.answer;
  if (checkGaps([value], item.answers)) return true;
  if (itemLayout(item).gaps < 2) return false;
  const typed = value.split(GAP_JOIN).filter((v) => v.trim()).join(GAP_JOIN);
  return item.answers.some((a) => signs(a) === signs(typed));
}

/** The right answer as text. Answers that differ only in the sign between two gaps are shown once. */
export function answerText(item) {
  if (isOpen(item)) return '';
  if (item.type === 'order') return [item.start, item.parts.join(' '), item.end].filter(Boolean).join(' ').replace(/\s+([.,!?])/g, '$1');
  if (item.type === 'write') {
    const seen = new Map();
    for (const a of item.answers ?? []) if (!seen.has(signs(a))) seen.set(signs(a), a);
    return [...seen.values()].join(' / ');
  }
  return item.type === 'error' ? item.fix : item.options?.[item.answer] ?? '';
}

export const letter = (i) => String.fromCharCode(65 + i);

/** Corrected sentence of an «error» question: [{ s, fixed }]. */
export const fixedParts = (item) => item.parts.map((s, i) => (i === item.answer ? { s: item.fix, fixed: true } : { s, fixed: false }));

// ---------------------------------------------------------------- tests
export const pointsOf = (item) => (Number(item.points) > 0 ? Number(item.points) : 1);
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Approximate test score: straight lines between the rows of `scale` [[points, score], …]. Big scales (SAT,
 * 200–800) go in tens, so the result is rounded to tens too. Null without a scale.
 */
export function scaleScore(scale, points) {
  if (!Array.isArray(scale) || !scale.length) return null;
  const top = scale[scale.length - 1];
  const step = top[1] > 200 ? 10 : top[1] <= 9 ? 0.5 : 1; // bands go in halves
  const round = (n) => Math.round(n / step) * step;
  if (points <= scale[0][0]) return round(scale[0][1]);
  if (points >= top[0]) return round(top[1]);
  const i = scale.findIndex(([p]) => p >= points);
  const [p0, s0] = scale[i - 1];
  const [p1, s1] = scale[i];
  return round(s0 + ((s1 - s0) * (points - p0)) / (p1 - p0));
}

export const scaleTop = (scale) => (Array.isArray(scale) && scale.length ? scale[scale.length - 1][1] : null);

/** Below this share of points a task is worth going back to. */
export const WEAK = 0.7;

/**
 * Checks a whole test: { points, max, ok, answered, total, scaled, marks: { id: bool }, tasks: [{ title, topic,
 * ok, total, points, max, weak }] }. Sections with the same title and topic are one row.
 */
export function gradeTest(test, answers) {
  const marks = {};
  const tasks = new Map();
  let points = 0; let max = 0; let ok = 0; let answered = 0; let total = 0;
  for (const q of allQuestions(test.sections)) {
    const right = isRight(q.item, answers?.[q.id]);
    const p = pointsOf(q.item);
    marks[q.id] = right;
    total++;
    max += p;
    if (isAnswered(q.item, answers?.[q.id])) answered++;
    if (right) { ok++; points += p; }
    const key = JSON.stringify([q.title, q.topic]);
    if (!tasks.has(key)) tasks.set(key, { title: q.title, topic: q.topic, ok: 0, total: 0, points: 0, max: 0 });
    const t = tasks.get(key);
    t.total++;
    t.max += p;
    if (right) { t.ok++; t.points += p; }
  }
  points = round2(points);
  return {
    points, max: round2(max), ok, answered, total, marks, scaled: scaleScore(test.scale, points),
    tasks: [...tasks.values()].map((t) => ({ ...t, points: round2(t.points), max: round2(t.max), weak: t.points / t.max < WEAK })),
  };
}

/** «1:05:09», «45:00». */
export function formatTimer(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const pad = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

export const decimal = (n) => String(n).replace('.', ',');

/** «45 из 62 баллов», «1 из 21 балла». */
export function outOf(points, max) {
  const one = !Number.isInteger(max) || (max % 10 === 1 && max % 100 !== 11);
  return `${decimal(points)} из ${decimal(max)} ${one ? 'балла' : 'баллов'}`;
}

/** «45 из 62 баллов, примерно 78»: raw points first, the converted score is only an estimate. */
export const scoreText = ({ points, max, scaled }) => `${outOf(points, max)}${scaled != null ? `, примерно ${decimal(scaled)}` : ''}`;

// ---------------------------------------------------------------- names of tasks
export const CODE = /^[A-Za-zА-Яа-я]?\d/; // «A1–A4», «15–18», not «Words in Context»

/** «Задания A1–A4», «Задание B1» or the name of the task type itself. */
export const taskName = (tasks) => (CODE.test(tasks) ? `${/[–—,-]/.test(tasks) ? 'Задания' : 'Задание'} ${tasks}` : tasks);

/** Short label for a link: the task numbers, or the title where tasks have no numbers. */
export const taskLabel = (topic) => (CODE.test(topic.tasks) ? topic.tasks : topic.title);

/** Topics with their exam part as a heading: neighbours only, the order of the exam stays. */
export function topicGroups(topics) {
  const out = [];
  for (const t of topics) {
    if (out.at(-1)?.part !== t.part) out.push({ part: t.part, title: /^[A-ZА-Я]$/.test(t.part ?? '') ? `Часть ${t.part}` : t.part, topics: [] });
    out.at(-1).topics.push(t);
  }
  return out;
}
