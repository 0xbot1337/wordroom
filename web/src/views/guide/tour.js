// Coach marks: a list of steps, each lights up one element. The guide has its own tour of the site; the search and
// the guide also start a walk to a single feature (lib/features.js). Seen state of the tour: settings.tour.main.
import { signal } from '@preact/signals';
import { settings, updateSettings } from '../../lib/store.js';

/**
 * Steps of the tour. `selectors`: the element to light up, the first visible one wins; none = a centred card.
 * `path`: the page that has to be open for this step; `fallback`: what to light up when the page does not show it now.
 */
export const TOUR_STEPS = [
  { id: 'welcome', title: 'Добро пожаловать в Wordroom', text: 'В меню пять разделов. Покажу за минуту, что в каждом.' },
  { id: 'today', path: '/', title: 'Сегодня', text: 'Здесь занятие дня: повторение и новые слова. Начинай с него, остальное по желанию.', selectors: ['[data-nav="today"]'] },
  { id: 'size', path: '/', title: 'Сколько слов', text: 'Задай, сколько новых слов и повторений будет в день. Занятие получится ровно таким.', selectors: ['[data-feature="lesson-size"]'], fallback: ['.today-plan'] },
  { id: 'study', path: '/study', title: 'Учиться', text: 'Упражнения, грамматика, чтение, аудирование и разговор. Здесь же работа над ошибками.', selectors: ['[data-nav="study"]'] },
  { id: 'words', path: '/library', title: 'Словарь', text: 'Поиск любого слова, подборки, коллокации, предлоги и фразовые глаголы. Перевод скрыт: сначала вспомни сам.', selectors: ['[data-nav="words"]'] },
  { id: 'exams', path: '/exams', title: 'Экзамены', text: 'ЦТ, IELTS и другие: разбор заданий, полные варианты и свои ошибки.', selectors: ['[data-nav="exams"]'] },
  { id: 'profile', path: '/account', title: 'Профиль', text: 'Статистика, настройки, оформление, подписка и гайд лежат здесь.', selectors: ['[data-nav="profile"]'] },
  { id: 'look', path: '/settings/look', title: 'Оформление', text: 'Выбери готовый вид или собери свой: стиль, цвет и место меню.', selectors: ['[data-feature="look-presets"]'] },
  { id: 'find', path: '/', title: 'Не можешь что-то найти?', text: 'Нажми на лупу или Ctrl+K. Поиск найдёт функцию и покажет дорогу к ней.', selectors: ['[data-nav="find"]'] },
];

/** The same walk through the German course: its own pages and hubs. */
const only = (...ids) => ids.map((id) => TOUR_STEPS.find((s) => s.id === id));
const [welcome, today, study, words, exams, profile, look, find] = only('welcome', 'today', 'study', 'words', 'exams', 'profile', 'look', 'find');
export const GERMAN_TOUR = [
  welcome,
  { ...today, path: '/de', text: 'Здесь занятие дня: сначала повторение, затем новые слова. Начинай с него, остальное по желанию.' },
  { ...study, text: 'Упражнения, грамматика, чтение, аудирование, диалоги и свои ошибки.' },
  { ...words, path: '/de/dictionary', text: 'Поиск по-немецки и по-русски, готовые выражения и подборки.' },
  { ...exams, path: '/de/exams', text: 'Раздел в разработке. Здесь появятся ЦТ по немецкому и Goethe-Zertifikat.' },
  profile, look, { ...find, path: '/de' },
];

/** Next / previous step index, clamped; `done` when moving past the end. */
export function nextStep(i, dir, total = TOUR_STEPS.length) {
  const n = i + dir;
  if (n < 0) return { index: 0, done: false };
  if (n >= total) return { index: total - 1, done: true };
  return { index: n, done: false };
}

/** The running walk: { steps, i } or null. */
export const tour = signal(null);

export function startTour(steps = TOUR_STEPS) {
  tour.value = { steps, i: 0 };
}

/** Closes the walk; the tour of the site is remembered as seen (finished or skipped). */
export function finishTour() {
  const main = [TOUR_STEPS, GERMAN_TOUR].includes(tour.peek()?.steps);
  tour.value = null;
  if (main) updateSettings({ tour: { ...(settings.peek().tour || {}), main: Date.now() } });
}
