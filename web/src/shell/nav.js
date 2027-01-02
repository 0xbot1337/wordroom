// Navigation (DESIGN.md §5): five hubs, the same on every layout and screen. The sections of a hub are shown in
// the side rail under it, or as a bar on top of the page (SectionNav). The German course has the same hubs.
import {
  House, Dumbbell, BookOpen, BookOpenText, Waypoints, Blocks, Image, Gauge, CircleUser, Settings, ChartColumn, ScrollText, Ear,
  CalendarCheck, Combine, Landmark, BookText, MessagesSquare, Compass, FolderOpen, GraduationCap, Ticket, Link2, Target, Palette, Shapes, Layers, PenLine, Scale,
} from 'lucide-preact';

/** Every section: path, icon and one line about it for the hub pages and the guide. `match`: other addresses of the section. */
const SECTION = {
  themes: { path: '/themes', label: 'Темы', icon: Layers, text: 'Слова, грамматика, текст, диалог и письмо вокруг одной ситуации' },
  practice: { path: '/practice', label: 'Упражнения', icon: Dumbbell, text: 'Карточки, выбор ответа, написание слов и предложения' },
  grammar: { path: '/grammar', label: 'Грамматика', icon: BookText, text: 'Короткие шаги от A1 до C2 и все уроки по темам' },
  reading: { path: '/reading', label: 'Чтение', icon: BookOpenText, text: 'Тексты с вопросами и твой собственный текст' },
  listening: { path: '/listening', label: 'Аудирование', icon: Ear, text: 'Слова и фразы на слух, диктант' },
  speaking: { path: '/speaking', label: 'Разговор', icon: MessagesSquare, match: ['/speaking', '/dialogs', '/shadow'], text: 'Свободные диалоги, повтор за диктором, темы и фразы' },
  writing: { path: '/writing', label: 'Письмо', icon: PenLine, text: 'Задания по уровням с разбором ошибок и «Сказать иначе»' },
  history: { path: '/history', label: 'История языка', icon: Landmark, text: 'Как появился английский и откуда взялись слова' },
  coach: { path: '/coach', label: 'Мои ошибки', icon: Target, match: ['/coach', '/weak'], text: 'Слабые слова и темы, в которых были ошибки' },
  library: { path: '/library', label: 'Слова', icon: BookOpen, match: ['/library', '/word'], text: 'Поиск, уровни, избранное и свои слова' },
  folders: { path: '/folders', label: 'Подборки', icon: FolderOpen, text: 'Списки слов по темам, свои и чужие' },
  confusing: { path: '/confusing', label: 'Похожие слова', icon: Scale, text: 'Borrow и lend, say и tell: в чём разница' },
  collocations: { path: '/collocations', label: 'Коллокации', icon: Combine, text: 'Какие слова ставят вместе' },
  prepositions: { path: '/prepositions', label: 'Предлоги', icon: Link2, text: 'Слова, за которыми идёт свой предлог' },
  phrasal: { path: '/phrasal', label: 'Фразовые глаголы', icon: Blocks, text: 'Глагол с частицей и новым значением' },
  images: { path: '/images', label: 'С картинок', icon: Image, text: 'Слова по иллюстрациям, без перевода' },
  map: { path: '/map', label: 'Карта слов', icon: Waypoints, text: 'Как слова связаны между собой' },
  account: { path: '/account', label: 'Обзор', icon: CircleUser, text: 'Серия дней, слова и достижения' },
  stats: { path: '/stats', label: 'Статистика', icon: ChartColumn, match: ['/stats', '/report'], text: 'Повторения по дням, память и уровни' },
  settings: { path: '/settings', label: 'Настройки', icon: Settings, exact: true, match: ['/settings', '/settings/offline'], text: 'Слова в день, озвучка, переводы и данные' },
  look: { path: '/settings/look', label: 'Оформление', icon: Palette, text: 'Стиль, цвет, тема и расположение меню' },
  placement: { path: '/placement', label: 'Тест уровня', icon: Gauge, text: 'Узнать уровень и размер словаря' },
  plus: { path: '/plus', label: 'Подписка', icon: Ticket, text: 'Срок, промокод и оплата' },
  guide: { path: '/guide', label: 'Гайд', icon: Compass, text: 'Все функции сайта и где их найти' },
  sources: { path: '/sources', label: 'Источники', icon: ScrollText, text: 'Откуда взяты слова, тексты и картинки' },
};
for (const [name, item] of Object.entries(SECTION)) item.name = name;
export { SECTION };

const pick = (...names) => names.map((n) => SECTION[n]);
const de = (name, id, label, text) => ({ ...SECTION[name], path: `/de/${id}`, match: undefined, name: `de-${id}`, ...(label && { label }), ...(text && { text }) });

const profileItems = (stats, test) => [SECTION.account, stats, SECTION.settings, SECTION.look, test, SECTION.plus, SECTION.guide, SECTION.sources];
const PROFILE_PATHS = ['/partner', '/groups', '/admin', '/reset', '/verify', '/onboarding'];

