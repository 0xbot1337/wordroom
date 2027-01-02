// Language of the short labels: menu, buttons, headings (settings.immersion: 'ru' | 'mixed' | 'en' | 'auto').
// Rules and help stay in Russian. The Russian text is always one press away: the hint of a button and «RU» in the menu.
import { computed, signal } from '@preact/signals';
import { LEVELS } from './labels.js';
import { progress, settings } from './store.js';

export const MODES = [
  { id: 'ru', label: 'Русский', text: 'Весь сайт на русском' },
  { id: 'mixed', label: 'Смешанный', text: 'Меню на изучаемом языке, остальное на русском' },
  { id: 'en', label: 'Изучаемый язык', text: 'Меню, кнопки и заголовки на изучаемом языке. Правила и помощь остаются на русском' },
  { id: 'auto', label: 'Постепенно', text: 'До 150 слов в работе всё на русском, потом меняется меню, с 600 слов или уровня B2 и кнопки' },
];
/** While on, everything is shown in Russian: «RU» in the menu. */
export const peekRussian = signal(false);

// Russian → [English, German]. tier 1 is the menu, tier 2 is buttons and headings.
const MENU = {
  Главная: ['Home', 'Startseite'], Сегодня: ['Today', 'Heute'], Учиться: ['Learn', 'Lernen'], Словарь: ['Words', 'Wörter'], Экзамены: ['Exams', 'Prüfungen'], Профиль: ['Profile', 'Profil'],
  Темы: ['Topics', 'Themen'], Упражнения: ['Exercises', 'Übungen'], Грамматика: ['Grammar', 'Grammatik'], Чтение: ['Reading', 'Lesen'], Аудирование: ['Listening', 'Hören'],
  Разговор: ['Speaking', 'Sprechen'], Диалоги: ['Dialogues', 'Dialoge'], Письмо: ['Writing', 'Schreiben'], 'История языка': ['History', 'Sprachgeschichte'], 'Мои ошибки': ['My mistakes', 'Meine Fehler'],
  Слова: ['Vocabulary', 'Wortschatz'], Подборки: ['Collections', 'Sammlungen'], Коллокации: ['Collocations', 'Kollokationen'], Выражения: ['Phrases', 'Ausdrücke'], Предлоги: ['Prepositions', 'Präpositionen'],
  'Глаголы с частицами': ['Phrasal verbs', 'Verben mit Partikeln'], 'Глаголы с приставками': ['Prefix verbs', 'Verben mit Vorsilben'], 'Похожие слова': ['Confusing words', 'Ähnliche Wörter'], 'С картинок': ['Pictures', 'Bilder'], 'Карта слов': ['Word map', 'Wortkarte'],
  Обзор: ['Overview', 'Übersicht'], Статистика: ['Statistics', 'Statistik'], Настройки: ['Settings', 'Einstellungen'], Оформление: ['Appearance', 'Aussehen'], 'Тест уровня': ['Level test', 'Einstufungstest'], Подписка: ['Subscription', 'Abo'], Гайд: ['Guide', 'Hilfe'], Источники: ['Sources', 'Quellen'], Ещё: ['More', 'Mehr'], Занятие: ['Lesson', 'Lektion'],
};
const WORDS = {
  Дальше: ['Next', 'Weiter'], Назад: ['Back', 'Zurück'], Проверить: ['Check', 'Prüfen'], Закончить: ['Finish', 'Beenden'], Готово: ['Done', 'Fertig'], Начать: ['Start', 'Start'], Повторить: ['Repeat', 'Wiederholen'], Сохранить: ['Save', 'Speichern'], Отмена: ['Cancel', 'Abbrechen'], Закрыть: ['Close', 'Schließen'],
  Слушать: ['Listen', 'Hören'], Ответить: ['Answer', 'Antworten'], Показать: ['Show', 'Zeigen'], 'Показать ответ': ['Show the answer', 'Antwort zeigen'], Пропустить: ['Skip', 'Überspringen'], 'Ещё раз': ['Again', 'Noch einmal'], Снова: ['Again', 'Nochmal'], Трудно: ['Hard', 'Schwer'], Хорошо: ['Good', 'Gut'], Легко: ['Easy', 'Leicht'], Удалить: ['Delete', 'Löschen'], Читать: ['Read', 'Lesen'], Подготовиться: ['Get ready', 'Vorbereiten'],
  'Начать занятие': ['Start the lesson', 'Lektion starten'], 'Продолжить занятие': ['Continue the lesson', 'Lektion fortsetzen'], 'Есть только 3 минуты': ['Only 3 minutes', 'Nur 3 Minuten'], 'Только повторение': ['Review only', 'Nur wiederholen'], 'Позаниматься ещё': ['Do some more', 'Mehr üben'], 'На главную': ['Home', 'Startseite'], 'Другое слово': ['Another word', 'Anderes Wort'], 'Все темы': ['All topics', 'Alle Themen'], 'Все задания': ['All tasks', 'Alle Aufgaben'], 'Все группы': ['All groups', 'Alle Gruppen'], 'Все диалоги': ['All dialogues', 'Alle Dialoge'], 'В мои слова': ['Add to my words', 'Zu meinen Wörtern'], 'В моих словах': ['In my words', 'In meinen Wörtern'],
  Продолжить: ['Continue', 'Fortsetzen'], 'Словарный запас': ['Vocabulary', 'Wortschatz'], Говорение: ['Speaking', 'Sprechen'],
};

/** 0 nothing, 1 the menu, 2 the menu, buttons and headings. */
export function stageOf(mode, level, words) {
  if (mode === 'mixed') return 1;
  if (mode === 'en') return 2;
  if (mode !== 'auto') return 0;
  return words >= 600 || LEVELS.indexOf(level) >= 3 ? 2 : words >= 150 || LEVELS.indexOf(level) >= 2 ? 1 : 0;
}
const stage = computed(() => {
  const s = settings.value;
  if (!s.immersion || s.immersion === 'ru' || (s.course && !['en', 'de'].includes(s.course))) return 0;
  let words = 0;
  if (s.immersion === 'auto') for (const it of progress.value.values()) if (it.status && it.status !== 'new') words += 1;
  return stageOf(s.immersion, s.level, words);
});
export const immersed = () => stage.value > 0;
/** { text, lang, title } of a label; the same Russian text when there is nothing to change. */
export function label(ru) {
  if (typeof ru !== 'string' || !stage.value || peekRussian.value) return { text: ru };
  const pair = MENU[ru] ?? (stage.value > 1 ? WORDS[ru] : null);
  if (!pair) return { text: ru };
  const de = settings.value.course === 'de';
  return { text: pair[de ? 1 : 0], lang: de ? 'de' : 'en', title: ru };
}
