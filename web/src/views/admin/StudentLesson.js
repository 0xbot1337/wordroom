// The lesson sheet: speaking tasks from plain templates and the text version for copying. Pure functions.
import { formatDay } from '../../lib/date.js';

const quoted = (words) => words.map((w) => `«${w.en}»`).join(', ');
const inLanguage = (words) => (words.every((w) => String(w.key).startsWith('de:')) ? 'по-немецки' : 'по-английски');

// Each template takes up to `take` words; `pos` limits it to parts of speech the wording fits.
const TEMPLATES = [
  { take: 3, text: (w) => `Расскажи за минуту, как прошла твоя неделя. Используй: ${quoted(w)}.` },
  { take: 1, pos: ['verb', 'phrasal'], text: (w) => `Скажи три предложения со словом ${quoted(w)}: о прошлом, о настоящем и о будущем.` },
  { take: 2, text: (w) => `Задай преподавателю по вопросу с каждым словом: ${quoted(w)}. Выслушай ответ и переспроси, используя то же слово.` },
  { take: 1, pos: ['adj'], text: (w) => `Опиши словом ${quoted(w)} человека, место и вещь. Объясни почему.` },
  { take: 2, text: (w) => `Объясни значение ${inLanguage(w)}, не называя само слово: ${quoted(w)}. Преподаватель угадывает.` },
  { take: 1, pos: ['noun'], text: (w) => `Подбери к слову ${quoted(w)} три прилагательных и скажи предложение с каждым.` },
  { take: 2, text: (w) => `Скажи о себе по предложению с каждым словом: ${quoted(w)}. Одно пусть будет выдумкой. Преподаватель угадывает, какое.` },
  { take: 3, text: (w) => `Разыграй с преподавателем короткий диалог в дороге, в магазине или на работе. Вставь в свои реплики: ${quoted(w)}.` },
];

/**
 * Tasks in which every chosen word is said aloud exactly once, plus a closing story with all of them.
 * `round` gives another set of tasks for the same words.
 */
export function lessonTasks(words, round = 0) {
  if (!words.length) return [];
  const shift = (round * 3) % words.length;
  const left = [...words.slice(shift), ...words.slice(0, shift)];
  const tasks = [];
  for (let i = round; left.length; i++) {
    const { take, pos, text } = TEMPLATES[i % TEMPLATES.length];
    const fit = pos ? left.filter((w) => pos.includes(w.pos)) : left;
    const chosen = fit.slice(0, take);
    if (!chosen.length) continue;
    for (const w of chosen) left.splice(left.indexOf(w), 1);
    tasks.push(text(chosen));
  }
  if (words.length >= 3) {
    tasks.push(words.length > 10
      ? 'Придумай историю на две минуты, в которой прозвучат хотя бы десять слов из списка.'
      : 'Придумай историю на одну-две минуты, в которой прозвучат все слова из списка.');
  }
  return tasks;
}

export const sheetTitle = (student, date) => [student, formatDay(date)].filter(Boolean).join(', ');

/** The sheet as plain text for a messenger or a document. */
export function sheetText({ student = '', date, words, tasks }) {
  const lines = ['Слова для урока', sheetTitle(student, date), ''];
  words.forEach((w, i) => {
    lines.push(`${i + 1}. ${w.en}${w.ipa ? ` /${w.ipa}/` : ''}${w.ru ? ` — ${w.ru}` : ''}`);
    if (w.ex) lines.push(`   Пример: ${w.ex}`);
    lines.push('   Твоё предложение: ______________________________', '');
  });
  if (tasks.length) lines.push('Говорим вслух', ...tasks.map((t, i) => `${i + 1}. ${t}`));
  return lines.join('\n').trim();
}
