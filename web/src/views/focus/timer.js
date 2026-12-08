// Focus timer in a module (keeps running while the panel is closed). Deadline-based like the
// old site: remaining = ceil((deadline − now) / 1000), checked every 250 ms and when the tab
// becomes visible. The chosen duration is saved in focus.duration; a finished session adds
// one to focus.days[day].focusSessions (the day the session started).
import { signal } from '@preact/signals';
import { focus, updateFocus } from '../../lib/store.js';
import { dayKey } from '../../lib/date.js';
import { toast } from '../../lib/toast.js';
import { normalizeDuration, remainingFrom, addSession } from './focus-logic.js';

const initial = () => {
  const total = normalizeDuration(focus.value.duration) * 60;
  return { total, remaining: total, running: false, deadline: 0, day: null };
};

/** { total, remaining, running, deadline, day } in seconds / ms. */
export const timer = signal(initial());

let ticker = null;
let listening = false;

const set = (patch) => { timer.value = { ...timer.value, ...patch }; };

function onVisible() {
  if (typeof document === 'undefined' || document.visibilityState === 'visible') tick();
}

function startTicking() {
  clearInterval(ticker);
  ticker = setInterval(tick, 250);
  if (!listening && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisible);
    listening = true;
  }
}

function stopTicking() {
  clearInterval(ticker);
  ticker = null;
  if (listening) {
    document.removeEventListener('visibilitychange', onVisible);
    listening = false;
  }
}

/** Recomputes the remaining time; finishes the session at 0. */
export function tick(now = Date.now()) {
  const t = timer.value;
  if (!t.running) return;
  const remaining = remainingFrom(t.deadline, now);
  if (remaining > 0) {
    if (remaining !== t.remaining) set({ remaining });
    return;
  }
  stopTicking();
  const day = t.day || dayKey();
  set({ remaining: 0, running: false, deadline: 0, day: null });
  updateFocus((f) => ({ days: addSession(f.days, day) }));
  toast('Время фокуса завершено. Сделай небольшой перерыв.', { tone: 'success', id: 'focus-timer', duration: 8000 });
}

export function start(now = Date.now()) {
  const t = timer.value;
  if (t.running) return;
  const remaining = t.remaining > 0 ? t.remaining : t.total; // «Ещё один подход» starts over
  set({ running: true, remaining, deadline: now + remaining * 1000, day: t.day || dayKey(new Date(now)) });
  startTicking();
}

export function pauseTimer(now = Date.now()) {
  const t = timer.value;
  if (!t.running) return;
  stopTicking();
  set({ running: false, remaining: remainingFrom(t.deadline, now), deadline: 0 });
}

export function toggleTimer() {
  if (timer.value.running) {
    pauseTimer();
    toast('Таймер на паузе.', { id: 'focus-timer' });
  } else {
    start();
  }
}

export function resetTimer({ silent = false } = {}) {
  stopTicking();
  const total = timer.value.total;
  set({ running: false, remaining: total, deadline: 0, day: null });
  if (!silent) toast('Таймер сброшен.', { id: 'focus-timer' });
}

/** Picks 15 / 25 / 45 minutes: stops and resets the timer and remembers the choice. */
export function setDuration(minutes) {
  const m = normalizeDuration(minutes);
  stopTicking();
  timer.value = { total: m * 60, remaining: m * 60, running: false, deadline: 0, day: null };
  if (normalizeDuration(focus.value.duration) !== m) updateFocus({ duration: m });
}

/** Syncs the idle timer with focus.duration (it may arrive later from migration or sync). */
export function syncIdleDuration() {
  const t = timer.value;
  const total = normalizeDuration(focus.value.duration) * 60;
  if (!t.running && t.remaining === t.total && t.total !== total) timer.value = { ...t, total, remaining: total };
}

/** Test helper. */
export function __resetTimer() {
  stopTicking();
  timer.value = initial();
}
