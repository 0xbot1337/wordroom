// Keep page boundaries at whitespace (prefer sentence endings). The original
// text can be reconstructed by joining the pages, even with no final newline.
export function readingPages(text, size = 900) {
  const pages = [];
  let start = 0;
  while (text.length - start > size) {
    const chunk = text.slice(start,start+size);
    const sentence = Math.max(chunk.lastIndexOf('. '),chunk.lastIndexOf('? '),chunk.lastIndexOf('! '),chunk.lastIndexOf('\n'));
    let end = sentence >= size/2 ? sentence : Math.max(chunk.lastIndexOf(' '),chunk.lastIndexOf('\n'),chunk.lastIndexOf('\t'));
    if (end < 0) {
      // Very long single token. Don't split a surrogate pair.
      end = size - (/[\uD800-\uDBFF]$/.test(chunk) ? 2 : 1);
    }
    const next = start + end + 1;
    pages.push(text.slice(start,next));
    start = next;
  }
  pages.push(text.slice(start));
  return pages;
}

import { user } from '../../lib/store.js';
const storageKey = () => 'wordroom.de.personal:'+(user.peek()?.id??'guest');
export function resumeReading() {
  const key=storageKey();
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (typeof saved?.text === 'string' && Number.isSafeInteger(saved.page) && saved.page >= 0) return saved;
  } catch { /* Storage may be disabled or corrupt. */ }
  return {text:'',page:0};
}

export function saveReading(text, page) {
  const key=storageKey();
  try {
    if (text) sessionStorage.setItem(key,JSON.stringify({text,page}));
    else sessionStorage.removeItem(key);
    return true;
  } catch {
    // Don't restore a stale or cleared text after a quota failure.
    try { sessionStorage.removeItem(key); } catch { /* blocked */ }
    return false;
  }
}

export function localGermanVoice() {
  try {
    return window.SpeechSynthesisUtterance && window.speechSynthesis?.getVoices?.()
      .find(v => v.localService === true && /^de(?:[-_]|$)/i.test(v.lang));
  } catch { return undefined; }
}

export function speakLocally(text, fail) {
  const voice = localGermanVoice();
  if (!voice) return fail();
  try {
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.lang = voice.lang;
    utterance.voice = voice;
    utterance.rate = .88;
    utterance.onerror = e => {
      if (!['interrupted','canceled'].includes(e.error)) fail();
    };
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  } catch { fail(); }
}
