// Wording and links of homework, shared by the student's card and the tutor's list (server/src/routes/homework.js).
// An item: { id, kind, ref, title, note, need, due, created_at, done_at, count, ok, total }.
import { dayKey, daysBetween, formatDay } from './date.js';

export const KINDS = {
  grammar: 'Грамматика', topic: 'Задания экзамена', test: 'Пробный тест', speaking: 'Тема для разговора', task: 'Своё задание',
};

/** Page where the work is done; null for a task in the tutor's own words. */
export function homeworkPath({ kind, ref }) {
  const [exam, part] = String(ref ?? '').split('/').map(encodeURIComponent);
  if (kind === 'grammar') return `/grammar/${exam}`;
  if (kind === 'speaking') return `/speaking/${exam}`;
  if (kind === 'topic') return `/exams/${exam}/${part}?view=practice`;
  if (kind === 'test') return `/exams/${exam}/test/${part}`;
  return null;
}

/** «Сдать сегодня», «До 30 декабря», «Срок был 24 декабря»; '' without a date. `late` only for open work. */
export function dueOf({ due, done_at: done }, today = dayKey()) {
  if (!due) return { text: '', late: false };
  const left = daysBetween(today, due);
  if (!done && left < 0) return { text: `Срок был ${formatDay(due)}`, late: true };
  return { text: left === 0 ? 'Сдать сегодня' : left === 1 ? 'Сдать завтра' : `До ${formatDay(due)}`, late: false };
}

const PARTS = { grammar: 'упражнений', topic: 'наборов' };

/** «Сделано 1 из 3 упражнений, верно 80%»: the progress found on the site. */
export function progressOf({ kind, need, count, ok, total }) {
  const share = total > 0 ? `верно ${Math.round((ok / total) * 100)}%` : '';
  const many = PARTS[kind] && need > 1 ? `Сделано ${Math.min(count, need)} из ${need} ${PARTS[kind]}` : '';
  const text = [many, share].filter(Boolean).join(', ');
  return text && text[0].toUpperCase() + text.slice(1);
}
