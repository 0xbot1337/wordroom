// Telegram Mini App integration (ARCHITECTURE §7). The SDK script is loaded only when the URL
// says we are inside Telegram (tgWebAppData / tgWebAppVersion in the hash, or ?tg=1).
// main.jsx awaits initTelegram() before starting the router, because the SDK reads its launch
// parameters from location.hash.
import { signal } from '@preact/signals';
import { setTokenOverrides } from './theme.js';
import { loginTelegram } from './auth.js';
import { isSignedIn } from './store.js';

const SDK_URL = 'https://telegram.org/js/telegram-web-app.js';

/** True when running inside Telegram with valid initData. */
export const isTelegram = signal(false);

export function isTelegramUrl(loc = typeof window !== 'undefined' ? window.location : null) {
  if (!loc) return false;
  const hash = loc.hash || '';
  const search = (loc.search || '').replace(/^\?/, '');
  return /tgWebAppData|tgWebAppVersion/.test(hash) || /tgWebApp/.test(search) || /(^|&)tg=1(&|$)/.test(search);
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

/** Maps Telegram themeParams onto our colour tokens (DESIGN.md §2). */
export function applyTelegramTheme(wa = webApp()) {
  if (!wa) return;
  const p = wa.themeParams || {};
  document.documentElement.dataset.theme = wa.colorScheme === 'dark' ? 'dark' : 'light';
  setTokenOverrides({
    '--bg': p.bg_color,
    '--surface': p.secondary_bg_color,
    '--ink': p.text_color,
    '--ink-2': p.hint_color,
    '--accent': p.button_color,
    '--accent-ink': p.button_text_color,
  });
}

let backHandler = null;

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
  if (!isSignedIn.value) {
    loginTelegram(wa.initData).catch((err) => console.warn('[wordroom] Telegram sign-in failed', err?.message ?? err));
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
