// Local calendar helpers. Day keys are local 'YYYY-MM-DD' strings (never UTC).
// Day arithmetic goes through local noon so DST changes never shift the date.

const pad = (n) => String(n).padStart(2, '0');

/** Local day key for a Date / ms / ISO string. */
export function dayKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Date at local noon of a day key. */
export function parseDay(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

/** Day key + n days. */
export function addDays(key, n) {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

/** Whole days from key a to key b (b - a). */
export function daysBetween(a, b) {
  return Math.round((parseDay(b) - parseDay(a)) / 86_400_000);
}

export function startOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

/** Local midnight (start) of a day key as a Date. */
export function dayStart(key) {
  const d = parseDay(key);
  d.setHours(0, 0, 0, 0);
  return d;
}

export const isValidDayKey = (key) => typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && !Number.isNaN(parseDay(key).getTime());

const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];

/** «7 декабря» (adds the year when it differs from the current one). */
export function formatDay(date = new Date(), now = new Date()) {
  const d = typeof date === 'string' && isValidDayKey(date) ? parseDay(date) : new Date(date);
  const base = `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/** «понедельник, 7 декабря». */
export function formatWeekday(date = new Date(), now = new Date()) {
  const d = new Date(date);
  return `${WEEKDAYS[d.getDay()]}, ${formatDay(d, now)}`;
}

/** Relative day in Russian for due dates: «сегодня», «завтра», «через 5 дней», «3 дня назад». */
export function relativeDay(key, today = dayKey()) {
  const diff = daysBetween(today, key);
  if (diff === 0) return 'сегодня';
  if (diff === 1) return 'завтра';
  if (diff === -1) return 'вчера';
  const n = Math.abs(diff);
  const word = n % 10 === 1 && n % 100 !== 11 ? 'день' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'дня' : 'дней';
  return diff > 0 ? `через ${n} ${word}` : `${n} ${word} назад`;
}

/** «m:ss» for timers. */
export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}
