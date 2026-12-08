// Navigation items (DESIGN.md §5).
import {
  House, GraduationCap, Dumbbell, BookOpen, Waypoints, Blocks, Image, Gauge,
  CircleUser, Settings, ChartColumn, ScrollText, Ear, Ellipsis,
} from 'lucide-preact';

/** Rail, top group. `name` = route name used for preloading. */
export const MAIN_NAV = [
  { path: '/', label: 'Сегодня', icon: House, name: 'today' },
  { path: '/learn', label: 'Учить', icon: GraduationCap, name: 'learn', match: ['/learn', '/review'] },
  { path: '/practice', label: 'Упражнения', icon: Dumbbell, name: 'practice' },
  { path: '/library', label: 'Словарь', icon: BookOpen, name: 'library', match: ['/library', '/word'] },
  { path: '/map', label: 'Карта слов', icon: Waypoints, name: 'map' },
  { path: '/phrasal', label: 'Фразовые глаголы', icon: Blocks, name: 'phrasal' },
  { path: '/images', label: 'С картинок', icon: Image, name: 'images' },
  { path: '/placement', label: 'Тест уровня', icon: Gauge, name: 'placement' },
];

const LISTENING = { path: '/listening', label: 'Аудирование', icon: Ear, name: 'listening' };
const STATS = { path: '/stats', label: 'Статистика', icon: ChartColumn, name: 'stats' };
const SOURCES = { path: '/sources', label: 'Источники и лицензии', icon: ScrollText, name: 'sources' };
const ACCOUNT = { path: '/account', label: 'Профиль', icon: CircleUser, name: 'account' };
const SETTINGS = { path: '/settings', label: 'Настройки', icon: Settings, name: 'settings' };

/** Rail, top group: the main sections plus Аудирование next to Упражнения. */
export const RAIL_NAV = [...MAIN_NAV.slice(0, 3), LISTENING, ...MAIN_NAV.slice(3)];

/** Rail, bottom group. Sources stay reachable on every layout (licence attribution). */
export const BOTTOM_NAV = [STATS, ACCOUNT, SETTINGS, SOURCES];

/** Phone tab bar: four links + «Ещё». */
export const TAB_NAV = [
  MAIN_NAV[0],
  MAIN_NAV[1],
  MAIN_NAV[3],
  { ...MAIN_NAV[4], label: 'Карта' },
];

export const MORE_ICON = Ellipsis;

/** Phone «Ещё» sheet: everything not in the tab bar. */
export const MORE_NAV = [
  MAIN_NAV[2],
  LISTENING,
  MAIN_NAV[5],
  MAIN_NAV[6],
  MAIN_NAV[7],
  STATS,
  ACCOUNT,
  SETTINGS,
  SOURCES,
];

/** Is a nav item active for the current path? */
export function itemActive(item, path) {
  const prefixes = item.match ?? [item.path];
  if (item.path === '/') return path === '/';
  return prefixes.some((p) => path === p || path.startsWith(`${p}/`));
}
