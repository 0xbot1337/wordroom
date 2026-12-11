// Smoke test: the shell mounts, lazy views load, session routes drop the chrome.
import { describe, it, expect, afterAll } from 'vitest';
import { render } from 'preact';
import { createStorage } from '../src/lib/storage.js';
import * as store from '../src/lib/store.js';
import { startRouter, navigate, __resetRouter } from '../src/lib/router.js';
import { routes } from '../src/routes.js';
import { startShellEffects, stopShellEffects, runGuard } from '../src/shell/effects.js';
import { App } from '../src/app.jsx';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return;
    await tick(10);
  }
  throw new Error(`condition not met: ${fn}`);
}

describe('app shell', () => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const h1 = () => root.querySelector('h1')?.textContent;

  afterAll(() => {
    render(null, root);
    stopShellEffects();
  });

  it('renders the shell and lazy views', async () => {
    store.__resetStore({ storage: createStorage({ memory: true }) });
    await store.load();
    store.updateSettings({ onboardingDone: true, tour: { main: 1 } }); // tour already seen: no coach marks over the smoke test
    __resetRouter();
    window.history.replaceState(null, '', '#/');
    startRouter(routes);
    expect(await runGuard(undefined, true)).toBe(false); // onboarding done → no redirect
    startShellEffects();
    render(<App />, root);

    await until(() => h1() === 'Сегодня');
    expect(root.querySelector('.rail')).not.toBeNull();
    expect(root.querySelector('.tabbar')).not.toBeNull();
    expect(root.querySelector('.rail__item[aria-current="page"]').textContent).toContain('Сегодня');
    expect(root.querySelector('main#main')).not.toBeNull();
    expect(document.title).toBe('Wordroom — английские слова');
  });

  it('keeps the chrome on session routes and offers a focus mode', async () => {
    navigate('/learn');
    await until(() => root.querySelector('.app--in-session') && root.querySelector('h1'));
    expect(root.querySelector('.app--session')).toBeNull();
    expect(root.querySelector('.rail')).not.toBeNull();
    expect(root.querySelector('.tabbar')).not.toBeNull();
    expect(document.title).toBe('Занятие дня — Wordroom');

    // «Фокус-режим» hides the chrome until Esc.
    root.querySelector('.rail .focus-mode-btn').click();
    await until(() => root.querySelector('.app--session'));
    expect(root.querySelector('.rail')).toBeNull();
    expect(root.querySelector('.tabbar')).toBeNull();
    expect(root.querySelector('.focus-mode-exit')).not.toBeNull();
    await tick(50); // FocusModeExit attaches its Esc listener in an effect after the render
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await until(() => root.querySelector('.rail'));
    expect(root.querySelector('.app--session')).toBeNull();
  });

  it('sends a first-time learner to onboarding', async () => {
    store.updateSettings({ onboardingDone: false });
    navigate('/stats');
    await until(() => window.location.hash.startsWith('#/onboarding'));
    store.updateSettings({ onboardingDone: true });
    navigate('/');
    await until(() => h1() === 'Сегодня');
  });

  it('opens parameterised and unknown routes', async () => {
    navigate('/word/A1%3Ayou');
    await until(() => root.querySelector('.word-page .word-toolbar'));
    expect(root.querySelector('.rail__item[aria-current="page"]').textContent).toContain('Словарь');

    navigate('/no/such/page');
    await until(() => root.textContent.includes('Такой страницы нет'));
    expect(document.title).toBe('Страница не найдена — Wordroom');
  });
});
