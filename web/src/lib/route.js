// One route for the whole site: the goal sets how the time is shared between the skills, the last seven days and the
// weak places correct it, the home page shows the result as steps. Pure functions; the state is settings.goal,
// settings.minutes, settings.routeStart and the journal (lib/journal.js).
import { addDays, dayKey, daysBetween, isValidDayKey } from './date.js';
import { SKILLS } from './journal.js';

/** share: per cent of time by skill. path: the older goal of «Практика по цели». exam: tasks of the exam are added. */
export const GOALS = [
  { id: 'auto', label: 'Пока без цели', text: 'Подбирать занятия по моим ответам', path: 'life', share: { vocab: 30, grammar: 15, reading: 20, listening: 15, speaking: 10, writing: 10 } },
  { id: 'ent', label: 'Подготовиться к ЕНТ', text: 'Грамматика, лексика и чтение', path: 'study', exam: 'ent', share: { vocab: 35, grammar: 35, reading: 30, listening: 0, speaking: 0, writing: 0 } },
  { id: 'ege', label: 'Подготовиться к ЕГЭ', text: 'Чтение, грамматика, лексика и письмо', path: 'study', exam: 'ege', share: { vocab: 20, grammar: 25, reading: 20, listening: 10, speaking: 10, writing: 15 } },
  { id: 'talk', label: 'Свободно разговаривать', text: 'Больше диалогов и аудирования', path: 'life', share: { vocab: 25, grammar: 10, reading: 10, listening: 25, speaking: 30, writing: 0 } },
  { id: 'ct', label: 'Сдать ЦТ или ЦЭ', text: 'Грамматика, чтение и задания экзамена', path: 'study', exam: 'ct', share: { vocab: 25, grammar: 35, reading: 30, listening: 0, speaking: 0, writing: 10 } },
  { id: 'ielts', label: 'Подготовиться к IELTS', text: 'Все четыре части и академическая лексика', path: 'study', exam: 'ielts', share: { vocab: 20, grammar: 15, reading: 20, listening: 15, speaking: 15, writing: 15 } },
  { id: 'sat', label: 'Подготовиться к SAT', text: 'Чтение, точная лексика и письменная норма', path: 'study', exam: 'sat', share: { vocab: 30, grammar: 25, reading: 40, listening: 0, speaking: 0, writing: 5 } },
  { id: 'films', label: 'Смотреть фильмы и сериалы', text: 'Живая речь на слух и разговорные выражения', path: 'life', share: { vocab: 30, grammar: 5, reading: 10, listening: 45, speaking: 10, writing: 0 } },
  { id: 'travel', label: 'Путешествовать', text: 'Диалоги в аэропорту, гостинице и кафе', path: 'travel', share: { vocab: 30, grammar: 5, reading: 5, listening: 30, speaking: 30, writing: 0 } },
  { id: 'work', label: 'Работа и карьера', text: 'Собеседование, переговоры и письма', path: 'work', share: { vocab: 25, grammar: 10, reading: 15, listening: 15, speaking: 20, writing: 15 } },
  { id: 'move', label: 'Переехать в другую страну', text: 'Быт, документы, разговоры и заявления', path: 'travel', share: { vocab: 25, grammar: 10, reading: 15, listening: 20, speaking: 20, writing: 10 } },
  { id: 'books', label: 'Читать книги', text: 'Чтение каждый день и слова из текстов', path: 'life', share: { vocab: 30, grammar: 10, reading: 50, listening: 10, speaking: 0, writing: 0 } },
  { id: 'general', label: 'Общее развитие', text: 'Всего понемногу', path: 'life', share: { vocab: 25, grammar: 15, reading: 20, listening: 15, speaking: 15, writing: 10 } },
];
export const MINUTES = [5, 10, 20, 30, 45, 60];
export const WEEKS = 12;
export const goalById = (id) => GOALS.find((g) => g.id === id) ?? null;

/** The goal chosen, or the closest one to what an older profile says (its exam, the goal of the route). */
export function goalOfProfile(settings, theory) {
  const own = goalById(settings?.goal);
  if (own) return own;
  if (settings?.exam?.id) return GOALS.find((g) => g.exam === settings.exam.id) ?? goalById('general');
  return goalById({ life: 'talk', travel: 'travel', work: 'work' }[theory?.path?.goal] ?? 'general');
}
export const minutesOf = (settings) => (MINUTES.includes(settings?.minutes) ? settings.minutes : 20);

/** «Неделя 3 из 12»; a finished cycle starts again. */
export function weekOf(settings, first, today = dayKey()) {
  const start = isValidDayKey(settings?.routeStart) ? settings.routeStart : isValidDayKey(first) ? first : today;
  return (Math.floor(Math.max(0, daysBetween(start, today)) / 7) % WEEKS) + 1;
}

