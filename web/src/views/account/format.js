// Pure text helpers for the profile page.
import { plural } from '../../lib/labels.js';

const time = (d) => d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** «только что», «сегодня в 14:05», «вчера в 09:10», «3 декабря в 18:00», or «ещё не было». */
export function formatSyncTime(ms, now = new Date()) {
  if (!ms) return 'ещё не было';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return 'ещё не было';
  const diff = now.getTime() - d.getTime();
  if (diff >= 0 && diff < 60_000) return 'только что';
  if (sameDay(d, now)) return `сегодня в ${time(d)}`;
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (sameDay(d, y)) return `вчера в ${time(d)}`;
  const opts = { day: 'numeric', month: 'long' };
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return `${d.toLocaleDateString('ru-RU', opts)} в ${time(d)}`;
}

/** Sync state → { tone, title, text } for the sync card. */
export function syncSummary(status, { online = true, pending = 0, now = new Date() } = {}) {
  const pendingText = pending > 0 ? ` Ждут отправки: ${pending} ${plural(pending, ['изменение', 'изменения', 'изменений'])}.` : '';
  const last = formatSyncTime(status?.lastSync, now);
  if (!online || status?.state === 'offline') {
    return { tone: 'warn', title: 'Нет соединения', text: `Прогресс сохранён на устройстве и синхронизируется, когда интернет появится.${pendingText}` };
  }
  if (status?.state === 'syncing') return { tone: 'accent', title: 'Синхронизация…', text: `Последняя синхронизация: ${last}.` };
  if (status?.state === 'error') {
    return { tone: 'bad', title: 'Синхронизация не удалась', text: `${status.error?.message || 'Попробуй ещё раз.'} Последняя удачная: ${last}.${pendingText}` };
  }
  if (!status?.lastSync) return { tone: 'neutral', title: 'Ещё не синхронизировано', text: `Нажми «Синхронизировать сейчас», чтобы отправить прогресс в облако.${pendingText}` };
  return { tone: 'good', title: 'Прогресс синхронизирован', text: `Последняя синхронизация: ${last}.${pendingText}` };
}

/** First letter for the avatar. */
export const initialOf = (name, email) => (Array.from(String(name || email || '?').trim())[0] || '?').toUpperCase();
