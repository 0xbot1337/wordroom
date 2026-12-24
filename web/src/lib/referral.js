// Invitation of a partner tutor: https://…/?ref=CODE. The code waits in this browser until the student signs in;
// the server attaches it to a new account only (server/src/routes/partners.js).
import { signal } from '@preact/signals';
import { api, ApiError } from './api.js';

const KEY = 'wordroom:ref';
const KEEP_DAYS = 30;
const CODE = /^[0-9a-z]{4,20}$/i;

const read = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return saved && CODE.test(saved.code) && Date.now() - saved.at < KEEP_DAYS * 86_400_000 ? saved.code : null;
  } catch { return null; }
};
export const inviteCode = signal(null);

export function forgetInvite() {
  inviteCode.value = null;
  try { localStorage.removeItem(KEY); } catch { /* storage is closed */ }
}

/** Remembers ?ref= from the address and takes it out of the address bar. */
export function captureInvite(loc = location) {
  const params = new URLSearchParams(loc.search);
  const code = params.get('ref');
  if (code !== null) {
    params.delete('ref');
    const rest = params.toString();
    history.replaceState(history.state, '', loc.pathname + (rest ? `?${rest}` : '') + loc.hash);
    if (CODE.test(code)) try { localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })); } catch { /* storage is closed */ }
  }
  inviteCode.value = read() ?? (code && CODE.test(code) ? code : null);
}

let joining = false;
/** Attaches the waiting invitation to the signed-in account. Returns the tutor's name, or null. */
export async function joinInvite() {
  const code = inviteCode.peek();
  if (!code || joining) return null;
  joining = true;
  try {
    const { name } = await api.post('/api/partner/join', { code });
    forgetInvite();
    return name;
  } catch (err) {
    // The server has decided (an old account, a wrong link): asking again would not change it.
    if (err instanceof ApiError && [400, 404, 409].includes(err.status)) forgetInvite();
    return null;
  } finally { joining = false; }
}

export const inviterName = async (code) => (await api.get(`/api/partner/invite/${encodeURIComponent(code)}`)).name;
export const inviteLink = (code, origin = location.origin) => `${origin}/?ref=${code}`;
