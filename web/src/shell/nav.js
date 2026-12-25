// Navigation items (DESIGN.md §5, spec/v3-plan.md §3).
import {
  House, CalendarCheck, Dumbbell, BookOpen, Waypoints, Blocks, Image, Gauge,
  CircleUser, Settings, ChartColumn, ScrollText, Ear, Ellipsis, Combine, BookText,
  MessagesSquare, Compass, FolderOpen, GraduationCap, Ticket, Link2, Target,
} from 'lucide-preact';

/** Rail, top group. `name` = route name used for preloading. `section` = rail group heading. */
export const MAIN_NAV = [
  { path: '/', label: 'Сегодня', icon: House, name: 'today', section: 'study' },
  { path: '/learn', label: 'Занятие дня', short: 'Занятие', icon: CalendarCheck, name: 'learn', match: ['/learn', '/review'], section: 'study' },
  { path: '/practice', label: 'Упражнения', icon: Dumbbell, name: 'practice', section: 'study' },
  { path: '/library', label: 'Словарь', icon: BookOpen, name: 'library', match: ['/library', '/word'], section: 'material' },
  { path: '/map', label: 'Карта слов', short: 'Карта', icon: Waypoints, name: 'map', section: 'tools' },
  { path: '/phrasal', label: 'Фразовые глаголы', short: 'Фразовые', icon: Blocks, name: 'phrasal', section: 'material' },
  { path: '/images', label: 'С картинок', icon: Image, name: 'images', section: 'material' },
  { path: '/placement', label: 'Тест уровня', icon: Gauge, name: 'placement', section: 'tools' },
  { path: '/collocations', label: 'Коллокации', icon: Combine, name: 'collocations', section: 'material' },
  { path: '/prepositions', label: 'Слова с предлогами', short: 'Предлоги', icon: Link2, name: 'prepositions', section: 'material' },
  { path: '/grammar', label: 'Грамматика', icon: BookText, name: 'grammar', section: 'material' },
  { path: '/speaking', label: 'Разговор', icon: MessagesSquare, name: 'speaking', section: 'material' },
];

const BY_NAME = Object.fromEntries(MAIN_NAV.map((item) => [item.name, item]));

const FOLDERS={path:'/folders',label:'Подборки',icon:FolderOpen,name:'folders',section:'material'};
const READING = {path:'/reading',label:'Чтение',icon:BookOpen,name:'reading',section:'study'};
const EXAMS = { path: '/exams', label: 'Экзамены', icon: GraduationCap, name: 'exams', section: 'study' };
export const LISTENING = { path: '/listening', label: 'Аудирование', icon: Ear, name: 'listening', section: 'study' };
const COACH = { path: '/coach', label: 'Мои тренировки', short: 'Тренировки', icon: Target, name: 'coach', section: 'study' };
const STATS = { path: '/stats', label: 'Статистика', icon: ChartColumn, name: 'stats' };
const GUIDE = { path: '/guide', label: 'Гайд', icon: Compass, name: 'guide' };
const SOURCES = { path: '/sources', label: 'Источники и лицензии', icon: ScrollText, name: 'sources' };
const ACCOUNT = { path: '/account', label: 'Профиль', icon: CircleUser, name: 'account' };
const PLUS = { path: '/plus', label: 'Подписка', icon: Ticket, name: 'plus' };
const SETTINGS = { path: '/settings', label: 'Настройки', icon: Settings, name: 'settings' };

/** Rail group headings (shown on wide rails only). */
export const NAV_SECTIONS = { study: 'Учёба', material: 'Материалы', tools: 'Инструменты' };

/** Rail, top group, in display order. */
export const RAIL_NAV = [
  BY_NAME.today, BY_NAME.learn, BY_NAME.practice, COACH, READING, LISTENING, EXAMS,
  BY_NAME.library, FOLDERS, BY_NAME.collocations, BY_NAME.prepositions, BY_NAME.phrasal, BY_NAME.grammar, BY_NAME.speaking, BY_NAME.images,
  BY_NAME.map, BY_NAME.placement,
];

/** Rail, bottom group. Sources stay reachable on every layout (licence attribution). */
export const BOTTOM_NAV = [STATS, GUIDE, ACCOUNT, PLUS, SETTINGS, SOURCES];

/** Phone tab bar: four links + «Ещё». */
export const TAB_NAV = [
  BY_NAME.today,
  { ...BY_NAME.learn, label: 'Занятие' },
  BY_NAME.library,
  BY_NAME.grammar,
];

export const MORE_ICON = Ellipsis;

/** Phone «Ещё» sheet: everything not in the tab bar. */
export const MORE_NAV = [
  BY_NAME.practice, COACH,
  READING, LISTENING, EXAMS, FOLDERS,
  BY_NAME.collocations,
  BY_NAME.prepositions,
  BY_NAME.phrasal,
  BY_NAME.speaking,
  BY_NAME.images,
  BY_NAME.map,
  BY_NAME.placement,
  STATS,
  GUIDE,
  ACCOUNT,
  PLUS,
  SETTINGS,
  SOURCES,
];

/** Heading of the trailing group of items without a section (stats, guide, profile…). */
export const OTHER_SECTION_LABEL = 'Приложение';

/** Groups consecutive items by `section`: [{ key, label, items }]. Items without a section share one group. */
export function groupBySection(items, otherLabel = null) {
  const groups = [];
  for (const item of items) {
    const key = item.section ?? '';
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(item);
    else groups.push({ key, label: key ? NAV_SECTIONS[key] : otherLabel, items: [item] });
  }
  return groups;
}

/** Is a nav item active for the current path? */
export function itemActive(item, path) {
  const prefixes = item.match ?? [item.path];
  if (item.path === '/'||item.path==='/de') return path === item.path;
  return prefixes.some((p) => path === p || path.startsWith(`${p}/`));
}
