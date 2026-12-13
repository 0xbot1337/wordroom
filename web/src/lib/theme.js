// Theme switching and token overrides.
// theme 'system' removes data-theme (CSS follows prefers-color-scheme); 'light'/'dark' pin it.
// The choice is mirrored to localStorage 'wr-theme' so index.html can apply it before first paint.

const META_COLORS = { light: '#F4F6F9', dark: '#0C1322' };
const MIRROR_KEY = 'wr-theme';

export function resolvedTheme(theme) {
  if (theme === 'light-pop' || theme === 'dark-pop') return theme.split('-')[0];
  if (theme === 'light' || theme === 'dark') return theme;
  if (typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
  return 'light';
}

export function applyTheme(theme = 'system') {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'light-pop' || theme === 'dark-pop') {
    root.dataset.palette = theme;
    theme = resolvedTheme(theme);
  } else delete root.dataset.palette;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else delete root.dataset.theme;
  try { localStorage.setItem(MIRROR_KEY, root.dataset.palette || theme); } catch { /* storage blocked */ }
  updateThemeColor();
}

export function updateThemeColor() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
  meta.setAttribute('content', bg || META_COLORS[resolvedTheme(root.dataset.theme)]);
}

let watching = false;
/** Keeps <meta theme-color> right when the system theme flips. */
export function watchSystemTheme() {
  if (watching || typeof matchMedia !== 'function') return;
  watching = true;
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => updateThemeColor());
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
