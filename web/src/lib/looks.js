// Looks of the site: what the learner can choose on /settings/look. The values are attributes on <html>
// (data-style, data-color, data-layout, data-size, data-width, data-motion); the CSS is in styles/looks.css.
// The style and the layout 'v2' («Wordroom 2.0») have their code and CSS in src/say, loaded on demand (say/state.js).
// settings.look = { style, color, layout, size, width, motion }; the light or dark mode is settings.theme.

export const STYLES = {
  classic: { label: 'Кабинет', text: 'Ровные карточки и тонкие линии' },
  v2: { label: 'Wordroom 2.0', text: 'Своя главная: стеклянные панели и фотографии разделов' },
  premium: { label: 'Премиум', text: 'Много воздуха, крупные заголовки, плавные движения' },
  graphite: { label: 'Графит', text: 'Строгий серый, плотная сетка, токены OpenUI' },
  paper: { label: 'Бумага', text: 'Тёплый лист и книжные заголовки' },
  notebook: { label: 'Тетрадь', text: 'Лист в клетку, в тёмной теме школьная доска' },
  poster: { label: 'Плакат', text: 'Толстые контуры и резкие тени' },
  glass: { label: 'Стекло', text: 'Полупрозрачные панели на цветной дымке' },
  soft: { label: 'Мягкий', text: 'Круглые формы и мягкий объём' },
};

export const COLORS = {
  blue: { label: 'Синий' },
  sky: { label: 'Лазурь' },
  emerald: { label: 'Изумруд' },
  aurora: { label: 'Аврора' },
  lilac: { label: 'Сирень' },
  rose: { label: 'Роза' },
  sunset: { label: 'Закат' },
  amber: { label: 'Янтарь' },
  mono: { label: 'Монохром' },
};

export const LAYOUTS = {
  side: { label: 'Меню сбоку', text: 'Разделы открыты списком' },
  slim: { label: 'Узкое меню', text: 'Значки с подписями' },
  top: { label: 'Меню сверху', text: 'Одна строка над страницей' },
  old: { label: 'Старое меню', text: 'Все разделы одним длинным списком' },
  dock: { label: 'Док снизу', text: 'Плавающая панель, как на телефоне' },
  v2: { label: 'Шапка 2.0', text: 'Таймер, музыка и ссылки над страницей' },
};

export const SIZES = { s: { label: 'Мельче' }, m: { label: 'Обычный' }, l: { label: 'Крупнее' } };
export const WIDTHS = { normal: { label: 'Обычная' }, wide: { label: 'Широкая' } };
export const MOTIONS = { on: { label: 'Включена' }, off: { label: 'Выключена' } };

export const DEFAULT_LOOK = { style: 'classic', color: 'blue', layout: 'side', size: 'm', width: 'normal', motion: 'on' };
const CHOICES = { style: STYLES, color: COLORS, layout: LAYOUTS, size: SIZES, width: WIDTHS, motion: MOTIONS };

/** Ready-made combinations. `theme` only where the look needs its mode. */
export const PRESETS = [
  { id: 'cabinet', label: 'Кабинет', style: 'classic', color: 'blue', layout: 'side' },
  { id: 'v2', label: 'Wordroom 2.0', style: 'v2', color: 'sky', layout: 'v2' },
  { id: 'old', label: 'Старое оформление', style: 'classic', color: 'blue', layout: 'old' },
  { id: 'premium', label: 'Премиум', style: 'premium', color: 'sky', layout: 'top' },
  { id: 'graphite', label: 'Графит', style: 'graphite', color: 'mono', layout: 'slim' },
  { id: 'paper', label: 'Книжный', style: 'paper', color: 'sunset', layout: 'side' },
  { id: 'notebook', label: 'Тетрадь', style: 'notebook', color: 'blue', layout: 'side', theme: 'light' },
  { id: 'board', label: 'Школьная доска', style: 'notebook', color: 'emerald', layout: 'slim', theme: 'dark' },
  { id: 'poster', label: 'Плакат', style: 'poster', color: 'amber', layout: 'top', theme: 'light' },
  { id: 'glass', label: 'Стекло', style: 'glass', color: 'lilac', layout: 'dock' },
  { id: 'aurora', label: 'Северное сияние', style: 'glass', color: 'aurora', layout: 'slim', theme: 'dark' },
  { id: 'soft', label: 'Зефир', style: 'soft', color: 'rose', layout: 'dock' },
];

/** The two bright themes of the earlier version are a colour and a mode now. */
const OLD_THEMES = { 'light-pop': { theme: 'light', color: 'lilac' }, 'dark-pop': { theme: 'dark', color: 'aurora' } };

/** Mode chosen in the settings: 'system' | 'light' | 'dark'. */
export const modeOf = (settings) => {
  const theme = OLD_THEMES[settings?.theme]?.theme ?? settings?.theme;
  return theme === 'light' || theme === 'dark' ? theme : 'system';
};

/** The full look of a settings object: unknown or missing values become the default ones. */
export function lookOf(settings) {
  const own = settings?.look && typeof settings.look === 'object' ? settings.look : {};
  const base = { ...DEFAULT_LOOK, ...(OLD_THEMES[settings?.theme] && { color: OLD_THEMES[settings.theme].color }) };
  return Object.fromEntries(Object.entries(CHOICES).map(([key, options]) => [key, Object.hasOwn(options, own[key] ?? '') ? own[key] : base[key]]));
}

export const isDefaultLook = (look) => ['style', 'color'].every((k) => look[k] === DEFAULT_LOOK[k]);
export const lookName = (look) => `${STYLES[look.style].label}, ${COLORS[look.color].label.toLowerCase()}`;
/** The mode the learner chose, also while a ready-made look with a mode of its own is on (look.ownTheme). */
export const ownMode = (settings) => (['system', 'light', 'dark'].includes(settings?.look?.ownTheme) ? settings.look.ownTheme : modeOf(settings));

/** What to save for a ready-made look: its mode only for the time it is on. */
export function withPreset(settings, { style, color, layout, theme }) {
  const own = ownMode(settings);
  return { look: { ...lookOf(settings), style, color, layout, ...(theme && { ownTheme: own }) }, theme: theme ?? own };
}

/** Is this ready-made combination on now? */
export const presetOn = (preset, look) => ['style', 'color', 'layout'].every((k) => preset[k] === look[k]);
