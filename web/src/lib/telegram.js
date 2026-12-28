// Telegram Mini App integration (ARCHITECTURE §7). The SDK script is loaded only when the URL
// says we are inside Telegram (tgWebAppData / tgWebAppVersion in the hash, or ?tg=1).
// main.jsx awaits initTelegram() before starting the router, because the SDK reads its launch
// parameters from location.hash.
import { signal } from '@preact/signals';
import { setThemeAround, setTokenOverrides } from './theme.js';
import { isDefaultLook, lookOf, modeOf } from './looks.js';
import { loginTelegram, signInSync } from './auth.js';
import { isSignedIn, settings } from './store.js';

const SDK_URL = 'https://telegram.org/js/telegram-web-app.js';

/** True when running inside Telegram with valid initData. */
export const isTelegram = signal(false);

const LAUNCH_FLAG = 'wr-telegram';
const SDK_PARAMS = '__telegram__initParams';

function sessionGet(key) {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(key); } catch { return null; }
}

/**
 * True when this tab was launched from Telegram. The router replaces the #tgWebAppData launch
 * hash, so a reload inside Telegram also checks the SDK's sessionStorage copy and our own flag.
 */
export function isTelegramUrl(loc = typeof window !== 'undefined' ? window.location : null) {
  if (!loc) return false;
  const hash = loc.hash || '';
  const search = (loc.search || '').replace(/^\?/, '');
  if (/tgWebAppData|tgWebAppVersion/.test(hash) || /tgWebApp/.test(search) || /(^|&)tg=1(&|$)/.test(search)) return true;
  return Boolean(sessionGet(LAUNCH_FLAG) || sessionGet(SDK_PARAMS));
}

export const webApp = () => (typeof window !== 'undefined' ? window.Telegram?.WebApp ?? null : null);

function loadScript(src, timeout = 6000) {
  return new Promise((resolve, reject) => {
    if (webApp()) return resolve();
    const el = document.createElement('script');
    el.src = src;
    el.async = true;
    const timer = setTimeout(() => reject(new Error('Telegram SDK timeout')), timeout);
    el.onload = () => { clearTimeout(timer); resolve(); };
    el.onerror = () => { clearTimeout(timer); reject(new Error('Telegram SDK failed to load')); };
    document.head.appendChild(el);
  });
}

// ---------------------------------------------------------------- theme (DESIGN.md §2)
function parseHex(c) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c || '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, (x) => x + x) : m[1];
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
}

function luminance([r, g, b]) {
  const f = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** WCAG contrast ratio of two hex colours, or 0 when either cannot be parsed. */
export function contrast(a, b) {
  const x = parseHex(a);
  const y = parseHex(b);
  if (!x || !y) return 0;
  const [hi, lo] = [luminance(x), luminance(y)].sort((m, n) => n - m);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Pure: Telegram themeParams → our token overrides (null = keep ours).
 * Cards stay lighter than the page: --bg from secondary_bg_color, --surface from section_bg_color
 * (or bg_color). Secondary text only when it keeps ≥ 4.5:1 on both. Wells, lines and the soft
 * accent are derived from the overridden colours so chips and selected states stay visible.
 */
export function telegramTokens(p = {}) {
  const surface = p.section_bg_color || p.bg_color || null;
  const bg = p.secondary_bg_color || p.bg_color || null;
  const ink = p.text_color || null;
  const readable = (c) => c && (!bg || contrast(c, bg) >= 4.5) && (!surface || contrast(c, surface) >= 4.5);
  const ink2 = [p.subtitle_text_color, p.hint_color].find(readable) || null;
  const accent = p.button_color || null;
  const accentInk = accent && p.button_text_color && contrast(accent, p.button_text_color) >= 3 ? p.button_text_color : null;
  const mixInk = ink ? 'var(--ink)' : 'currentColor';
  return {
    '--bg': bg,
    '--surface': surface,
    '--ink': ink,
    '--ink-2': ink2,
    '--accent': accentInk ? accent : null,
    '--accent-ink': accentInk,
    '--surface-2': surface ? `color-mix(in srgb, var(--surface) 92%, ${mixInk})` : null,
    '--line': surface ? `color-mix(in srgb, var(--surface) 82%, ${mixInk})` : null,
    '--accent-soft': surface && accentInk ? 'color-mix(in srgb, var(--accent) 15%, var(--surface))' : null,
  };
}

/** Maps Telegram themeParams onto our colour tokens (DESIGN.md §2). */
export function applyTelegramTheme(wa = webApp()) {
  if (!wa) return;
  setThemeAround(wa.colorScheme === 'dark' ? 'dark' : 'light'); // «Авто» of every look
  if (modeOf(settings.value) !== 'system' || !isDefaultLook(lookOf(settings.value))) return;
  setTokenOverrides(telegramTokens(wa.themeParams || {}));
}

let backHandler = null;
let signIn = null;

/** Resolves when the automatic Telegram sign-in and its first sync have finished (or failed). */
export const telegramSignIn = () => signIn ?? Promise.resolve();

/**
 * Loads the SDK and activates the Mini App mode. Resolves true when active.
 * onBack: called when the Telegram Back button is pressed.
 */
export async function initTelegram({ onBack } = {}) {
  if (!isTelegramUrl()) return false;
  try {
    await loadScript(SDK_URL);
  } catch (err) {
    console.warn('[wordroom] Telegram SDK unavailable', err);
    return false;
  }
  const wa = webApp();
  if (!wa?.initData) return false;
  isTelegram.value = true;
  document.documentElement.dataset.telegram = '';
  try { wa.ready(); wa.expand(); } catch { /* old clients */ }
  applyTelegramTheme(wa);
  wa.onEvent?.('themeChanged', () => applyTelegramTheme(wa));
  if (onBack) {
    backHandler = onBack;
    wa.BackButton?.onClick(() => backHandler?.());
  }
  try { sessionStorage.setItem(LAUNCH_FLAG, '1'); } catch { /* private mode */ }
  if (!isSignedIn.value) {
    signIn = loginTelegram(wa.initData)
      .then(() => signInSync())
      .catch((err) => console.warn('[wordroom] Telegram sign-in failed', err?.message ?? err));
  }
  return true;
}

/** Shows/hides the Telegram Back button (call on every route change). */
export function setTelegramBack(visible) {
  const bb = webApp()?.BackButton;
  if (!isTelegram.value || !bb) return;
  if (visible) bb.show(); else bb.hide();
}

/**
 * Haptic feedback inside Telegram (no-op elsewhere).
 * type: 'success' | 'error' | 'warning' | 'light' | 'medium' | 'heavy' | 'select'
 */
export function haptic(type = 'light') {
  const h = isTelegram.value ? webApp()?.HapticFeedback : null;
  if (!h) return;
  try {
    if (type === 'success' || type === 'error' || type === 'warning') h.notificationOccurred(type);
    else if (type === 'select') h.selectionChanged();
    else h.impactOccurred(type);
  } catch { /* unsupported */ }
}
