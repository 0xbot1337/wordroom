// Fit-to-width type for headwords and answers on study cards.
// Words never break in the middle («contraindicatio / n»): the font shrinks until the longest
// word fits the line, down to a minimum; phrases wrap only between words. Below the minimum,
// hyphenation is the last resort (class `is-tight`, see study.css).
//
//   const ref = useRef(null);
//   useFitText(ref, item.en, { min: 26 });
//   <p ref={ref} class="headword fit-text">{item.en}</p>
//
// The largest size comes from CSS (font-size of the element without an inline style), so the
// design scale stays in study.css; the hook only ever makes the type smaller.
import { useLayoutEffect } from 'preact/hooks';

/** Default smallest size (px) a fitted line may get before hyphenation kicks in. */
export const FIT_MIN = 26;

/**
 * Pure part of the fitting: what font size makes the text fit?
 *   max      — the CSS size (px) the measurements were taken at
 *   min      — the smallest size allowed (px)
 *   avail    — width of the line box (px)
 *   longest  — width of the longest word at `max` (px)
 *   total    — width of the whole text on one line at `max` (px)
 *   words    — number of words
 *   maxLines — phrases may use this many lines before they shrink (default 2)
 * Returns { size, tight }: `tight` means even `min` overflows (hyphenate as a last resort).
 */
export function fitSize({ max, min = FIT_MIN, avail, longest, total = longest, words = 1, maxLines = 2 }) {
  if (!(max > 0) || !(avail > 0) || !(longest > 0)) return { size: max, tight: false };
  const floor = Math.min(min, max);
  let size = max;
  // the longest word must fit on one line (2 % slack for rounding and side bearings)
  if (longest > avail) size = (max * avail * 0.98) / longest;
  // a phrase should not need more than maxLines lines
  if (words > 1 && total > avail * maxLines) size = Math.min(size, (max * avail * maxLines * 0.96) / total);
  if (size >= floor) return { size: round(size), tight: false };
  return { size: floor, tight: (longest * floor) / max > avail };
}

const round = (n) => Math.floor(n * 10) / 10;

/** Widths of the words of `el` at its current font size: { longest, total, words }. */
export function measureWords(el) {
  const doc = el.ownerDocument;
  if (!doc?.createRange) return null;
  // Range rects include CSS transforms (a card mid-flip, an entering step): measure relative
  // to the element's own transformed box so the result is in layout pixels.
  const k = el.offsetWidth > 0 ? el.getBoundingClientRect().width / el.offsetWidth : 0;
  if (!(k > 0.2)) return null;
  const range = doc.createRange();
  const walker = doc.createTreeWalker(el, 4 /* NodeFilter.SHOW_TEXT */);
  let longest = 0;
  let total = 0;
  let words = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.data;
    for (const m of text.matchAll(/\S+/g)) {
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      const w = range.getBoundingClientRect().width / k;
      longest = Math.max(longest, w);
      total += w;
      words += 1;
    }
  }
  if (!words) return null;
  const size = parseFloat(doc.defaultView?.getComputedStyle(el).fontSize) || 16;
  total += (words - 1) * size * 0.26; // spaces
  return { longest, total, words };
}

/** Content width of the element's line box (its own padding removed). */
function lineWidth(el) {
  const cs = el.ownerDocument.defaultView?.getComputedStyle(el);
  const pad = cs ? (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) : 0;
  return el.clientWidth - pad;
}

/** Fits `el` once (see the file comment). Safe in jsdom (no layout: nothing happens). */
export function fitElement(el, { min = FIT_MIN, maxLines = 2 } = {}) {
  if (!el || !el.isConnected) return;
  el.style.fontSize = '';
  el.classList.remove('is-tight');
  const avail = lineWidth(el);
  if (!(avail > 0)) return;
  const m = measureWords(el);
  if (!m || !(m.longest > 0)) return;
  const max = parseFloat(el.ownerDocument.defaultView.getComputedStyle(el).fontSize) || 0;
  const { size, tight } = fitSize({ max, min, avail, longest: m.longest, total: m.total, words: m.words, maxLines });
  if (size < max) el.style.fontSize = `${size}px`;
  if (tight) el.classList.add('is-tight');
}

/**
 * Hook: keeps `ref.current` fitted while its width changes (ResizeObserver), when the web
 * fonts finish loading and when `text` changes.
 */
export function useFitText(ref, text, { min = FIT_MIN, maxLines = 2 } = {}) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let width = -1;
    let frame = 0;
    const run = () => { frame = 0; fitElement(el, { min, maxLines }); };
    run();
    const win = el.ownerDocument.defaultView;
    const schedule = () => { if (!frame) frame = (win.requestAnimationFrame ?? setTimeout)(run); };
    let ro = null;
    if (typeof win?.ResizeObserver === 'function') {
      ro = new win.ResizeObserver((entries) => {
        const w = Math.round(entries[0]?.contentRect?.width ?? 0);
        if (w === width) return; // our own font change alters only the height
        width = w;
        schedule();
      });
      ro.observe(el);
    }
    const fonts = el.ownerDocument.fonts;
    let alive = true;
    fonts?.ready?.then(() => { if (alive) schedule(); });
    fonts?.addEventListener?.('loadingdone', schedule);
    return () => {
      alive = false;
      ro?.disconnect();
      fonts?.removeEventListener?.('loadingdone', schedule);
      if (frame) (win.cancelAnimationFrame ?? clearTimeout)(frame);
    };
  }, [text, min, maxLines]);
}
