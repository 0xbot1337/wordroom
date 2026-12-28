// Offline downloads (ARCHITECTURE §8): a level's file, its detail chunks and its audio clips go
// into caches of their own ('wr-offline-data', 'wr-offline-audio') that have no expiration, so the
// runtime caches' limits (wr-audio: 3 000 clips, purge on quota errors) never evict them. The
// service worker's data and audio routes look into every cache first (vite.config.js), so the
// downloaded files are served offline. Downloads bypass the service worker routes (?dl=1) so
// files are not stored twice. Each level records the data version and the files it saved, so an
// update of the dictionary shows «Есть обновление» and the old files are removed.
import { getLevel, getManifest, levelFiles, dataUrl, optionalFile } from './data.js';
import { settings, offlineMeta, updateOfflineMeta } from './store.js';
import { NEURAL_VOICES } from './speech.js';
import { formatNumber } from './labels.js';

export const CACHE_DATA = 'wr-offline-data';
export const CACHE_AUDIO = 'wr-offline-audio';
/** Runtime caches filled while browsing (service worker), cleared by «Удалить скачанное». */
export const RUNTIME_CACHES = ['wr-data', 'wr-audio'];
/** Files every offline level needs besides its own: word lookup and the clip index. */
export const SHARED_FILES = ['search', 'audio', 'colloc', 'phrasal', 'forms', 'gloss', 'lessons', 'extra', 'exams', 'reading', 'prepositions'];

export const offlineSupported = () => typeof caches !== 'undefined' && typeof fetch !== 'undefined';

const audioUrl = (voice, hash) => new URL(`audio/${voice}/${hash}.mp3`, document.baseURI).href;

/** URL the service worker does not route (its patterns end at .json / .mp3), so the file is fetched once. */
export const bypassUrl = (url) => `${url}${url.includes('?') ? '&' : '?'}dl=1`;

/** Data files shared by every level (search.json, audio.json), as URLs. */
export async function sharedPlan() {
  const m = await getManifest();
  return SHARED_FILES.map((k) => m.files?.[k]).filter(Boolean).map((f) => dataUrl(f));
}

/** Everything one level needs offline: { data: [url], audio: [url], shared: [url], version }. */
export async function levelPlan(level, voice = settings.value.voice) {
  const m = await getManifest();
  const files = await levelFiles(level);
  const texts = (await optionalFile('reading').catch(() => null))?.files?.[level];
  const data = [...files, ...(texts ? [texts] : [])].map((f) => dataUrl(f));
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
  return { data, audio, shared: await sharedPlan(), version: m.version ?? null };
}

/**
 * Downloads a level for offline use.
 * onProgress({ done, total, failed, bytes }) is called after every file.
 * Options: { voice, signal (AbortSignal), concurrency }.
 * Resolves { total, failed, bytes }. Files already in the offline caches are skipped.
 */
export async function downloadLevel(level, onProgress = () => {}, { voice = settings.value.voice, signal, concurrency = 6 } = {}) {
  if (!offlineSupported()) throw new Error('Этот браузер не умеет сохранять данные для офлайна.');
  const plan = await levelPlan(level, voice);
  const tasks = [
    ...[...plan.data, ...plan.shared].map((u) => [CACHE_DATA, u]),
    ...plan.audio.map((u) => [CACHE_AUDIO, u]),
  ];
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
          const res = await fetch(bypassUrl(url), { signal });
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
  // Files of an earlier download of this level that the current data no longer uses.
  const old = offlineMeta.value.levels?.[level]?.data || [];
  const keep = new Set(plan.data);
  await Promise.all(old.filter((u) => !keep.has(u)).map((u) => opened[CACHE_DATA].delete(u)));
  updateOfflineMeta((m) => ({
    levels: {
      ...(m.levels || {}),
      [level]: { date: Date.now(), voice, files: state.total, failed: state.failed, version: plan.version, data: plan.data },
    },
  }));
  return { total: state.total, failed: state.failed, bytes: state.bytes };
}

/** Pure: was the level downloaded from another data version than `version`? */
export const levelOutdated = (meta, version) => Boolean(meta?.version && version && meta.version !== version);

/** How much of a level is cached: { cached, total }. */
export async function levelStatus(level, voice = settings.value.voice) {
  if (!offlineSupported()) return { cached: 0, total: 0 };
  const plan = await levelPlan(level, voice);
  const data = await caches.open(CACHE_DATA);
  const audio = await caches.open(CACHE_AUDIO);
  let cached = 0;
  for (const u of [...plan.data, ...plan.shared]) if (await data.match(u)) cached++;
  for (const u of plan.audio) if (await audio.match(u)) cached++;
  return { cached, total: plan.data.length + plan.shared.length + plan.audio.length };
}

/** Removes a downloaded level (shared files go with the last level). */
export async function removeLevel(level, voice = settings.value.voice) {
  if (!offlineSupported()) return;
  const plan = await levelPlan(level, voice);
  const data = await caches.open(CACHE_DATA);
  const audio = await caches.open(CACHE_AUDIO);
  const recorded = offlineMeta.value.levels?.[level]?.data || [];
  const others = Object.keys(offlineMeta.value.levels || {}).filter((l) => l !== level);
  const dataUrls = [...new Set([...plan.data, ...recorded, ...(others.length ? [] : plan.shared)])];
  await Promise.all([...dataUrls.map((u) => data.delete(u)), ...plan.audio.map((u) => audio.delete(u))]);
  updateOfflineMeta((m) => {
    const levels = { ...(m.levels || {}) };
    delete levels[level];
    return { levels };
  });
}

/** Deletes every offline and runtime data/audio cache. */
export async function clearOfflineCaches() {
  if (!offlineSupported()) return;
  await Promise.all([CACHE_DATA, CACHE_AUDIO, ...RUNTIME_CACHES].map((n) => caches.delete(n)));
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
