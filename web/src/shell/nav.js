// Navigation items (DESIGN.md §5).
import {
  House, GraduationCap, Dumbbell, BookOpen, Waypoints, Blocks, Image, Gauge,
  CircleUser, Settings, ChartColumn, ScrollText, Ear, Ellipsis,
} from 'lucide-preact';

/** Rail, top group. `name` = route name used for preloading. */
export const MAIN_NAV = [
  { path: '/', label: 'Сегодня', icon: House, name: 'today' },
  { path: '/learn', label: 'Учить', icon: GraduationCap, name: 'learn', match: ['/learn', '/review'] },
  { path: '/practice', label: 'Упражнения', icon: Dumbbell, name: 'practice', match: ['/practice', '/listening'] },
  { path: '/library', label: 'Словарь', icon: BookOpen, name: 'library', match: ['/library', '/word'] },
  { path: '/map', label: 'Карта слов', icon: Waypoints, name: 'map' },
  { path: '/phrasal', label: 'Фразовые глаголы', icon: Blocks, name: 'phrasal' },
  { path: '/images', label: 'С картинок', icon: Image, name: 'images' },
  { path: '/placement', label: 'Тест уровня', icon: Gauge, name: 'placement' },
];

/** Rail, bottom group. */
export const BOTTOM_NAV = [
  { path: '/account', label: 'Профиль', icon: CircleUser, name: 'account' },
  { path: '/settings', label: 'Настройки', icon: Settings, name: 'settings' },
];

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
  { path: '/listening', label: 'Аудирование', icon: Ear, name: 'listening' },
  MAIN_NAV[5],
  MAIN_NAV[6],
  MAIN_NAV[7],
  { path: '/stats', label: 'Статистика', icon: ChartColumn, name: 'stats' },
  ...BOTTOM_NAV,
  { path: '/sources', label: 'Источники', icon: ScrollText, name: 'sources' },
];

/** Is a nav item active for the current path? */
export function itemActive(item, path) {
  const prefixes = item.match ?? [item.path];
  if (item.path === '/') return path === '/';
  return prefixes.some((p) => path === p || path.startsWith(`${p}/`));
}
