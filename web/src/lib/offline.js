// Offline downloads (ARCHITECTURE §8): a level's file, its detail chunks and its audio clips
// are put into the same Cache Storage caches the service worker reads with CacheFirst
// ('wr-data', 'wr-audio' — see vite.config.js), so they work without a network afterwards.
import { getLevel, levelFiles, dataUrl } from './data.js';
import { settings, offlineMeta, updateOfflineMeta } from './store.js';
import { NEURAL_VOICES } from './speech.js';
import { formatNumber } from './labels.js';

export const CACHE_DATA = 'wr-data';
export const CACHE_AUDIO = 'wr-audio';

export const offlineSupported = () => typeof caches !== 'undefined' && typeof fetch !== 'undefined';

const audioUrl = (voice, hash) => new URL(`audio/${voice}/${hash}.mp3`, document.baseURI).href;

/** Everything one level needs offline: { data: [url], audio: [url] }. */
export async function levelPlan(level, voice = settings.value.voice) {
  const files = await levelFiles(level);
  const data = files.map((f) => dataUrl(f));
  const audio = [];
  if (NEURAL_VOICES.includes(voice)) {
    const lvl = await getLevel(level);
    const seen = new Set();
    for (const w of lvl.words || []) {
      if (w.audio && !seen.has(w.audio)) {
        seen.add(w.audio);
        audio.push(audioUrl(voice, w.audio));
      }
    }
  }
  return { data, audio };
}

/**
 * Downloads a level for offline use.
 * onProgress({ done, total, failed, bytes }) is called after every file.
 * Options: { voice, signal (AbortSignal), concurrency }.
 * Resolves { total, failed, bytes }. Already cached files are skipped.
 */
export async function downloadLevel(level, onProgress = () => {}, { voice = settings.value.voice, signal, concurrency = 6 } = {}) {
  if (!offlineSupported()) throw new Error('Этот браузер не умеет сохранять данные для офлайна.');
  const plan = await levelPlan(level, voice);
  const tasks = [...plan.data.map((u) => [CACHE_DATA, u]), ...plan.audio.map((u) => [CACHE_AUDIO, u])];
  const opened = { [CACHE_DATA]: await caches.open(CACHE_DATA), [CACHE_AUDIO]: await caches.open(CACHE_AUDIO) };
  const state = { done: 0, total: tasks.length, failed: 0, bytes: 0 };
  onProgress({ ...state });
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      const [name, url] = tasks[next++];
      const cache = opened[name];
      try {
        if (!(await cache.match(url))) {
          const res = await fetch(url, { signal });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const blob = await res.clone().blob();
          state.bytes += blob.size;
          await cache.put(url, res);
        }
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        state.failed++;
      }
      state.done++;
      onProgress({ ...state });
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length || 1) }, worker));
  updateOfflineMeta((m) => ({
    levels: { ...(m.levels || {}), [level]: { date: Date.now(), voice, files: state.total, failed: state.failed } },
  }));
  return { total: state.total, failed: state.failed, bytes: state.bytes };
}

/** How much of a level is cached: { cached, total }. */
export async function levelStatus(level, voice = settings.value.voice) {
  if (!offlineSupported()) return { cached: 0, total: 0 };
  const plan = await levelPlan(level, voice);
  const data = await caches.open(CACHE_DATA);
  const audio = await caches.open(CACHE_AUDIO);
  let cached = 0;
  for (const u of plan.data) if (await data.match(u)) cached++;
  for (const u of plan.audio) if (await audio.match(u)) cached++;
  return { cached, total: plan.data.length + plan.audio.length };
}

/** Removes a downloaded level (keeps files the app shell precached). */
export async function removeLevel(level, voice = settings.value.voice) {
  if (!offlineSupported()) return;
  const plan = await levelPlan(level, voice);
  const data = await caches.open(CACHE_DATA);
  const audio = await caches.open(CACHE_AUDIO);
  await Promise.all([...plan.data.map((u) => data.delete(u)), ...plan.audio.map((u) => audio.delete(u))]);
  updateOfflineMeta((m) => {
    const levels = { ...(m.levels || {}) };
    delete levels[level];
    return { levels };
  });
}

/** Levels marked as downloaded on this device. */
export const downloadedLevels = () => offlineMeta.value.levels || {};

/** { usage, quota } in bytes, or null when unsupported. */
export async function storageEstimate() {
  try {
    if (!navigator.storage?.estimate) return null;
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    return { usage, quota };
  } catch {
    return null;
  }
}

/** Asks the browser not to evict our data. Resolves true when granted. */
export async function requestPersist() {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted?.()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function isPersisted() {
  try { return Boolean(await navigator.storage?.persisted?.()); } catch { return false; }
}

/** «12,4 МБ» */
export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} Б`;
  if (n < 1024 ** 2) return `${formatNumber(Math.round(n / 102.4) / 10)} КБ`;
  if (n < 1024 ** 3) return `${formatNumber(Math.round(n / 1024 ** 2 * 10) / 10)} МБ`;
  return `${formatNumber(Math.round(n / 1024 ** 3 * 10) / 10)} ГБ`;
}
