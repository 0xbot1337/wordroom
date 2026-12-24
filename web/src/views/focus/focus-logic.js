// Pure data and helpers for the «Фокус» panel: the four legacy tracks (spec/legacy-shell.md §3),
// timer durations (§10) and notes (§11, stored in the `focus` key, newest first).
import { plural } from '../../lib/labels.js';

export const TRACKS = [
  { id: 'quiet', title: 'Тихий фокус', genre: 'Эмбиент', src: 'music/quiet.mp3', duration: 120 },
  { id: 'steady', title: 'Ровный ритм', genre: 'Мягкий бит', src: 'music/steady.mp3', duration: 106.667 },
  { id: 'deep', title: 'Глубокая работа', genre: 'Электроника', src: 'music/deep.mp3', duration: 91.429 },
  { id: 'evening', title: 'Вечерний поток', genre: 'Пиано', src: 'music/evening.mp3', duration: 112.941 },
];

export const DEFAULT_MUSIC = Object.freeze({ track: 'quiet', volume: 0.45 });
export const DURATIONS = [15, 25, 45, 60, 90];
export const NOTE_MAX = 2000;
export const NOTES_LIMIT = 500;
/** Byte budget of all notes: the whole `focus` object must stay under the sync limit (64 KB per value). */
export const NOTES_BYTES = 40_000;

const utf8 = (t) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(t).length : t.length * 3);

/** Keeps the newest notes (list is newest first) within NOTES_LIMIT and NOTES_BYTES. */
export function fitNotes(list) {
  const out = [];
  let bytes = 2;
  for (const n of Array.isArray(list) ? list : []) {
    if (out.length >= NOTES_LIMIT) break;
    bytes += utf8(JSON.stringify(n)) + 1;
    if (bytes > NOTES_BYTES && out.length) break;
    out.push(n);
  }
  return out;
}
/** Volume factor while a study session runs (pronunciation clips must stay clear). */
export const SESSION_DUCK = 0.35;

export const trackIndex = (id) => Math.max(0, TRACKS.findIndex((t) => t.id === id));
export const trackById = (id) => TRACKS[trackIndex(id)];

/** Next/previous track id, wrapping around. */
export const stepTrack = (id, delta) => TRACKS[(trackIndex(id) + delta + TRACKS.length) % TRACKS.length].id;

export const clampVolume = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(Math.min(1, Math.max(0, n)) * 100) / 100 : DEFAULT_MUSIC.volume;
};

/** settings.music normalized: known track, volume 0..1. */
export function normalizeMusic(music) {
  const m = music && typeof music === 'object' ? music : {};
  return { track: TRACKS.some((t) => t.id === m.track) ? m.track : DEFAULT_MUSIC.track, volume: m.volume == null ? DEFAULT_MUSIC.volume : clampVolume(m.volume) };
}

export const normalizeDuration = (d) => (Number.isInteger(Number(d)) && Number(d)>=1 && Number(d)<=240 ? Number(d) : 25);

/** Seconds left from a deadline (ms); never negative. */
export const remainingFrom = (deadline, now = Date.now()) => Math.max(0, Math.ceil((deadline - now) / 1000));

/** «24:05» */
export function clock(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** «Осталось 24 минуты 5 секунд» for screen readers. */
export function clockLabel(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `Осталось ${m} ${plural(m, ['минута', 'минуты', 'минут'])} ${r} ${plural(r, ['секунда', 'секунды', 'секунд'])}`;
}

/** Timer phase → { status, action } texts (legacy wording). */
export function timerTexts({ running, remaining, total }) {
  if (running) return { status: 'Время для английского', action: 'Пауза' };
  if (remaining <= 0) return { status: 'Отличная работа', action: 'Ещё один подход' };
  if (remaining < total) return { status: 'Можно выдохнуть', action: 'Продолжить' };
  return { status: 'Режим фокуса', action: 'Начать фокус' };
}

/** Focus sessions finished on a day (legacy `days[YYYY-MM-DD].focusSessions`). */
export const sessionsOn = (days, day) => Number(days?.[day]?.focusSessions) || 0;

/** days with one more finished session on `day`. */
export const addSession = (days, day) => ({ ...(days || {}), [day]: { ...(days?.[day] || {}), focusSessions: sessionsOn(days, day) + 1 } });

/** Validates note text: '' when fine, otherwise a message. */
export function noteError(text) {
  const t = String(text ?? '').trim();
  if (!t) return 'Напиши хотя бы одно слово.';
  if (t.length > NOTE_MAX) return `Заметка длиннее ${NOTE_MAX} символов. Сократи её.`;
  return '';
}

/** New notes list with `text` on top (newest first, capped). */
export const addNote = (notes, text, now = new Date()) =>
  fitNotes([{ text: String(text).trim(), created: now.toISOString() }, ...(Array.isArray(notes) ? notes : [])]);

export const removeNoteAt = (notes, index) => (Array.isArray(notes) ? notes.filter((_, i) => i !== index) : []);

/** Puts a deleted note back at its old position (undo). */
export function restoreNote(notes, note, index) {
  const list = Array.isArray(notes) ? [...notes] : [];
  list.splice(Math.min(Math.max(0, index), list.length), 0, note);
  return fitNotes(list);
}

/** «3 декабря» / «сегодня, 14:05» for a note date. */
export function noteDate(iso, now = new Date()) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `сегодня, ${time}`;
  const opts = { day: 'numeric', month: 'long' };
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString('ru-RU', opts);
}
