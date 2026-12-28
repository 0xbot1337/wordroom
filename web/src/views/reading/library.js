// The reading library: the graded texts of content/reading (published as one file per level + an index) and the short
// texts that came with the first version. A text is loaded only when it is opened.
import { getLessonFile, optionalFile } from '../../lib/data.js';
import { material } from '../../lib/content.js';
import { passages } from './passages.js';

export const TOPICS = {
  'daily-life': 'Повседневная жизнь', people: 'Люди', travel: 'Путешествия', food: 'Еда', health: 'Здоровье', work: 'Работа', school: 'Учёба',
  home: 'Дом', nature: 'Природа', science: 'Наука', technology: 'Технологии', history: 'История', art: 'Искусство', society: 'Общество', money: 'Деньги',
};
export const KINDS = { story: 'Рассказ', article: 'Статья', letter: 'Письмо', diary: 'Дневник', dialogue: 'Диалог', review: 'Отзыв', notice: 'Объявление', essay: 'Эссе' };
/** Words a learner of the level reads in a minute, questions not counted. */
const SPEED = { A1: 60, A2: 75, B1: 95, B2: 115, C1: 135, C2: 150 };
export const minutesOf = (t) => Math.max(1, Math.round(t.words / (SPEED[t.level] ?? 100)));

const count = (paragraphs) => paragraphs.join(' ').split(/\s+/).length;
const old = () => passages.map((p) => ({ id: p.id, level: p.level, title: p.title, words: count(p.paragraphs), questions: p.questions.length }));

/** Everything there is to read, in order of level. Offline or with old data the short texts are still there. */
export async function getShelf() {
  const index = await optionalFile('reading').catch(() => null);
  const all = [...(index?.texts ?? []), ...old()];
  return { files: index?.files ?? {}, texts: all.map((t, i) => [t, i]).sort((a, b) => a[0].level.localeCompare(b[0].level) || a[1] - b[1]).map(([t]) => t) };
}

/** The whole text by its id, with the corrections of the editors unless `raw`; null when there is no such text. */
export async function getText(shelf, id, raw = false) {
  let text = passages.find((p) => p.id === id) ?? null;
  const entry = text ? null : shelf.texts.find((t) => t.id === id);
  if (entry) text = (await getLessonFile(shelf.files[entry.level])).find((t) => t.id === id) ?? null;
  return text && (raw ? text : material(`reading:${id}`, text));
}

/** The sentence of the text in which the word stands, for the list of words. */
export function sentenceWith(paragraphs, word) {
  const stem = word.toLowerCase().slice(0, Math.max(3, word.length - 2)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = new RegExp(`(^|[^a-z])${stem}`, 'i');
  return paragraphs.flatMap((p) => p.match(/[^.!?]+[.!?]+[”’"]?|[^.!?]+$/g) ?? []).map((s) => s.trim()).find((s) => found.test(s)) ?? '';
}
