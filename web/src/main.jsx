// Entry point: fonts and styles, local progress, old-site migration, Telegram, router, PWA.
import '@fontsource-variable/onest';
import '@fontsource-variable/literata';
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/components.css';

import { render } from 'preact';
import * as store from './lib/store.js';
import { runMigrationV1 } from './lib/migrate-v1.js';
import { isTelegramUrl, initTelegram } from './lib/telegram.js';
import { startRouter, route, back } from './lib/router.js';
import { detectServer } from './lib/api.js';
import { startSync } from './lib/sync.js';
import { refreshUser } from './lib/auth.js';
import { initVoices } from './lib/speech.js';
import { toast, toastError } from './lib/toast.js';
import { routes } from './routes.js';
import { runGuard, startShellEffects } from './shell/effects.js';
import { App } from './app.jsx';

async function registerPwa() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    const { registerSW } = await import('virtual:pwa-register');
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        toast('Доступно обновление', {
          id: 'pwa-update',
          duration: Infinity,
          action: { label: 'Обновить', onClick: () => updateSW(true) },
        });
      },
      onOfflineReady() {
        toast('Wordroom готов к работе без интернета.', { id: 'pwa-offline', tone: 'success' });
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

  try {
    await store.load();
  } catch (err) {
    console.error('[wordroom] storage failed', err);
    toastError('Не получилось открыть сохранённый прогресс. Новые ответы сохранятся только до закрытия вкладки.');
  }

  try {
    const res = await runMigrationV1();
    if (res.status === 'done' && res.migrated > 0) {
      toast(`Прогресс со старой версии перенесён: ${res.migrated} слов и фраз.`, { tone: 'success', duration: 6000 });
    }
  } catch (err) {
    console.warn('[wordroom] migration from the old site failed', err);
  }

  // Telegram must be initialised before the router: its launch hash (#tgWebAppData=…) is read
  // by the SDK first, then the router puts its own #/ path in place.
  if (isTelegramUrl()) await initTelegram({ onBack: () => back('/') });

  startRouter(routes);
  await runGuard(route.peek(), true);
  startShellEffects();
  initVoices();

  root.textContent = '';
  render(<App />, root);

  detectServer().then((ok) => {
    if (!ok || !store.isSignedIn.value) return;
    startSync();
    refreshUser().catch(() => null);
  });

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
