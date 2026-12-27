// HTTP client for the optional Wordroom server (ARCHITECTURE §5).
// Base URL: VITE_API_URL or same origin. On GitHub Pages there is no server: detectServer()
// answers false and the app stays fully local.
import { signal } from '@preact/signals';
import { auth } from './store.js';

export const API_BASE = String(import.meta.env?.VITE_API_URL || '').replace(/\/+$/, '');

/** null = not checked yet, true/false after detectServer(). */
export const serverAvailable = signal(null);

export const ERROR_MESSAGES = {
  network: 'Нет соединения. Прогресс сохранён на устройстве и синхронизируется, когда интернет появится.',
  timeout: 'Сервер долго не отвечает. Попробуй ещё раз через минуту.',
  unauthorized: 'Сессия закончилась. Войди снова, чтобы синхронизировать прогресс.',
  forbidden: 'Нет доступа к этому действию.',
  not_found: 'Не нашли то, что ты ищешь.',
  rate_limited: 'Слишком много попыток. Подожди минуту и попробуй снова.',
  server: 'На сервере что-то сломалось. Прогресс сохранён на устройстве, попробуй позже.',
  no_server: 'Вход и синхронизация недоступны: у этой версии сайта нет сервера. Прогресс хранится на этом устройстве.',
  bad_response: 'Сервер ответил непонятно. Попробуй ещё раз.',
  too_many_attempts: 'Слишком много неудачных попыток входа. Подожди 15 минут или восстанови пароль.',
  sync_busy: 'Синхронизация уже идёт с другого устройства. Повторим автоматически.',
  busy: 'Сервер занят. Попробуй через минуту.',
  unavailable: 'Сервер временно недоступен. Прогресс сохранён на устройстве, повторим позже.',
  clock_skew: 'Часы на устройстве спешат. Проверь дату и время, и синхронизация продолжится.',
};

export class ApiError extends Error {
  constructor(code, message, status = 0, details = null) {
    super(message || ERROR_MESSAGES[code] || ERROR_MESSAGES.server);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    if (details) this.details = details;
  }
}

/** Full URL for an API path ('/api/health'). */
export const apiUrl = (path) => `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;

function codeForStatus(status) {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 429) return 'rate_limited';
  if (status === 503) return 'unavailable';
  if (status >= 500) return 'server';
  return 'bad_request';
}

/**
 * request('POST', '/api/auth/login', { email, password }) → parsed JSON.
 * Sends cookies (credentials: include) and a Bearer token when one is stored.
 * Throws ApiError with a Russian message.
 */
export async function request(method, path, body, { timeout = 15000, signal: outer, headers = {}, anonymous = false } = {}) {
  if (import.meta.env.MODE === 'redesign') throw new ApiError('no_server');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new DOMException('timeout', 'TimeoutError')), timeout);
  if (outer) outer.addEventListener('abort', () => ctrl.abort(outer.reason), { once: true });
  const h = { Accept: 'application/json', ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if(path.startsWith('/api/sync') && auth.peek()?.user?.id)h['X-Wordroom-User']=String(auth.peek().user.id);
  const token = auth.value?.token;
  if (!anonymous && token) h.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(apiUrl(path), {
      method,
      headers: h,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: anonymous ? 'omit' : 'include',
      ...(anonymous ? { referrerPolicy: 'no-referrer' } : {}),
      signal: ctrl.signal,
    });
  } catch (err) {
    if (outer?.aborted) throw err;
    const timedOut = ctrl.signal.reason?.name === 'TimeoutError';
    throw new ApiError(timedOut ? 'timeout' : 'network', null, 0);
  } finally {
    clearTimeout(timer);
  }
  const type = res.headers.get('content-type') || '';
  let data = null;
  if (type.includes('application/json')) {
    try { data = await res.json(); } catch { data = null; }
  }
  if (!res.ok) {
    const e = data?.error;
    throw new ApiError(e?.code || codeForStatus(res.status), e?.message || ERROR_MESSAGES[codeForStatus(res.status)], res.status, e);
  }
  if (data === null && res.status !== 204) throw new ApiError('bad_response', null, res.status);
  return data;
}

export const api = {
  get: (path, opts) => request('GET', path, undefined, opts),
  post: (path, body = {}, opts) => request('POST', path, body, opts),
  patch: (path, body = {}, opts) => request('PATCH', path, body, opts),
  del: (path, body, opts) => request('DELETE', path, body, opts),
};

let detecting = null;

/**
 * Checks GET /api/health (2 s timeout) once per page load; result cached in `serverAvailable`.
 * Pass { force: true } to re-check (e.g. after coming back online).
 */
export function detectServer({ force = false } = {}) {
  if (import.meta.env.MODE === 'redesign') {
    serverAvailable.value = false;
    return Promise.resolve(false);
  }
  if (!force && serverAvailable.value !== null) return Promise.resolve(serverAvailable.value);
  if (!force && detecting) return detecting;
  detecting = (async () => {
    try {
      const data = await request('GET', '/api/health', undefined, { timeout: 2000 });
      serverAvailable.value = Boolean(data?.ok);
    } catch (err) {
      // Offline: unknown — keep previous answer if we had one, otherwise false for now.
      serverAvailable.value = err?.code === 'network' && serverAvailable.value === true ? true : false;
    } finally {
      detecting = null;
    }
    return serverAvailable.value;
  })();
  return detecting;
}

/** Throws ApiError('no_server') when the site has no server. */
export async function requireServer() {
  if (!(await detectServer())) throw new ApiError('no_server', null, 0);
}
