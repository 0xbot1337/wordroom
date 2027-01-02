// Entry point: fonts and styles, local progress, old-site migration, Telegram, router, PWA.
import '@fontsource-variable/onest';
import '@fontsource-variable/literata';
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/nav.css';
import './styles/components.css';
import './styles/controls.css';
import './styles/shell.css';
import './styles/finish.css';
import './styles/looks.css';
console.info('%c W  /  WORDROOM %c  ✦  serendipity  ·  finding something wonderful by chance',
  'padding:8px 12px;background:#5636c5;color:#fff;border-radius:8px;font-weight:bold',
  'color:#089b88;font:italic 15px Georgia');

import { render } from 'preact';
import * as store from './lib/store.js';
import { runMigrationV1 } from './lib/migrate-v1.js';
import { isTelegramUrl, initTelegram, telegramSignIn } from './lib/telegram.js';
import { effect } from '@preact/signals';
import { startRouter, route, back, inSession } from './lib/router.js';
import { requestSessionClose } from './lib/ui.js';
import { startContent } from './lib/content.js';
import { detectServer, api } from './lib/api.js';
import { flushReports } from './lib/reports.js';
import { reportVisit } from './lib/visits.js';
import { startSync } from './lib/sync.js';
import { refreshUser } from './lib/auth.js';
import { initVoices } from './lib/speech.js';
import { captureInvite, inviteCode, joinInvite } from './lib/referral.js';
import { toast, toastError } from './lib/toast.js';
import { countLabel } from './lib/labels.js';
import { routes } from './routes.js';
import { runGuard, startShellEffects } from './shell/effects.js';
import { loadV2, needsV2 } from './say/state.js';
import { App } from './app.jsx';

async function registerPwa() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    const { registerSW } = await import('virtual:pwa-register');
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        // Never offer a reload in the middle of a study session: wait until it ends.
        let shown = false;
        const stopWatching = effect(() => {
          if (inSession.value || shown) return;
          shown = true;
          toast('Доступно обновление', {
            id: 'pwa-update',
            duration: Infinity,
            action: { label: 'Обновить', onClick: () => updateSW(true) },
          });
          queueMicrotask(() => stopWatching());
        });
      },
      onRegisteredSW(_url, reg) {
        // Installed PWAs and Telegram webviews may stay open for days without a navigation.
        if (!reg) return;
        const check = () => { if (navigator.onLine !== false) reg.update().catch(() => null); };
        setInterval(check, 60 * 60_000);
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
      },
      onOfflineReady() {
        toast('Wordroom откроется и без интернета. Чтобы учить офлайн, скачай уровень в настройках: «Офлайн-режим».', { id: 'pwa-offline', tone: 'success', duration: 7000 });
      },
      onRegisterError(err) {
        console.warn('[wordroom] service worker registration failed', err);
      },
    });
  } catch (err) {
    console.warn('[wordroom] PWA unavailable', err);
  }
}

async function boot() {
  const root = document.getElementById('app');

  captureInvite();
  startContent();
  let readable = true;
  try {
    await store.load();
  } catch (err) {
    readable = false;
    console.error('[wordroom] storage failed', err);
    toastError('Не получилось открыть сохранённый прогресс. Новые ответы сохранятся только до закрытия вкладки.');
  }
  // Also after a failed read: a sign-in may bring the storage back (store.reconnect).
  if(window.BroadcastChannel){
      const profiles=new BroadcastChannel('wr-profile');
      profiles.onmessage=async e=>{
        if(!store.isDetached() && e.data!==String(store.user.peek()?.id??'guest')){
          await store.flush();location.reload();
        }
      };
  }
  // «Wordroom 2.0» comes with its own styles: the first render waits for them, but not for a bad network.
  const look = needsV2() ? Promise.race([loadV2().catch(() => null), new Promise((r) => setTimeout(r, 5000))]) : null;

  try {
    // Without the saved progress nobody knows whether the old one was moved already: the next start does it.
    const res = readable ? await runMigrationV1() : {};
    if (res.status === 'done' && res.migrated > 0) {
      toast(`Прогресс со старой версии перенесён: ${countLabel(res.migrated, ['слово или фраза', 'слова или фразы', 'слов и фраз'])}.`, { tone: 'success', duration: 6000 });
    }
  } catch (err) {
    console.warn('[wordroom] migration from the old site failed', err);
  }

  // Telegram must be initialised before the router: its launch hash (#tgWebAppData=…) is read
  // by the SDK first, then the router puts its own #/ path in place.
  const tg = isTelegramUrl() ? await initTelegram({ onBack: () => { if (!requestSessionClose()) back('/'); } }) : false;

  startRouter(routes);
  // A returning learner on a new Telegram client: give the automatic sign-in and its first pull
  // a moment, so the guard does not send them through onboarding again.
  if (tg && !store.settings.peek().onboardingDone && store.progress.peek().size === 0) {
    await Promise.race([telegramSignIn(), new Promise((r) => setTimeout(r, 4000))]);
  }
  await runGuard(route.peek(), true);
  startShellEffects();
  initVoices();
  await look;

  root.textContent = '';
  render(<App />, root);

  // Signed in: always start sync. It re-checks the server itself and retries with backoff, and it
  // listens for 'online'/visibility, so a cold start offline or a slow first health check is fine.
  if (store.isSignedIn.value) {
    startSync();
    detectServer().then((ok) => { if (ok) refreshUser().catch(() => null); });
  } else {
    detectServer();
  }

  // Remarks about the material that could not be sent earlier.
  flushReports();
  window.addEventListener('online', () => { flushReports(); });

  // Visits for the learner's own statistics (signed in only).
  effect(() => { if (store.isSignedIn.value) reportVisit(); });
  document.addEventListener('visibilitychange', () => { reportVisit(); });

  // An invitation of a partner tutor waits for the first sign-in (also after registration without a reload).
  effect(() => {
    if (!inviteCode.value || !store.isSignedIn.value) return;
    joinInvite().then((name) => { if (name) toast(`Аккаунт привязан к приглашению: ${name}.`, { tone: 'success' }); });
  });

  let lastBeat=0;
  const heartbeat=()=>{
    if (!document.hidden && store.isSignedIn.value && navigator.onLine!==false && Date.now()-lastBeat>25000) {
      lastBeat=Date.now();
      api.post('/api/presence').catch(()=>{});
    }
  };
  effect(()=>{ if(store.isSignedIn.value) heartbeat(); });
  document.addEventListener('visibilitychange',heartbeat);
  setInterval(heartbeat,45000);
  registerPwa();
}

boot().catch((err) => {
  console.error('[wordroom] failed to start', err);
  const root = document.getElementById('app');
  if (root) {
    root.innerHTML =
      '<div class="boot"><p>Wordroom не запустился. Обнови страницу; если не поможет — очисти данные сайта в настройках браузера.</p></div>';
  }
});
