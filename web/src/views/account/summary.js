// Numbers of the cabinet (/account). Pure: everything is counted from the learner's own progress, review log
// and theory, the same way as «Статистика» does it.
import { limitsOf } from '../../lib/daily-plan.js';
import { addDays, dayKey, dayStart } from '../../lib/date.js';
import { isDue } from '../../lib/srs.js';
import { longestRun, reviewsByDay, reviewTotals, visibleStreak } from '../learn/plan.js';

const inWork = (it) => it.status === 'learning' || it.status === 'review';
const latest = (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0);

/** { known, learning, due, fresh } of a progress map; fresh = started within the last 7 days. */
export function wordCounts(items, now = new Date()) {
  const weekAgo = addDays(dayKey(now), -6);
  const out = { known: 0, learning: 0, due: 0, fresh: 0 };
  for (const it of items.values()) {
    if (!it) continue;
    if (it.status === 'known') out.known += 1;
    else if (inWork(it)) out.learning += 1;
    if (isDue(it, now)) out.due += 1;
    if (it.firstSeen >= weekAgo && it.status !== 'new') out.fresh += 1;
  }
  return out;
}

/** Everything the header and the overview show about activity. */
export function activity(log, daily, now = new Date()) {
  const today = dayKey(now);
  const byDay = reviewsByDay(log);
  const all = reviewTotals(log);
  const week = reviewTotals(log, { from: dayStart(addDays(today, -6)).getTime() });
  const streak = visibleStreak(daily, byDay, { today });
  return {
    byDay,
    streak,
    best: Math.max(streak, longestRun(byDay)),
    days: byDay.size,
    reviews: all.n,
    ms: all.ms,
    week: { reviews: week.n, ms: week.ms, days: week.days },
  };
}

/** State of today's lesson: { met, minutes, goal: new words a day, newDone, reviewsDone, started }. */
export function todayState(daily, settings, now = new Date()) {
  const d = daily?.date === dayKey(now) ? daily : {};
  const started = Boolean(d.newDone || d.reviewsDone || d.minutes);
  return {
    met: Boolean(d.lessonDone),
    minutes: Math.round(d.minutes ?? 0),
    goal: limitsOf(settings).fresh,
    newDone: d.newDone ?? 0,
    reviewsDone: d.reviewsDone ?? 0,
    started,
  };
}

/** Lists of «Мои слова»: { added, learned, hard, fav, own }, each { total, keys } with the newest first. */
export function wordLists(items, limit = 6) {
  const all = [...items.entries()].map(([key, it]) => ({ ...it, key }));
  const list = (keep, sort = latest) => {
    const found = all.filter(keep).sort(sort);
    return { total: found.length, keys: found.slice(0, limit).map((it) => it.key) };
  };
  return {
    added: list((it) => it.firstSeen && it.status !== 'new', (a, b) => (a.firstSeen < b.firstSeen ? 1 : a.firstSeen > b.firstSeen ? -1 : latest(a, b))),
    learned: list((it) => it.status === 'known'),
    hard: list((it) => it.hard),
    fav: list((it) => it.fav),
    own: list((it) => it.c === 'custom' && it.en),
  };
}

const values = (v) => (v && typeof v === 'object' ? Object.values(v) : []);
export const lessonsRead = (theory) => values(theory?.grammar).filter((g) => g?.read).length;
export const examSets = (theory) =>
  values(theory?.exams).reduce((n, exam) => n + values(exam?.sets).reduce((m, topic) => m + values(topic).length, 0), 0);

/**
 * Numbers of real skills: sentences written, minutes of speech, texts understood, words kept, lessons by theme,
 * own books read to the end, percent won on a full exam test against the first attempt.
 */
export function skillNumbers(theory, items) {
  const sum = (skill, i) => values(theory?.days).reduce((n, d) => n + (Number(d?.[skill]?.[i]) || 0), 0);
  let gain = 0;
  for (const exam of values(theory?.exams)) for (const t of values(exam?.tests)) {
    const log = (Array.isArray(t?.log) ? t.log : []).filter((l) => Array.isArray(l) && l[2] > 0).sort((a, b) => a[0] - b[0]);
    if (log.length > 1 && t.best?.[1] > 0) gain = Math.max(gain, Math.round((t.best[0] / t.best[1] - log[0][1] / log[0][2]) * 100));
  }
  return {
    writing: sum('writing', 0), speech: Math.round(sum('speaking', 1) / 60_000), ear: Math.round(sum('listening', 1) / 60_000),
    texts: values(theory?.reading).filter((r) => Array.isArray(r) && r[1] > 0 && r[0] / r[1] >= 0.7).length,
    books: values(theory?.books).filter((b) => b?.n > 1 && b.p >= b.n - 1).length,
    kept: [...items.values()].filter((it) => it?.skill?.later).length, gain,
  };
}

/** Steps of the achievements. A step is earned when the number itself reaches it; nothing is stored. */
export const ACHIEVEMENTS = [
  { id: 'words', title: 'Слова: знаю и учу', forms: ['слово', 'слова', 'слов'], steps: [10, 50, 100, 250, 500, 1000, 2500, 5000] },
  { id: 'streak', title: 'Дни подряд', forms: ['день', 'дня', 'дней'], steps: [3, 7, 14, 30, 60, 100, 200, 365] },
  { id: 'reviews', title: 'Повторения', forms: ['повторение', 'повторения', 'повторений'], steps: [50, 250, 1000, 2500, 5000, 10_000, 25_000] },
  { id: 'days', title: 'Дни занятий', forms: ['день', 'дня', 'дней'], steps: [5, 20, 50, 100, 200, 365] },
  { id: 'grammar', title: 'Уроки грамматики', forms: ['урок', 'урока', 'уроков'], steps: [1, 5, 15, 30, 50] },
  { id: 'kept', title: 'Слова закреплены', forms: ['слово', 'слова', 'слов'], steps: [10, 50, 100, 250, 500, 1000, 2500] },
  { id: 'writing', title: 'Написано по-английски', forms: ['предложение', 'предложения', 'предложений'], steps: [10, 50, 100, 300, 1000] },
  { id: 'speech', title: 'Время речи', forms: ['минута', 'минуты', 'минут'], steps: [5, 30, 60, 180, 600] },
  { id: 'ear', title: 'На слух', forms: ['минута', 'минуты', 'минут'], steps: [5, 30, 120, 300, 900] },
  { id: 'texts', title: 'Понятые тексты', forms: ['текст', 'текста', 'текстов'], steps: [1, 5, 20, 50, 100] },
  { id: 'books', title: 'Прочитанные книги', forms: ['книга', 'книги', 'книг'], steps: [1, 3, 5, 10, 20] },
  { id: 'gain', title: 'Рост на пробном тесте', forms: ['процент', 'процента', 'процентов'], steps: [5, 10, 20, 30] },
  { id: 'exams', title: 'Наборы к экзаменам', forms: ['набор', 'набора', 'наборов'], steps: [1, 5, 15, 40, 80] },
];

/** [{ id, title, forms, steps, value, earned (steps reached), reached (last step) | 0, next | null }] */
export function achievements(numbers) {
  return ACHIEVEMENTS.map((a) => {
    const value = Math.max(0, Math.floor(Number(numbers[a.id]) || 0));
    const earned = a.steps.filter((s) => value >= s).length;
    return { ...a, value, earned, reached: a.steps[earned - 1] ?? 0, next: a.steps[earned] ?? null };
  });
}
