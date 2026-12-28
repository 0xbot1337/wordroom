// Pronunciation: neural clips (audio/<voice>/<hash>.mp3) with device speechSynthesis fallback.
// Clip lookup: explicit `clip` (level rows carry `audio`) → audio.json byId[id] → byText[audioKey(en)].
// Clips are fetched whole (not streamed) so the service worker caches them for offline use.
import { signal } from '@preact/signals';
import { settings } from './store.js';
import { getAudio } from './data.js';
import { audioKey } from './normalize.js';
import { toast } from './toast.js';

export const NEURAL_VOICES = ['heart', 'bella'];
export const RATES = [0.75, 0.85, 1, 1.1, 1.25];

/** True while something is playing. */
export const isPlaying = signal(false);
/** id or text of what is playing now (AudioButton compares with its own). */
export const playingKey = signal(null);
/** English device voices, best first: [{ key, name, lang, local, voice }]. */
export const deviceVoices = signal([]);

const hasWindow = typeof window !== 'undefined';
const synth = () => (hasWindow && 'speechSynthesis' in window ? window.speechSynthesis : null);

let serial = 0;
let audioEl = null;
const blobUrls = new Map(); // url → objectURL (LRU, 60)

/** Settings value for a device voice. */
export const voiceKey = (v) => `device:${v.voiceURI || `${v.name}|${v.lang}`}`;

/** Ranks English voices like the old site: natural/neural 100, enhanced/premium 80, google 60, +10 remote, +5 default. */
export function rankVoices(voices = []) {
  const score = (v) => {
    const n = String(v.name || '').toLowerCase();
    let s = 0;
    if (/natural|neural/.test(n)) s += 100;
    else if (/enhanced|premium/.test(n)) s += 80;
    else if (/google/.test(n)) s += 60;
    if (v.localService === false) s += 10;
    if (v.default) s += 5;
    if (/^en[-_]us/i.test(v.lang || '')) s += 3;
    return s;
  };
  return voices
    .filter((v) => /^en([-_]|$)/i.test(v.lang || ''))
    .map((v) => ({ v, s: score(v) }))
    .sort((a, b) => b.s - a.s || String(a.v.name).localeCompare(String(b.v.name)))
    .map(({ v }) => v);
}

/** Reads device voices into `deviceVoices` and keeps them fresh. */
export function initVoices() {
  const s = synth();
  if (!s) return;
  const read = () => {
    deviceVoices.value = rankVoices(s.getVoices()).map((v) => ({
      key: voiceKey(v), name: v.name, lang: v.lang, local: v.localService !== false, voice: v,
    }));
  };
  read();
  if (!initVoices.bound) {
    initVoices.bound = true;
    s.addEventListener?.('voiceschanged', read);
  }
}

export const speechAvailable = () => hasWindow && (typeof Audio !== 'undefined' || Boolean(synth()));

/** Is there an English device voice (speechSynthesis)? Sentences always need one. */
export const hasEnglishDeviceVoice = () => hasWindow && Boolean(synth()) && deviceVoices.value.length > 0;

/** Will the learner's neural voice be used (not a device voice)? */
export const neuralVoiceOn = () => hasWindow && typeof Audio !== 'undefined' && NEURAL_VOICES.includes(settings.value.voice ?? 'heart');

/**
 * Can this word actually be heard? A neural clip (item.audio, or audio.json when `audioIndex` is
 * given) with a neural voice selected, or any English device voice. Listening steps fall back to
 * reading exercises when this is false, so nobody is rated «Снова» for a silent card.
 */
export function canHear(item, audioIndex = null) {
  if (!hasWindow) return false;
  if (hasEnglishDeviceVoice()) return true;
  if (!neuralVoiceOn() || !item) return false;
  if (item.audio) return true;
  if (!audioIndex || item.collection === 'custom') return false;
  return Boolean((item.id && audioIndex.byId?.[item.id]) || (item.en && audioIndex.byText?.[audioKey(item.en)]));
}

function report(message, onError) {
  if (onError) onError(message);
  else toast(message, { tone: 'error', id: 'speech', duration: 5000 });
}

function setPlaying(key) {
  isPlaying.value = key != null;
  playingKey.value = key ?? null;
}

/** Stops any clip or device speech. */
export function stop() {
  serial++;
  if (audioEl) {
    audioEl.onended = audioEl.onerror = null;
    try { audioEl.pause(); } catch { /* ignore */ }
    audioEl.removeAttribute('src');
    audioEl = null;
  }
  const s = synth();
  if (s && (s.speaking || s.pending)) s.cancel();
  setPlaying(null);
}

