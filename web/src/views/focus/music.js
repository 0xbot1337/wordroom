// Focus music player that lives in a module, so music keeps playing when the Focus panel
// unmounts (sheet closed, session mode). Never autoplays: playback starts only from play().
// Track and volume are remembered in settings.music. During a study session the volume is
// lowered so pronunciation clips stay clear. `ended` moves on to the next track (legacy loop).
import { signal, effect } from '@preact/signals';
import { settings, updateSettings } from '../../lib/store.js';
import { inSession } from '../../lib/router.js';
import { TRACKS, trackById, stepTrack, normalizeMusic, clampVolume, SESSION_DUCK } from './focus-logic.js';

/** { playing, loading, error, time } — time in seconds, error is a Russian message or ''. */
export const player = signal({ playing: false, loading: false, error: '', time: 0 });
/** Volume before muting (null when not muted). */
export const mutedFrom = signal(null);

let audio = null;
let serial = 0;
let disposeDuck = null;

const set = (patch) => { player.value = { ...player.value, ...patch }; };
export const music = () => normalizeMusic(settings.value.music);
export const currentTrack = () => trackById(music().track);

const srcUrl = (track) => (typeof document !== 'undefined' ? new URL(track.src, document.baseURI).href : track.src);

function effectiveVolume() {
  return music().volume * (inSession.value ? SESSION_DUCK : 1);
}

// <audio> loads music with Range requests (206), which the service worker cannot cache. After the
// first play, fetch the whole file once: the service worker's music route stores that full
// response, and later plays (also offline) are served from it.
const kept = new Set();
function keepOffline(url) {
  if (!url || kept.has(url) || typeof fetch === 'undefined' || !navigator.serviceWorker?.controller) return;
  kept.add(url);
  fetch(url).then((r) => r.blob()).catch(() => { kept.delete(url); });
}

function ensureAudio() {
  if (audio || typeof Audio === 'undefined') return audio;
  audio = new Audio();
  audio.preload = 'none';
  audio.addEventListener('timeupdate', () => set({ time: audio.currentTime || 0 }));
  audio.addEventListener('playing', () => { set({ playing: true, loading: false, error: '' }); keepOffline(audio.src); });
  audio.addEventListener('pause', () => set({ playing: false, loading: false }));
  audio.addEventListener('ended', () => { selectTrack(stepTrack(music().track, 1), { keepPlaying: true, forcePlay: true }); });
  audio.addEventListener('error', () => {
    if (!audio.getAttribute('src')) return;
    set({ playing: false, loading: false, error: 'Не удалось прочитать трек. Попробуй следующий.' });
  });
  disposeDuck = effect(() => { if (audio) audio.volume = effectiveVolume(); });
  return audio;
}

function load(track) {
  const a = ensureAudio();
  if (!a) return null;
  const url = srcUrl(track);
  if (a.src !== url) {
    a.src = url;
    set({ time: 0 });
  }
  a.volume = effectiveVolume();
  return a;
}

/** Starts the current track (from a user gesture). Resolves true when playing. */
export async function play() {
  const a = load(currentTrack());
  if (!a) { set({ error: 'Этот браузер не умеет проигрывать музыку.' }); return false; }
  const id = ++serial;
  set({ loading: true, error: '' });
  try {
    await a.play();
    if (id === serial) set({ playing: true, loading: false });
    return true;
  } catch (err) {
    if (id !== serial || err?.name === 'AbortError') return false;
    set({ playing: false, loading: false, error: 'Не удалось включить трек. Нажми воспроизведение ещё раз.' });
    return false;
  }
}

export function pause() {
  serial++;
  audio?.pause();
  set({ playing: false, loading: false });
}

export const toggle = () => (player.value.playing || player.value.loading ? (pause(), Promise.resolve(false)) : play());

/** Switches track; keeps playing if music was playing. */
export function selectTrack(id, { keepPlaying = true, forcePlay = false } = {}) {
  const was = player.value.playing || player.value.loading;
  if (!TRACKS.some((t) => t.id === id)) return;
  updateSettings({ music: { ...music(), track: id } });
  set({ time: 0, error: '' });
  if (audio) {
    const a = load(trackById(id));
    a.currentTime = 0;
  }
  if ((was && keepPlaying) || forcePlay) return play();
  return Promise.resolve(false);
}

export const next = () => selectTrack(stepTrack(music().track, 1));
export const prev = () => selectTrack(stepTrack(music().track, -1));

/** Live volume while dragging (no settings write). */
export function previewVolume(v) {
  const vol = clampVolume(v);
  if (audio) audio.volume = vol * (inSession.value ? SESSION_DUCK : 1);
  return vol;
}

/** Saves the volume in settings.music. */
export function setVolume(v) {
  const vol = clampVolume(v);
  mutedFrom.value = null;
  updateSettings({ music: { ...music(), volume: vol } });
  return vol;
}

/** Mute keeps the previous volume and restores it. */
export function toggleMute() {
  if (mutedFrom.value != null) {
    const back = mutedFrom.value || 0.45;
    mutedFrom.value = null;
    updateSettings({ music: { ...music(), volume: back } });
  } else {
    mutedFrom.value = music().volume || 0.45;
    updateSettings({ music: { ...music(), volume: 0 } });
  }
}

/** Test helper: forget the audio element. */
export function __resetMusic() {
  audio?.pause();
  disposeDuck?.();
  disposeDuck = null;
  audio = null;
  serial = 0;
  mutedFrom.value = null;
  player.value = { playing: false, loading: false, error: '', time: 0 };
}
