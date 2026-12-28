// The device this tab runs on, and the visits the server keeps for a signed-in learner (server/src/routes/visits.js).
import { api, detectServer } from './api.js';
import { isTelegram } from './telegram.js';
import { isSignedIn } from './store.js';

const again = 30 * 60_000;
let last = 0;

/** What the browser tells about itself; nothing is measured or guessed. */
export function thisDevice() {
  const nav = globalThis.navigator ?? {};
  const standalone = globalThis.matchMedia?.('(display-mode: standalone)').matches || nav.standalone === true;
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''; } catch { /* old browser */ }
  const { width, height } = globalThis.screen ?? {};
  return { app: isTelegram.peek() ? 'telegram' : standalone ? 'pwa' : 'browser', lang: String(nav.language ?? '').slice(0, 35), tz: tz.slice(0, 64), ...(width >= 10 && height >= 10 && { screen: `${Math.round(width)}x${Math.round(height)}` }) };
}

export async function reportVisit(now = Date.now()) {
  if (!isSignedIn.peek() || now - last < again || globalThis.document?.visibilityState === 'hidden') return;
  last = now;
  try { if (await detectServer()) await api.post('/api/visits', thisDevice()); else last = 0; } catch { last = 0; }
}
