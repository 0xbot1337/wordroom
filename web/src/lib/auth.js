// Account actions (ARCHITECTURE §5). Progress always stays on the device; signing in adds
// cloud sync. The token is kept for Bearer auth (Telegram, cross-origin API); same-origin
// deployments also get the httpOnly cookie.
import { api, requireServer } from './api.js';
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

export async function register({ email, password, name = '' }) {
  await requireServer();
  return accept(await api.post('/api/auth/register', { email, password, name }));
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
