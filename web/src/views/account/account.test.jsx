// Account view: pure rules and render tests (jsdom) for every state of /account.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'preact';
import { createStorage } from '../../lib/storage.js';
import * as store from '../../lib/store.js';
import { serverAvailable } from '../../lib/api.js';
import { isTelegram } from '../../lib/telegram.js';
import { stopSync, syncStatus } from '../../lib/sync.js';
import Account, { resetTokenOf } from './Account.jsx';
import { validate, emailError, passwordError, apiFieldError, PASSWORD_MIN } from './validate.js';
import { formatSyncTime, syncSummary, initialOf } from './format.js';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return;
    await tick(10);
  }
  throw new Error(`condition not met: ${fn}
${document.body.textContent.slice(0, 600)}`);
}
function typeInto(input, value) {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
const byText = (root, sel, text) => [...root.querySelectorAll(sel)].find((el) => el.textContent.includes(text));
const labelled = (root, text) => {
  const label = byText(root, 'label', text);
  return label ? root.querySelector(`#${CSS.escape(label.htmlFor)}`) || document.getElementById(label.htmlFor) : null;
};
const submit = async (form) => {
  await tick(30);
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
};

const json = (status, body) => ({ ok: status < 400, status, headers: { get: () => 'application/json' }, json: async () => body });

describe('account rules', () => {
  it('validates sign-in and registration forms', () => {
    expect(validate('login', { email: '', password: '' })).toEqual({ email: 'Введи почту.', password: 'Введи пароль.' });
    expect(validate('login', { email: 'a@b.co', password: 'x' })).toEqual({});
    expect(validate('register', { name: '', email: 'a@b.co', password: 'short' }).password).toMatch(String(PASSWORD_MIN));
    expect(emailError('name@example')).toMatch('опечатка');
    expect(emailError('  name@example.com ')).toBe('');
    expect(passwordError('12345678')).toBe('');
    expect(validate('change', { needCurrent: true, currentPassword: 'abcdefgh', newPassword: 'abcdefgh' }).newPassword).toMatch('совпадает');
    expect(validate('change', { needCurrent: false, newPassword: 'abcdefghij' })).toEqual({});
  });

  it('maps server errors to fields', () => {
    expect(apiFieldError({ code: 'email_taken', message: 'Почта занята.' })).toEqual({ field: 'email', message: 'Почта занята.' });
    expect(apiFieldError({ code: 'wrong_password', message: 'Неверный пароль.' }).field).toBe('currentPassword');
    expect(apiFieldError({ code: 'network', message: 'Нет соединения.' }).field).toBe(null);
    expect(apiFieldError(null).message).toMatch('Попробуй ещё раз');
  });

  it('formats sync time and summary', () => {
    const now = new Date(2026, 11, 8, 15, 0, 0);
    expect(formatSyncTime(0, now)).toBe('ещё не было');
    expect(formatSyncTime(now.getTime() - 20_000, now)).toBe('только что');
    expect(formatSyncTime(new Date(2026, 11, 8, 9, 5).getTime(), now)).toMatch(/^сегодня в 09:05$/);
    expect(formatSyncTime(new Date(2026, 11, 7, 9, 5).getTime(), now)).toMatch(/^вчера в/);
    expect(formatSyncTime(new Date(2025, 0, 3, 9, 5).getTime(), now)).toMatch(/2025/);
    expect(syncSummary({ state: 'idle', lastSync: now.getTime() - 1000 }, { now }).tone).toBe('good');
    expect(syncSummary({ state: 'idle' }, { online: false, pending: 3 }).text).toMatch('3 изменения');
    expect(syncSummary({ state: 'error', error: { message: 'Сервер сломался.' } }, { now }).text).toMatch('Сервер сломался.');
    expect(syncSummary({ state: 'idle', lastSync: 0 }).title).toBe('Ещё не синхронизировано');
    expect(initialOf('', 'ivan@example.com')).toBe('I');
    expect(initialOf('аня', '')).toBe('А');
  });

  it('reads reset tokens from the route', () => {
    expect(resetTokenOf({ path: '/account' }, { reset: 'abc' })).toBe('abc');
    expect(resetTokenOf({ path: '/reset' }, { token: 'xyz' })).toBe('xyz');
    expect(resetTokenOf({ path: '/account' }, { token: 'xyz' })).toBe(null);
  });
});

describe('account view', () => {
  let root;
  beforeEach(async () => {
    store.__resetStore({ storage: createStorage({ memory: true }) });
    await store.load();
    isTelegram.value = false;
    root = document.createElement('div');
    document.body.appendChild(root);
  });
  afterEach(() => {
    render(null, root);
    root.remove();
    stopSync();
    serverAvailable.value = null;
    isTelegram.value = false;
    document.body.innerHTML = '';
  });

  it('explains local-only storage when there is no server', async () => {
    serverAvailable.value = false;
    render(<Account route={{ path: '/account' }} query={{}} />, root);
    await until(() => root.textContent.includes('Прогресс хранится на этом устройстве'));
    expect(root.querySelector('h1').textContent).toBe('Профиль');
    expect(root.textContent).toContain('Экспорт и импорт');
    expect(root.querySelector('a[href="#/library"]')).toBeTruthy();
    expect(root.querySelector('input[type="password"]')).toBeNull();
  });

  it('shows the Telegram state inside Telegram', async () => {
    serverAvailable.value = true;
    isTelegram.value = true;
    render(<Account route={{ path: '/account' }} query={{}} />, root);
    await until(() => root.textContent.includes('Вход через Telegram'));
    expect(root.textContent).toContain('Входим через Telegram');
  });

  it('validates inline, toggles password visibility and signs in', async () => {
    serverAvailable.value = true;
    const calls = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
      calls.push([String(url), opts.method, opts.body]);
      if (String(url).endsWith('/api/auth/login')) return json(200, { user: { id: 1, email: 'ann@example.com', name: 'Аня' }, token: 'tok' });
      if (String(url).includes('/api/sync')) return json(200, { rev: 3, items: [], reviews: [] });
      if (String(url).endsWith('/api/health')) return json(200, { ok: true });
      if (String(url).endsWith('/api/auth/me')) return json(200, { user: { id: 1, email: 'ann@example.com', name: 'Аня' } });
      return json(404, { error: { code: 'not_found', message: 'нет' } });
    });
    render(<Account route={{ path: '/account' }} query={{}} />, root);
    await until(() => root.querySelector('form'));
    const form = root.querySelector('form');
    const email = labelled(root, 'Почта');
    const password = labelled(root, 'Пароль');
    expect(email.getAttribute('autocomplete')).toBe('username');
    expect(password.getAttribute('autocomplete')).toBe('current-password');
    expect(password.type).toBe('password');

    await submit(form);
    await until(() => root.textContent.includes('Введи почту.'));
    expect(root.textContent).toContain('Введи пароль.');
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(calls.filter(([u]) => !u.endsWith('/api/auth/providers')).length).toBe(0);

    root.querySelector('button[aria-label="Показать пароль"]').click();
    await until(() => password.type === 'text');
    expect(root.querySelector('button[aria-label="Скрыть пароль"]').getAttribute('aria-pressed')).toBe('true');

    typeInto(email, 'ann@example.com');
    typeInto(password, 'secret-pass');
    await submit(form);
    await until(() => store.isSignedIn.value);
    const login = calls.find(([u]) => u.endsWith('/api/auth/login'));
    expect(JSON.parse(login[2])).toEqual({ email: 'ann@example.com', password: 'secret-pass' });
    await until(() => root.querySelector('h1').textContent === 'Профиль');
    await until(() => root.textContent.includes('ann@example.com'));
    expect(root.textContent).toContain('Синхронизировать сейчас');
    expect(store.settings.value.name).toBe('Аня');
  });

  it('shows the server message next to the e-mail when registering with a taken address', async () => {
    serverAvailable.value = true;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).endsWith('/api/auth/register/start')) return json(409, { error: { code: 'email_taken', message: 'Эта почта уже зарегистрирована. Войди или восстанови пароль.' } });
      return json(200, { ok: true });
    });
    render(<Account route={{ path: '/account' }} query={{}} />, root);
    await until(() => root.querySelector('[role="radiogroup"]'));
    byText(root, '[role="radio"]', 'Регистрация').click();
    await until(() => labelled(root, 'Как к тебе обращаться'));
    const pw = labelled(root, 'Пароль');
    expect(pw.getAttribute('autocomplete')).toBe('new-password');
    typeInto(labelled(root, 'Почта'), 'ann@example.com');
    typeInto(pw, 'long-enough-pass');
    await submit(root.querySelector('form'));
    await until(() => root.textContent.includes('Эта почта уже зарегистрирована'));
    expect(labelled(root, 'Почта').getAttribute('aria-invalid')).toBe('true');
    expect(store.isSignedIn.value).toBe(false);
  });

  it('registration asks for the mailed code before creating the account', async () => {
    serverAvailable.value = true;
    const calls = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
      calls.push([String(url), opts.body]);
      if (String(url).endsWith('/api/auth/register')) return json(201, { user: { id: 3, email: 'new@example.com', name: '' }, token: 'tok' });
      if (String(url).includes('/api/sync')) return json(200, { rev: 0, items: [], reviews: [] });
      return json(200, { ok: true });
    });
    render(<Account route={{ path: '/account' }} query={{}} />, root);
    await until(() => root.querySelector('[role="radiogroup"]'));
    byText(root, '[role="radio"]', 'Регистрация').click();
    await until(() => labelled(root, 'Как к тебе обращаться'));
    typeInto(labelled(root, 'Почта'), 'new@example.com');
    typeInto(labelled(root, 'Пароль'), 'long-enough-pass');
    await submit(root.querySelector('form'));
    await until(() => labelled(root, 'Код из 6 цифр'));
    expect(JSON.parse(calls.find(([u]) => u.endsWith('/api/auth/register/start'))[1])).toEqual({ email: 'new@example.com' });
    expect(calls.some(([u]) => u.endsWith('/api/auth/register'))).toBe(false);
    const code = labelled(root, 'Код из 6 цифр');
    expect(code.getAttribute('autocomplete')).toBe('one-time-code');
    await submit(root.querySelector('form'));
    await until(() => root.textContent.includes('Введи код из 6 цифр.'));
    typeInto(code, '12 34 56');
    await submit(root.querySelector('form'));
    await until(() => store.isSignedIn.value);
    expect(JSON.parse(calls.find(([u]) => u.endsWith('/api/auth/register'))[1])).toEqual({
      email: 'new@example.com', code: '123456', password: 'long-enough-pass', name: '',
    });
  });

  it('renders the profile with sync status and guards account deletion with the password', async () => {
    serverAvailable.value = true;
    const calls = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
      calls.push([String(url), opts.method, opts.body]);
      if (String(url).endsWith('/api/auth/me')) return json(200, { user: { id: 7, email: 'bo@example.com', name: 'Бо', telegram: { username: 'bo_tg' } } });
      if (String(url).endsWith('/api/me') && opts.method === 'DELETE') return json(200, { ok: true });
      return json(200, { ok: true });
    });
    store.setAuth({ token: 't', user: { id: 7, email: 'bo@example.com', name: 'Бо', telegram: { username: 'bo_tg' } } });
    store.updateSyncMeta({ lastSync: Date.now() - 5000 });
    syncStatus.value = { state: 'idle', lastSync: Date.now() - 5000, error: null };
    render(<Account route={{ path: '/account' }} query={{}} />, root);
    await until(() => root.textContent.includes('Прогресс синхронизирован'));
    expect(root.textContent).toContain('только что');
    expect(root.textContent).toContain('@bo_tg');
    expect(root.textContent).toContain('Связан');

    byText(root, 'button', 'Удалить аккаунт').click();
    await until(() => document.querySelector('[role="alertdialog"]'));
    const dialog = document.querySelector('[role="alertdialog"]');
    expect(dialog.textContent).toContain('Это нельзя отменить');
    await submit(dialog.querySelector('form'));
    await until(() => dialog.textContent.includes('Введи пароль, чтобы подтвердить удаление.'));
    expect(calls.some(([u, m]) => u.endsWith('/api/me') && m === 'DELETE')).toBe(false);

    typeInto(labelled(dialog, 'Пароль для подтверждения'), 'my-password');
    await submit(dialog.querySelector('form'));
    await until(() => !store.isSignedIn.value);
    const del = calls.find(([u, m]) => u.endsWith('/api/me') && m === 'DELETE');
    expect(JSON.parse(del[2])).toEqual({ password: 'my-password' });
  });

  it('shows the new-password form for a reset link', async () => {
    serverAvailable.value = true;
    render(<Account route={{ path: '/reset' }} query={{ token: 'abc' }} />, root);
    await until(() => root.textContent.includes('Новый пароль'));
    expect(labelled(root, 'Новый пароль').getAttribute('autocomplete')).toBe('new-password');
  });
});