/** How much of the usual time after a break of four days and more: { days, part } or null. Back to normal on the fourth day. */
export function comeback(work, today = dayKey()) {
  const days = [...work.keys()].filter((d) => d < today).sort();
  if (!days.length) return null;
  const chain = [...days, today];
  const back = chain.findLastIndex((d, i) => i > 0 && daysBetween(chain[i - 1], d) >= 5);
  if (back < 1) return null;
  const since = chain.length - 1 - back; // days studied since the return
  if (since > 2 || daysBetween(chain[back], today) > 14) return null;
  return { days: daysBetween(chain[back - 1], chain[back]) - 1, part: [0.4, 0.6, 0.8][since], first: since === 0 };
}

const ORDER = ['vocab', 'grammar', 'reading', 'listening', 'speaking', 'writing', 'exam'];
/** A step counts as done after 60 % of its time or after this amount. */
const ENOUGH = { grammar: 5, reading: 120, writing: 3, exam: 5 };

/**
 * Steps of a day: [{ skill, label, minutes, state: 'done' | 'part' | 'todo' }]. Words are there every day, the other
 * skills go by the largest debt against the goal in the seven days before today, so the plan does not move while the
 * learner studies. weak: skills with many mistakes, they get a third more.
 */
export function planDay({ goal, minutes = 20, work = new Map(), today = dayKey(), weak = [], quiet = false, lessonDone = false, part = 1 }) {
  const total = Math.max(5, Math.round(minutes * part));
  const share = { ...goal.share };
  if (goal.exam) { for (const k of Object.keys(share)) share[k] *= 0.7; share.exam = 30; }
  if (quiet) { share.reading += share.listening; share.listening = 0; }
  for (const k of weak) if (share[k]) share[k] *= 1.33;
  const all = Object.values(share).reduce((a, b) => a + b, 0) || 1;
  const spent = Object.fromEntries(ORDER.map((k) => [k, 0]));
  for (let i = 1; i <= 7; i++) for (const [k, v] of Object.entries(work.get(addDays(today, -i)) ?? {})) if (k in spent) spent[k] += (v?.[1] ?? 0) / 60_000;
  const week = ORDER.reduce((n, k) => n + spent[k], 0) + total;
  const debt = (k) => (share[k] / all) * week - spent[k];
  const slots = total <= 7 ? 0 : total <= 14 ? 1 : total <= 24 ? 2 : total <= 35 ? 3 : total <= 50 ? 4 : 5;
  const rest = ORDER.filter((k) => k !== 'vocab' && share[k] > 0).sort((a, b) => debt(b) - debt(a) || share[b] - share[a]).slice(0, slots);
  const vocab = rest.length ? Math.max(4, Math.min(total - 4 * rest.length, Math.round(total * Math.max(0.2, share.vocab / all)))) : total;
  const left = total - vocab, weight = rest.map((k) => Math.max(1, debt(k)));
  const sum = weight.reduce((a, b) => a + b, 0);
  const size = rest.map((_, i) => Math.max(4, Math.round((left * weight[i]) / sum)));
  // Rounding and the four-minute floor: the longest step takes the difference.
  if (rest.length) size[size.indexOf(Math.max(...size))] += left - size.reduce((a, b) => a + b, 0);
  const done = work.get(today) ?? {};
  return ['vocab', ...rest].map((skill, i) => {
    const min = i ? size[i - 1] : vocab, [amount = 0, ms = 0] = done[skill] ?? [];
    const full = ms >= min * 36_000 || amount >= (ENOUGH[skill] ?? Infinity) || (skill === 'vocab' && lessonDone);
    return { skill, label: SKILLS.find((s) => s.id === skill).label, minutes: min, state: full ? 'done' : amount || ms ? 'part' : 'todo' };
  }).sort((a, b) => ORDER.indexOf(a.skill) - ORDER.indexOf(b.skill));
}

/**
 * Right answers by skill in the last 30 days, from checked answers only: { [skill]: { ok, n } }.
 * Words by ear are listening, words by letters are vocabulary.
 */
export function accuracyBySkill(log = [], theory = {}, now = Date.now()) {
  const out = {}, from = now - 30 * 86_400_000;
  const add = (k, ok, n) => { if (n > 0) { const c = (out[k] ??= { ok: 0, n: 0 }); c.ok += ok; c.n += n; } };
  for (const r of log) if (r?.t >= from && r.mode !== 'card') add(r.mode === 'listen' ? 'listening' : 'vocab', r.r > 1 ? 1 : 0, 1);
  for (const lesson of Object.values(theory?.grammar ?? {})) for (const p of Object.values(lesson?.practice ?? {})) if (!p?.at || p.at >= from) add('grammar', p?.ok ?? 0, p?.total ?? 0);
  for (const t of Object.values(theory?.reading ?? {})) if (Array.isArray(t) && t[2] >= from) add('reading', t[0], t[1]);
  return out;
}
/** Skills with at least 20 checked answers and fewer than 75 % right, the weakest first. */
export const weakSkills = (acc) => Object.entries(acc).filter(([, v]) => v.n >= 20 && v.ok / v.n < 0.75).sort(([, a], [, b]) => a.ok / a.n - b.ok / b.n).map(([k]) => k);
