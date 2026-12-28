// Side effects that follow global state (started once by main.jsx after the store is loaded):
// look, document title, focus after navigation, Telegram Back button, first-visit guard.
import { effect } from '@preact/signals';
import { route, navigate } from '../lib/router.js';
import { settings, progress, onChange } from '../lib/store.js';
import { applyLook, watchSystemTheme, setTokenOverrides } from '../lib/theme.js';
import { isDefaultLook, lookOf, modeOf } from '../lib/looks.js';
import { isTelegram, setTelegramBack, applyTelegramTheme, telegramTokens } from '../lib/telegram.js';
import { findOpen, focusSheetOpen, pageTitle } from '../lib/ui.js';
import guard from '../views/onboarding/guard.js';

let disposers = [];

/**
 * Asks views/onboarding/guard.js where to go; redirects (replace) when it returns another path.
 * main.jsx awaits it once before the first render so a first visit never flashes the home page.
 */
export async function runGuard(r = route.peek(), firstRun = false) {
  try {
    const to = await guard({ route: r, settings: settings.peek(), progress: progress.peek(), firstRun });
    if (import.meta.env.MODE === 'redesign' && to === '/onboarding') return false;
    if (typeof to !== 'string' || !to) return false;
    const target = to.replace(/^#/, '');
    if (target === r.path || route.peek().path !== r.path) return false;
    navigate(target, { replace: true });
    return true;
  } catch (err) {
    console.warn('[wordroom] onboarding guard failed', err);
    return false;
  }
}

const preview = import.meta.env.MODE === 'redesign';
const previewTitle = title => title + ' — Say by Day · Тестовая версия';
const titleOf = (r) => preview ? previewTitle(r.def.title) : (r.name === 'today' ? 'Wordroom — английские слова' : `${r.def.title} — Wordroom`);

export function startShellEffects() {
  stopShellEffects();
  watchSystemTheme();

  // The look. Telegram supplies its own colours until the learner chooses a look or a mode.
  disposers.push(effect(() => {
    const s = settings.value;
    if (isTelegram.value) setTokenOverrides(Object.fromEntries(Object.keys(telegramTokens({})).map((k) => [k, null])));
    applyLook(s);
    if (isTelegram.value && modeOf(s) === 'system' && isDefaultLook(lookOf(s))) applyTelegramTheme();
  }));

  // Route changes: title, overlays, focus, Telegram Back, guard.
  let lastPath = null;
  disposers.push(effect(() => {
    const r = route.value;
    if (!r.def) return;
    const pathChanged = r.path !== lastPath;
    const first = lastPath === null;
    lastPath = r.path;
    if (!pathChanged) return;

    document.title = titleOf(r);
    pageTitle.value = null;
    findOpen.value = false;
    focusSheetOpen.value = false;
    setTelegramBack(r.path !== '/' && !r.meta?.hideBack);

    if (!first) moveFocusToMain();

    // The first route was already checked by main.jsx (runGuard before render).
    if (!first) runGuard(r, false);
  }));

  // Sync brought a finished onboarding from the learner's account: leave /onboarding.
  disposers.push(onChange((change) => {
    if (change.source !== 'remote' || change.key !== 'settings' || !change.value?.onboardingDone) return;
    if (route.peek().path === '/onboarding') navigate('/', { replace: true });
  }));

  // A view may name the page more precisely (the word page uses the headword).
  disposers.push(effect(() => {
    const t = pageTitle.value;
    if (t) document.title = preview ? previewTitle(t) : `${t} — Wordroom`;
    else if (route.peek().def) document.title = titleOf(route.peek()); // back from a text to the list
  }));
}

export function stopShellEffects() {
  disposers.forEach((d) => d());
  disposers = [];
}

/** After navigation, move focus to <main> unless the new view already focused something in it. */
function moveFocusToMain() {
  if (typeof requestAnimationFrame !== 'function') return;
  requestAnimationFrame(() => {
    const main = document.getElementById('main');
    const active = document.activeElement;
    if (!main || (active && active !== main && main.contains(active))) return;
    if (active && active.closest?.('[role="dialog"]')) return;
    main.focus({ preventScroll: true });
  });
}