/** The five hubs. `path`: where the menu item leads. `match`: pages of the hub that are not in `items`. */
export const HUBS = [
  { id: 'today', path: '/', label: 'Сегодня', icon: House, name: 'today', match: ['/learn', '/review', '/path', '/quick', '/plan'], items: [] },
  { id: 'study', path: '/study', label: 'Учиться', icon: Shapes, name: 'study', items: pick('themes', 'practice', 'grammar', 'reading', 'listening', 'speaking', 'writing', 'history', 'coach') },
  { id: 'words', path: '/library', label: 'Словарь', icon: BookOpen, name: 'library', items: pick('library', 'folders', 'confusing', 'collocations', 'prepositions', 'phrasal', 'images', 'map') },
  { id: 'exams', path: '/exams', label: 'Экзамены', icon: GraduationCap, name: 'exams', items: [] },
  { id: 'profile', path: '/account', label: 'Профиль', icon: CircleUser, name: 'account', match: PROFILE_PATHS, items: profileItems(SECTION.stats, SECTION.placement) },
];

export const GERMAN_HUBS = [
  { ...HUBS[0], path: '/de', name: 'german', match: ['/de/learn'] },
  {
    ...HUBS[1],
    items: [de('themes', 'themes'), de('practice', 'practice'), de('grammar', 'grammar', null, 'Артикли, множественное число и правила'), de('reading', 'read'), de('listening', 'listen'), de('writing', 'writing', null, 'Задания по уровням с разбором частых ошибок'), de('speaking', 'dialog', 'Диалоги', 'Реплики по ролям с проверкой'), de('history', 'history'), de('coach', 'coach', null, 'Слова, в которых были неверные ответы')],
  },
  {
    ...HUBS[2],
    path: '/de/dictionary',
    name: 'de-dictionary',
    items: [de('library', 'dictionary'), de('confusing', 'near', null, 'Wissen и kennen, als и wenn: в чём разница'), de('collocations', 'phrases', 'Выражения', 'Готовые фразы с примерами'), { ...SECTION.folders, path: '/folders?course=de', match: ['/folders'] },
      de('prepositions', 'prepositions', null, 'Глаголы со своим предлогом и падежом'), de('phrasal', 'verbs', 'С приставками', 'Глаголы, у которых приставка отделяется'), de('images', 'images'), de('map', 'map')],
  },
  { ...HUBS[3], path: '/de/exams', name: 'de-exams' },
  { ...HUBS[4], items: profileItems(de('stats', 'stats'), de('placement', 'test')) },
];

/** The menu of a course that is being made: the sections of the English one, on its own pages. */
const soonMenus = new Map();
export function soonHubs(lang) {
  if (!soonMenus.has(lang)) {
    const own = (item, id, name = item.name) => ({ ...item, path: `/c/${lang}/${id}`, match: undefined, name });
    const all = (hub) => ({ ...hub, path: `/c/${lang}/${hub.items[0].name}`, items: hub.items.map((i) => own(i, i.name)) });
    const [today, study, words, exams, profile] = HUBS;
    soonMenus.set(lang, [
      { ...today, path: `/c/${lang}`, name: 'language', match: [`/c/${lang}/learn`] },
      { ...all(study), path: '/study' },
      all(words),
      { ...exams, path: `/c/${lang}/exams` },
      { ...profile, items: profileItems(own(SECTION.stats, 'stats'), own(SECTION.placement, 'test')) },
    ]);
  }
  return soonMenus.get(lang);
}

/** The long menu of the earlier version: every section in three groups, always open. */
const LESSON = { label: 'Занятие дня', icon: CalendarCheck };
export function longMenu(hubs) {
  const hub = (id) => hubs.find((h) => h.id === id);
  const today = hub('today');
  const learn = today.path === '/' ? '/learn' : `${today.path}/learn`;
  return [
    { id: 'study', label: 'Учёба', items: [{ ...today, match: ['/path', '/plan'] }, { ...LESSON, name: 'learn', path: learn, match: learn === '/learn' ? ['/learn', '/review'] : [learn] }, ...hub('study').items, hub('exams')] },
    { id: 'words', label: 'Материалы', items: hub('words').items },
    { id: 'profile', label: 'Приложение', items: hub('profile').items },
  ];
}

const under = (path, prefix) => path === prefix || path.startsWith(`${prefix}/`);

/** Is a section open at this path? */
export function itemActive(item, path) {
  const prefixes = item.items ? [item.path, ...(item.match ?? [])] : item.match ?? [item.path];
  return prefixes.some((p) => (item.exact || p === '/' || p === '/de' || /^\/c\/[a-z]+$/.test(p) ? path === p : under(path, p)));
}

/** Is a hub open: its own page, one of its sections, or another page that belongs to it. */
export function hubActive(hub, path) {
  return path === hub.path || (hub.id !== 'today' && under(path, hub.path))
    || (hub.match ?? []).some((p) => under(path, p)) || hub.items.some((i) => itemActive(i, path));
}

export const hubOf = (path, hubs = HUBS) => hubs.find((h) => hubActive(h, path)) ?? null;
