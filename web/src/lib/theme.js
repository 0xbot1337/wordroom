// The look of the page: attributes on <html> that the token stylesheets react to (styles/tokens.css, styles/looks.css).
// data-theme is always 'light' or 'dark'; «Как в системе» is resolved here and follows the system while the site is open.
// The choice is mirrored to localStorage 'wr-look' so theme-boot.js can apply it before the first paint.
import { lookOf, modeOf } from './looks.js';

const META_COLORS = { light: '#F4F6F9', dark: '#0C1322' };
const MIRROR_KEY = 'wr-look';
const systemDark = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;

/** The theme of the app around the site (Telegram): there «Авто» follows it, not the device. */
let around = null;

/** 'light' | 'dark' for a mode of the settings. */
export const resolvedTheme = (mode) => (mode === 'light' || mode === 'dark' ? mode : around ?? (systemDark() ? 'dark' : 'light'));

let mode = 'system';

function follow() {
  if (mode !== 'system' || typeof document === 'undefined') return;
  document.documentElement.dataset.theme = resolvedTheme(mode);
  updateThemeColor();
}

export function setThemeAround(theme) {
  around = theme;
  follow();
}

/** Applies the look of a settings object (settings.look and settings.theme). */
export function applyLook(settings) {
  if (typeof document === 'undefined') return;
  const look = lookOf(settings);
  mode = modeOf(settings);
  Object.assign(document.documentElement.dataset, look, { theme: resolvedTheme(mode) });
  try { localStorage.setItem(MIRROR_KEY, JSON.stringify({ ...look, theme: mode })); localStorage.removeItem('wr-theme'); } catch { /* storage blocked */ }
  updateThemeColor();
}

export function updateThemeColor() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
  meta.setAttribute('content', bg.startsWith('#') ? bg : META_COLORS[root.dataset.theme] ?? META_COLORS.light);
}

let watching = false;
/** Follows the system theme while the mode is «Как в системе». */
export function watchSystemTheme() {
  if (watching || typeof matchMedia !== 'function') return;
  watching = true;
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', follow);
}

/**
 * Overrides colour tokens from outside (Telegram themeParams). Pass null values to clear.
 * setTokenOverrides({ '--bg': '#fff', '--accent': '#2481cc' })
 */
export function setTokenOverrides(map) {
  if (typeof document === 'undefined') return;
  const style = document.documentElement.style;
  for (const [name, value] of Object.entries(map)) {
    if (value) style.setProperty(name, value);
    else style.removeProperty(name);
  }
  updateThemeColor();
}
