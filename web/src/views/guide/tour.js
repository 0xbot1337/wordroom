// Coach-mark tour: steps, pure helpers and the open/close state. Seen state: settings.tour.main.
import { signal } from '@preact/signals';
import { settings, updateSettings } from '../../lib/store.js';

/**
 * Steps. `rail` / `phone`: data-tour name of the element to highlight on the rail (tablet/desktop)
 * and on the tab bar (phone). `selectors`: fallbacks inside the page. No target = centred card.
 */
export const TOUR_STEPS = [
  {
    id: 'welcome',
    title: 'Добро пожаловать в Wordroom',
    text: 'Покажу за минуту, где что лежит. Это можно пропустить и вернуться позже: гайд всегда есть в меню.',
  },
  {
    id: 'today',
    title: 'Сегодня: твой план на день',
    text: 'Главная страница собирает всё нужное на сегодня: сколько повторений и новых слов, серия дней и кнопка «Начать».',
    rail: 'today',
    phone: 'today',
    selectors: ['[data-tour="plan"]'],
  },
  {
    id: 'learn',
    title: 'Занятие дня',
    text: 'Главная привычка: 10–15 минут в день. Сначала повторяются слова, которые пора освежить, потом идут новые.',
    rail: 'learn',
    phone: 'learn',
  },
  {
    id: 'practice',
    title: 'Упражнения и аудирование',
    text: 'Карточки, выбор ответа, написание слов, предложения и аудирование: тренируй то, что хочется закрепить.',
    rail: 'practice',
    phone: 'more',
  },
  {
    id: 'library',
    title: 'Словарь',
    text: 'Все слова по уровням, избранное и свои слова. Переводы скрыты: подумай по-английски и только потом нажми на перевод.',
    rail: 'library',
    phone: 'library',
  },
  {
    id: 'material',
    title: 'Коллокации и фразовые глаголы',
    text: 'Устойчивые сочетания и фразовые глаголы делают речь живой. Они тоже попадают в занятие дня.',
    rail: 'collocations',
    phone: 'more',
  },
  {
    id: 'grammar',
    title: 'Грамматика и разговор',
    text: 'Уроки по темам с упражнениями и вопросы для разговора. Грамматику удобно брать два раза в неделю.',
    rail: 'grammar',
    phone: 'grammar',
  },
  {
    id: 'guide',
    title: 'Гайд всегда под рукой',
    text: 'В гайде рассказано про каждый раздел, режим занятий, интервальные повторения и горячие клавиши. Этот тур можно запустить заново там же или в настройках.',
    rail: 'guide',
    phone: 'more',
  },
];

/** data-tour name for a step on this layout, or null. */
export function stepTargetName(step, phone) {
  return (phone ? step.phone : step.rail) ?? null;
}

/** CSS selectors to try for a step, in order. */
export function stepSelectors(step, phone) {
  const name = stepTargetName(step, phone);
  const list = [];
  if (name) list.push(`[data-tour="${name}"]`);
  if (step.selectors) list.push(...step.selectors);
  return list;
}

/** Tour opens by itself once: after onboarding, on the Today page, until settings.tour.main is set. */
export function shouldAutoStart(s, path, bare = false) {
  if (!s || bare) return false;
  return Boolean(s.onboardingDone) && !s.tour?.main && path === '/';
}

/** Next / previous step index, clamped; `done` when moving past the end. */
export function nextStep(i, dir, total = TOUR_STEPS.length) {
  const n = i + dir;
  if (n < 0) return { index: 0, done: false };
  if (n >= total) return { index: total - 1, done: true };
  return { index: n, done: false };
}

export const tourOpen = signal(false);
export const tourStep = signal(0);

export function startTour() {
  tourStep.value = 0;
  tourOpen.value = true;
}

/** Closes the tour and remembers it was seen (finished or skipped). */
export function finishTour() {
  tourOpen.value = false;
  updateSettings({ tour: { ...(settings.value.tour || {}), main: Date.now() } });
}

/** «Показать гайд заново»: forget the seen state and start right away. */
export function restartTour() {
  updateSettings({ tour: { ...(settings.value.tour || {}), main: 0 } });
  startTour();
}
