// Account actions (ARCHITECTURE §5). Progress always stays on the device; signing in adds
// cloud sync. The token is kept for Bearer auth (Telegram, cross-origin API); same-origin
// deployments also get the httpOnly cookie.
import { api, apiUrl, requireServer } from './api.js';
import { auth, setAuth, user, isSignedIn, updateSettings, settings, syncMeta } from './store.js';
import { startSync, stopSync, resetSyncCursor, syncNow } from './sync.js';

export { user, isSignedIn };

let firstSync = Promise.resolve(false);

/** Resolves when the sync started by the last sign-in has finished (true on success). */
export const signInSync = () => firstSync;

function accept(res) {
  if (!res?.user) return null;
  // Another account on this device: start from the server's state (sync.js pulls first and keeps
  // the server's settings); the previous account's already-synced data is never pushed here.
  const syncedUser = syncMeta.value.syncedUser ?? null;
  if (syncedUser !== null && syncedUser !== res.user.id) resetSyncCursor();
  setAuth({ token: res.token ?? auth.value?.token ?? null, user: res.user });
  // Pull first: stamping settings now would make a fresh device's defaults beat the
  // learner's synced settings (last-writer-wins). Fill the name only if sync brought none.
  firstSync = Promise.resolve(startSync()).catch(() => false);
  firstSync.finally(() => {
    if (res.user.name && !settings.value.name) updateSettings({ name: res.user.name });
  });
  return res.user;
}

/** Step 1 of sign-up: mails a 6-digit code to the address (409 email_taken when it has an account). */
export async function startRegistration(email) {
  await requireServer();
  return api.post('/api/auth/register/start', { email });
}

/** Step 2: the code from the mail creates the account (its email is verified by the code). */
export async function register({ email, code, password, name = '' }) {
  await requireServer();
  return accept(await api.post('/api/auth/register', { email, code, password, name }));
}

export async function login({ email, password }) {
  await requireServer();
  return accept(await api.post('/api/auth/login', { email, password }));
}

/** Telegram Mini App sign-in with WebApp.initData. */
export async function loginTelegram(initData) {
  await requireServer();
  return accept(await api.post('/api/auth/telegram', { initData }));
}

/** Signs out on the server (best effort) and forgets the session. Local progress stays. */
export async function logout() {
  try { await api.post('/api/auth/logout', {}); } catch { /* offline: still sign out locally */ }
  stopSync();
  setAuth(null);
  // The cursor and the record of pushed reviews stay: signing back in to the same account
  // continues where it stopped; another account resets the cursor in accept().
}

/** Refreshes the user from /api/auth/me; clears auth on 401. Returns the user or null. */
export async function refreshUser() {
  if (!auth.value) return null;
  try {
    const res = await api.get('/api/auth/me');
    if (res?.user) setAuth({ ...auth.value, user: res.user });
    return res?.user ?? null;
  } catch (err) {
    if (err?.code === 'unauthorized') { stopSync(); setAuth(null); }
    return auth.value?.user ?? null;
  }
}

export const changePassword = ({ currentPassword, newPassword }) =>
  api.post('/api/auth/password', { currentPassword, newPassword });

export const requestPasswordReset = (email) => api.post('/api/auth/reset/request', { email });

export const confirmPasswordReset = ({ token, newPassword }) =>
  api.post('/api/auth/reset/confirm', { token, newPassword });

export async function updateProfile({ name }) {
  const res = await api.patch('/api/me', { name });
  if (res?.user) setAuth({ ...auth.value, user: res.user });
  return res?.user ?? null;
}

/** Deletes the account and all server data. Local progress stays on this device. */
export async function deleteAccount({ password } = {}) {
  await api.del('/api/me', password ? { password } : {});
  stopSync();
  setAuth(null);
  resetSyncCursor();
}

export { syncNow };

/** Sends the email confirmation link again (signed in, email accounts only). */
export const requestEmailVerification = () => api.post('/api/auth/verify/request', {});

/** Confirms the address from the mailed link; refreshes the signed-in user when there is one. */
export async function confirmEmail(token) {
  await requireServer();
  await api.post('/api/auth/verify/confirm', { token });
  if (auth.value) await refreshUser();
}

// ------------------------------------------------------------------ Telegram codes, linking, Google

let providersCache = null;
/** Which sign-in options this server offers: { google, telegram }. */
export function providers() {
  providersCache ??= api.get('/api/auth/providers').catch(() => {
    providersCache = null;
    return { google: false, telegram: false };
  });
  return providersCache;
}

/** Telegram sign-in on the site: returns { id, url } — open url (the bot), then confirm with the bot's code. */
export async function startTelegramLogin() {
  await requireServer();
  return api.post('/api/auth/telegram/code/start', {});
}

export async function confirmTelegramLogin(id, code) {
  return accept(await api.post('/api/auth/telegram/code/confirm', { id, code }));
}

/** Attaching Telegram to the signed-in account (a Telegram-only account is merged into it). */
export const startTelegramLink = () => api.post('/api/auth/telegram/link/start', {});

export async function confirmTelegramLink(id, code) {
  const res = await api.post('/api/auth/telegram/link/confirm', { id, code });
  if (res?.user) setAuth({ ...auth.value, user: res.user });
  // Progress from the merged Telegram account now lives in this account: fetch it.
  syncNow().catch(() => {});
  return res?.user ?? null;
}

/** Adding an email to a Telegram/Google account: a code goes to the address. */
export const startEmailLink = (email) => api.post('/api/auth/email/link/start', { email });

/**
 * Confirms the code. When the address already had an account, this account joins it and the server
 * answers with a session there (token): switch to it like a sign-in.
 */
export async function confirmEmailLink({ email, code, password }) {
  const res = await api.post('/api/auth/email/link/confirm', password ? { email, code, password } : { email, code });
  if (res?.token) return accept(res);
  if (res?.user) setAuth({ ...auth.value, user: res.user });
  return res?.user ?? null;
}

/** Where the "Google" buttons go (a full-page redirect; the server answers back to #/account). */
export const googleUrl = (mode = 'login') => apiUrl(`/api/auth/google/start?mode=${mode}`);

/** After the Google redirect the session is in the httpOnly cookie: load the user and start sync. */
export async function adoptCookieSession() {
  const res = await api.get('/api/auth/me');
  return accept({ user: res?.user, token: null });
}
