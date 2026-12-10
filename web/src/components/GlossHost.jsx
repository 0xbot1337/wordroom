// Hover glossary host (spec/v3-plan.md F2): mounted once in the app shell. Event delegation on
// [data-gloss] containers (see GlossText): words are wrapped into spans lazily on the first pointer
// over / focus / tap of a container, so pages nobody hovers pay nothing. The popover itself
// (GlossPopover, glossary data) is a separate chunk loaded on the first open.
//   desktop: hover a word ~300 ms, or click it   touch: tap a word
//   keyboard: focus a container that has a Tab stop (GlossText `focusable`), Enter, ← → between words,
//             Enter on a word opens the popover, Esc closes it and returns to the word.
import { useEffect, useState } from 'preact/hooks';
import { route } from '../lib/router.js';
import { glossOpen, glossAdd, closeGloss } from './gloss-state.js';
import { wrapWords, wordSpans } from './gloss-dom.js';
import './gloss.css';

export const HOVER_DELAY = 300;
const SWITCH_DELAY = 120; // moving from one word to the next while a popover is already open
const LEAVE_DELAY = 220;

const inGloss = (el) => Boolean(el?.closest?.('[data-gloss]'));

function enterWordMode(container) {
  wrapWords(container);
  const spans = wordSpans(container);
  if (!spans.length) return;
  for (const s of spans) {
    s.tabIndex = -1;
    s.setAttribute('role', 'button');
    s.setAttribute('aria-label', `Значение слова ${s.textContent}`);
  }
  spans[0].tabIndex = 0;
  spans[0].focus();
}

/** Attaches the delegated listeners; returns the cleanup. Exported for tests. */
export function attachGloss(doc = document) {
  let timer = 0;
  let leave = 0;
  const cancel = () => { clearTimeout(timer); timer = 0; };
  const show = (gw, via) => { glossOpen.value = { token: gw.textContent, anchor: gw, via }; };
  const wordAt = (c, e) => {
    wrapWords(c);
    if (e.clientX == null) return null;
    return doc.elementFromPoint?.(e.clientX, e.clientY)?.closest?.('.gw') ?? null;
  };

  const onOver = (e) => {
    const t = e.target;
    if (!t?.closest) return;
    if (t.closest('.gloss-pop')) { clearTimeout(leave); return; }
    const c = t.closest('[data-gloss]');
    if (!c) return;
    wrapWords(c); // first touch of a container: wrapped now, hovered words are picked up on the next move
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const gw = t.closest('.gw');
    if (!gw || gw.closest('a, button')) return;
    clearTimeout(leave);
    const cur = glossOpen.peek();
    if (cur?.anchor === gw) { cancel(); return; }
    cancel();
    timer = setTimeout(() => show(gw, 'hover'), cur ? SWITCH_DELAY : HOVER_DELAY);
  };

  const onOut = (e) => {
    const t = e.target;
    if (!t?.closest) return;
    if (!t.closest('.gw') && !t.closest('.gloss-pop')) return;
    cancel();
    if (glossOpen.peek()?.via === 'hover') {
      clearTimeout(leave);
      leave = setTimeout(closeGloss, LEAVE_DELAY);
    }
  };

  const onClick = (e) => {
    const t = e.target;
    if (!t?.closest || t.closest('.gloss-pop')) return;
    let gw = t.closest('.gw');
    if (!gw) {
      const c = t.closest('[data-gloss]');
      if (c && e.detail) gw = wordAt(c, e);
    }
    if (!gw || !inGloss(gw) || gw.closest('a, button')) return;
    cancel();
    clearTimeout(leave);
    const cur = glossOpen.peek();
    if (cur?.anchor === gw && cur.via === 'tap') closeGloss();
    else show(gw, 'tap');
  };

  const onDown = (e) => {
    const t = e.target;
    if (!glossOpen.peek() || !t?.closest) return;
    if (t.closest('.gloss-pop') || t.closest('.gw')) return;
    closeGloss();
  };

  const onScroll = (e) => {
    if (!glossOpen.peek()) return;
    if (e.target?.closest?.('.gloss-pop')) return;
    closeGloss();
  };

  const onFocusIn = (e) => {
    const t = e.target;
    if (t?.matches?.('[data-gloss-focus]')) wrapWords(t);
  };

  const onKey = (e) => {
    const t = e.target;
    if (e.key === 'Escape' && glossOpen.peek()) {
      const cur = glossOpen.peek();
      closeGloss();
      if (cur.via === 'key' && cur.anchor?.isConnected) cur.anchor.focus();
      e.stopPropagation();
      return;
    }
    if (!t?.matches) return;
    if (t.matches('[data-gloss-focus]') && t === e.target && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      enterWordMode(t);
      return;
    }
    if (!t.matches('.gw')) return;
    const c = t.closest('[data-gloss]');
    const spans = c ? wordSpans(c) : [];
    const i = spans.indexOf(t);
    const move = (to) => {
      const next = spans[Math.max(0, Math.min(spans.length - 1, to))];
      if (!next) return;
      for (const s of spans) s.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    };
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(i + 1); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(i - 1); }
    else if (e.key === 'Home') { e.preventDefault(); move(0); }
    else if (e.key === 'End') { e.preventDefault(); move(spans.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(t, 'key'); }
    else if (e.key === 'Escape') { e.preventDefault(); c?.focus(); }
  };

  const opts = { passive: true };
  doc.addEventListener('pointerover', onOver, opts);
  doc.addEventListener('pointerout', onOut, opts);
  doc.addEventListener('click', onClick);
  doc.addEventListener('pointerdown', onDown, { capture: true, passive: true });
  doc.addEventListener('scroll', onScroll, { capture: true, passive: true });
  doc.addEventListener('focusin', onFocusIn);
  doc.addEventListener('keydown', onKey, true);
  const onResize = () => closeGloss();
  window.addEventListener('resize', onResize);
  return () => {
    cancel();
    clearTimeout(leave);
    doc.removeEventListener('pointerover', onOver, opts);
    doc.removeEventListener('pointerout', onOut, opts);
    doc.removeEventListener('click', onClick);
    doc.removeEventListener('pointerdown', onDown, { capture: true });
    doc.removeEventListener('scroll', onScroll, { capture: true });
    doc.removeEventListener('focusin', onFocusIn);
    doc.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', onResize);
  };
}

export function GlossHost() {
  const needed = Boolean(glossOpen.value || glossAdd.value);
  const [Popover, setPopover] = useState(null);
  const path = route.value.path;
  useEffect(() => attachGloss(document), []);
  useEffect(() => { closeGloss(); }, [path]);
  useEffect(() => {
    if (!needed || Popover) return;
    import('./GlossPopover.jsx').then((m) => setPopover(() => m.GlossPopover), () => {});
  }, [needed, Popover]);
  return Popover && needed ? <Popover /> : null;
}
