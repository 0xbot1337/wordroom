// DOM helpers of the hover glossary: lazy wrapping of Latin-script words into <span class="gw">.
// Nothing here runs until a [data-gloss] container is first hovered, focused or tapped.

// A word: letters with inner apostrophes/hyphens (don't, well-known, children's). One letter is skipped.
export const WORD_RE = /[A-Za-z](?:[A-Za-z'’-]*[A-Za-z])?/g;
const SKIP = new Set(['A', 'BUTTON', 'LABEL', 'SUMMARY', 'INPUT', 'TEXTAREA', 'SELECT', 'SCRIPT', 'STYLE', 'SVG', 'CODE']);

/** Pure: [{ start, end, word }] for every hoverable word of a string. */
export function tokenize(text) {
  const out = [];
  const s = String(text ?? '');
  WORD_RE.lastIndex = 0;
  let m;
  while ((m = WORD_RE.exec(s))) {
    if (m[0].length < 2) continue;
    out.push({ start: m.index, end: m.index + m[0].length, word: m[0] });
  }
  return out;
}

function skipped(node, root) {
  for (let el = node.parentElement; el && el !== root.parentElement; el = el.parentElement) {
    if (SKIP.has(el.tagName?.toUpperCase?.()) || el.hasAttribute?.('data-nogloss') || el.classList?.contains('gw')) return true;
    if (el.getAttribute?.('role') === 'button') return true;
    if (el === root) break;
  }
  return false;
}

/** Wraps the words of every text node inside `root` (once). Returns the number of words wrapped. */
export function wrapWords(root) {
  if (root?.closest?.('a, button, [role="button"]')) return 0; // the whole element already has an action
  if (!root || root.querySelector('.gw')) return root?.querySelectorAll?.('.gw').length ?? 0;
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, 4 /* SHOW_TEXT */);
  const nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
  let count = 0;
  for (const node of nodes) {
    if (!node.nodeValue || skipped(node, root)) continue;
    const tokens = tokenize(node.nodeValue);
    if (!tokens.length) continue;
    const frag = doc.createDocumentFragment();
    let at = 0;
    for (const t of tokens) {
      if (t.start > at) frag.append(node.nodeValue.slice(at, t.start));
      const span = doc.createElement('span');
      span.className = 'gw';
      span.textContent = t.word;
      frag.append(span);
      at = t.end;
      count += 1;
    }
    if (at < node.nodeValue.length) frag.append(node.nodeValue.slice(at));
    node.replaceWith(frag);
  }
  return count;
}

/** Word spans of a container in reading order. */
export const wordSpans = (root) => Array.from(root.querySelectorAll('.gw'));

/**
 * Pure: where to put a popover of `size` {w,h} next to `anchor` {left,top,right,bottom} inside a
 * viewport {w,h}. Below the word when it fits, otherwise above (whichever side has more room),
 * shifted horizontally so it never leaves the viewport.
 */
export function placePopover(anchor, size, vp, { gap = 8, margin = 8 } = {}) {
  const w = Math.min(size.w, vp.w - margin * 2);
  const h = size.h;
  let left = anchor.left + (anchor.right - anchor.left) / 2 - w / 2;
  left = Math.max(margin, Math.min(left, vp.w - margin - w));
  const below = vp.h - anchor.bottom - gap - margin;
  const above = anchor.top - gap - margin;
  const placement = below >= h || below >= above ? 'below' : 'above';
  let top = placement === 'below' ? anchor.bottom + gap : anchor.top - gap - h;
  top = Math.max(margin, Math.min(top, vp.h - margin - h));
  return { left: Math.round(left), top: Math.round(top), width: w, placement };
}

/** Escapes text for innerHTML. */
export const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
