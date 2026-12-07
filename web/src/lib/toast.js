// Non-blocking notifications. Rendered by components/ToastHost.jsx (aria-live polite).
import { signal } from '@preact/signals';

export const toasts = signal([]);

let seq = 0;
const timers = new Map();

/**
 * Shows a toast. Returns its id.
 *   toast('Карточка сохранена')
 *   toast('Доступно обновление', { action: { label: 'Обновить', onClick }, duration: Infinity })
 * tone: 'info' | 'success' | 'error'. duration in ms (Infinity = until dismissed).
 * A toast with the same `id` replaces the previous one.
 */
export function toast(message, { tone = 'info', duration = 4000, action = null, id = null } = {}) {
  const tid = id ?? `t${++seq}`;
  const item = { id: tid, message, tone, action, duration };
  const rest = toasts.value.filter((t) => t.id !== tid);
  toasts.value = [...rest, item].slice(-3);
  schedule(tid, duration);
  return tid;
}

function schedule(id, duration) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  if (Number.isFinite(duration) && duration > 0) timers.set(id, setTimeout(() => dismiss(id), duration));
}

export function dismiss(id) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  toasts.value = toasts.value.filter((t) => t.id !== id);
}

/** Pauses auto-dismiss (hover/focus); resume restarts the full duration. */
export function pause(id) {
  clearTimeout(timers.get(id));
  timers.delete(id);
}

export function resume(id) {
  const t = toasts.value.find((x) => x.id === id);
  if (t) schedule(id, t.duration);
}

export const toastError = (message, opts) => toast(message, { tone: 'error', duration: 6000, ...opts });
export const toastSuccess = (message, opts) => toast(message, { tone: 'success', ...opts });
