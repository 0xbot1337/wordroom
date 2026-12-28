// Everything the review log can tell besides the days: hours, weekdays, months, answer times. Pure functions.
import { dayKey } from '../../lib/date.js';

export const WEEKDAYS = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
export const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const capMs = (r) => Math.min(120_000, Math.max(0, Number(r.ms) || 0));
const checked = (r) => (r.mode || 'card') !== 'card';
const bucket = () => ({ n: 0, answers: 0, correct: 0, ms: 0 });
const put = (b, r) => { b.n += 1; b.ms += capMs(r); if (checked(r)) { b.answers += 1; if (r.r > 1) b.correct += 1; } };
export const pctOf = (b) => (b.answers ? Math.round((b.correct / b.answers) * 100) : null);
const top = (list) => list.reduce((best, b) => (b.n > (best?.n ?? 0) ? b : best), null);

/** 'YYYY-MM' of a moment on this device. */
export const monthKey = (date) => dayKey(date).slice(0, 7);
export const monthName = (key) => { const [y, m] = key.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
export const previousMonth = (key) => { const [y, m] = key.split('-').map(Number); return monthKey(new Date(y, m - 2, 1)); };

/** Hours 0–23, weekdays from Monday, and the averages of the whole log. */
export function habits(log = []) {
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, ...bucket() }));
  const weekdays = WEEKDAYS.map((name, i) => ({ name, i, ...bucket() }));
  const days = new Map();
  const times = [];
  for (const r of log) {
    if (!r?.t) continue;
    const d = new Date(r.t);
    put(hours[d.getHours()], r);
    put(weekdays[(d.getDay() + 6) % 7], r);
    const key = dayKey(d);
    if (!days.has(key)) days.set(key, { key, first: r.t, last: r.t, ...bucket() });
    const day = days.get(key);
    put(day, r);
    day.first = Math.min(day.first, r.t); day.last = Math.max(day.last, r.t);
    if (r.ms > 0 && checked(r)) times.push(capMs(r));
  }
  times.sort((a, b) => a - b);
  const all = [...days.values()];
  // Accuracy by the time of day needs enough answers to mean something.
  const sharp = hours.filter((h) => h.answers >= 20).sort((a, b) => pctOf(b) - pctOf(a) || b.answers - a.answers)[0] ?? null;
  return {
    hours, weekdays, topHour: top(hours), topWeekday: top(weekdays), topDay: top(all), sharp,
    answerMs: times.length ? times[Math.floor(times.length / 2)] : null,
    perDay: all.length ? Math.round(all.reduce((s, d) => s + d.n, 0) / all.length) : 0,
    msPerDay: all.length ? all.reduce((s, d) => s + d.ms, 0) / all.length : 0,
    since: log.length ? all.reduce((m, d) => Math.min(m, d.first), Infinity) : null,
  };
}

/** Months with reviews, the newest first: { key, n, days, fresh, words, ms, answers, correct, best, hour, weekday, hard }. */
export function monthTotals(log = []) {
  const months = new Map();
  const seen = new Set();
  for (const r of [...log].filter((x) => x?.t).sort((a, b) => a.t - b.t)) {
    const d = new Date(r.t), key = monthKey(d);
    if (!months.has(key)) months.set(key, { key, list: [], fresh: 0, words: new Set(), days: new Set(), wrong: new Map(), ...bucket() });
    const m = months.get(key);
    put(m, r);
    m.list.push(r); m.words.add(r.k); m.days.add(dayKey(d));
    if (!seen.has(r.k)) { seen.add(r.k); m.fresh += 1; }
    if (r.r === 1) m.wrong.set(r.k, (m.wrong.get(r.k) ?? 0) + 1);
  }
  return [...months.values()].reverse().map(({ list, words, days, wrong, ...m }) => {
    const h = habits(list);
    return { ...m, words: words.size, days: days.size, best: h.topDay, hour: h.topHour, weekday: h.topWeekday, hard: [...wrong].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k) };
  });
}
