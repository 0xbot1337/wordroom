// The cabinet's own requests (server/src/routes/profile.js).
import { api } from '../../lib/api.js';
import { auth, setAuth, user } from '../../lib/store.js';
import { showPhoto } from '../../components/Avatar.jsx';

let loading = null;
/** Two cards of the settings ask at once: one request answers both. */
export const loadProfile = () => (loading ??= api.get('/api/profile').finally(() => { loading = null; }));

/** Applies the server's answer unless another account signed in meanwhile. */
function keep(account, patch) {
  if (user.peek()?.id === account) setAuth({ ...auth.peek(), user: { ...user.peek(), ...patch } });
}

/** A built-in picture ('set:<id>') or null for the first letter of the name. */
export async function saveAvatar(avatar) {
  const account = user.peek()?.id;
  const res = await api.patch('/api/profile', { avatar });
  keep(account, { avatar: res.avatar ?? null });
}

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** Uploads a picture made by photo.js and shows it at once. */
export async function uploadAvatar(blob) {
  const account = user.peek()?.id;
  const res = await api.post('/api/profile/avatar', { image: await toBase64(blob) });
  if (user.peek()?.id !== account) return;
  showPhoto(res.user, blob);
  keep(account, { avatar: res.user.avatar });
}

/** Results of the month on the 1st: → { on, by }. */
export const saveMonthly = async (on) => (await api.patch('/api/profile', { monthly: on })).monthly;

/** Presets of reminders: { daily?, remind? } → the whole profile. */
export const saveProfile = (patch) => api.patch('/api/profile', patch);

/** { on?, hour?, tz? } → the saved settings of the daily Telegram message. */
export async function saveDaily(daily) {
  return (await api.patch('/api/profile', { daily })).daily;
}
