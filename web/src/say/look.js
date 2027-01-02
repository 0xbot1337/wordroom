// The code of «Wordroom 2.0» that every page needs: its styles and its header. Loaded by ./state.js.
import './tokens.css';
import './dashboard.css';
import './glass.css';
import './site.css';

export { SayHeader } from './Header.jsx';

const files = Object.values(import.meta.glob(['./*.webp', './*.ttf'], { eager: true, query: '?url', import: 'default' }));

/** The pictures and fonts are too big for the first download of the site: kept for work offline once the look is on. */
let kept = false;
export async function keepOffline() {
  if (kept || !import.meta.env.PROD || typeof caches === 'undefined') return;
  kept = true;
  const cache = await caches.open('wr-look'); // the service worker reads it, vite.config.js
  const wanted = new Set(files.map((file) => new URL(file, document.baseURI).href));
  for (const { url } of await cache.keys()) if (!wanted.has(url)) await cache.delete(url); // of an earlier version
  for (const url of wanted) if (!(await cache.match(url))) await cache.add(url).catch(() => null);
}