async function clipUrl(voice, hash) {
  const url = new URL(`audio/${voice}/${hash}.mp3`, document.baseURI).href;
  if (blobUrls.has(url)) {
    const v = blobUrls.get(url);
    blobUrls.delete(url);
    blobUrls.set(url, v);
    return v;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const obj = URL.createObjectURL(await res.blob());
  blobUrls.set(url, obj);
  if (blobUrls.size > 60) {
    const [oldUrl, oldObj] = blobUrls.entries().next().value;
    blobUrls.delete(oldUrl);
    URL.revokeObjectURL(oldObj);
  }
  return obj;
}

async function playClip(hash, voice, rate, token, key) {
  const src = await clipUrl(voice, hash);
  if (token !== serial) return;
  const el = new Audio(src);
  audioEl = el;
  el.playbackRate = rate;
  el.preservesPitch = true;
  el.onended = () => { if (token === serial) setPlaying(null); };
  setPlaying(key);
  await el.play();
}

function pickDeviceVoice(setting) {
  if (setting && typeof setting==='object') return synth()?.getVoices().find(v=>v.voiceURI===setting.voiceURI && v.localService===setting.localService && v.lang===setting.lang) ?? null;
  const s = synth();
  if (!s) return null;
  const voices = rankVoices(s.getVoices());
  if (typeof setting === 'string' && setting.startsWith('device:')) {
    const found = voices.find((v) => voiceKey(v) === setting);
    if (found) return found;
  }
  return voices[0] ?? null;
}

function speakDevice(text, { rate = 1, pitch = 1, voice, token, key, onError }) {
  const s = synth();
  if (!s || typeof SpeechSynthesisUtterance === 'undefined') {
    report('Озвучка недоступна в этом браузере.', onError);
    return Promise.resolve(false);
  }
  const clean = String(text || '').replace(/\.\.\.|…/g, ', ').trim();
  if (!clean) return Promise.resolve(false);
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(clean);
    const v = pickDeviceVoice(voice);
    if(voice && typeof voice==='object' && !v){ report('Выбранный голос недоступен.',onError);resolve(false);return; }
    if (v) u.voice = v;
    u.lang = v?.lang || 'en-US';
    u.rate = rate;
    u.pitch = pitch;
    u.onend = () => { if (token === serial) setPlaying(null); resolve(true); };
    u.onerror = (e) => {
      if (token === serial) setPlaying(null);
      if (!['canceled', 'interrupted'].includes(e?.error)) report('Голос устройства недоступен. Проверь настройки речи в системе или выбери нейроголос.', onError);
      resolve(false);
    };
    setPlaying(key);
    s.speak(u);
  });
}

/**
 * Plays a word. play({ id, text, clip?, voice?, rate?, onError? }).
 * `text` is the English headword (used for byText lookup and device fallback).
 * Resolves true when something started playing.
 */
export async function play({ id = null, text = '', clip = null, voice, rate, onError } = {}) {
  stop();
  const token = serial;
  const v = voice ?? settings.value.voice ?? 'heart';
  const r = Number(rate ?? settings.value.rate ?? 1) || 1;
  const key = id ?? text;
  if (NEURAL_VOICES.includes(v) && typeof Audio !== 'undefined') {
    let hash = clip;
    if (!hash) {
      try {
        const a = await getAudio();
        hash = (id && a?.byId?.[id]) || (text && a?.byText?.[audioKey(text)]) || null;
      } catch { /* no audio.json: device voice */ }
    }
    if (token !== serial) return false;
    if (hash) {
      try {
        await playClip(hash, v, r, token, key);
        return true;
      } catch (err) {
        if (token !== serial || err?.name === 'AbortError') return false;
        if (err?.name === 'NotAllowedError') { setPlaying(null); return false; }
        report('Нейроголос не загрузился. Используется голос устройства.', onError);
      }
    }
  }
  if (token !== serial) return false;
  return speakDevice(text, { rate: r, voice: v, token, key, onError });
}

/** Plays the voice sample from audio.json (settings preview). */
export async function playSample({ voice, rate, onError } = {}) {
  let hash = null;
  try { hash = (await getAudio())?.sample ?? null; } catch { /* ignore */ }
  return play({ id: '__sample__', text: 'I practise English every day, and it gets easier.', clip: hash, voice, rate, onError });
}

/** Example sentences always use the device voice (there are no sentence clips). */
export function playSentence(text, { rate, pitch, onError, key, selectedVoice } = {}) {
  stop();
  const token = serial;
  const v = selectedVoice ?? settings.value.voice;
  return speakDevice(text, { rate: Number(rate ?? settings.value.rate ?? 1) || 1, pitch, voice: v, token, key: key ?? text, onError });
}

if (hasWindow) window.addEventListener('pagehide', () => stop());
