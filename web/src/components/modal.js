// Shared behaviour of Dialog and Sheet: portal mount with exit delay, focus trap,
// Esc to close, focus return, body scroll lock, hotkey scope.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useHotkeyScope, useHotkeys } from '../lib/hotkeys.js';
import { reducedMotion } from '../lib/motion.js';

const FOCUSABLE = [
  'a[href]', 'area[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])', 'textarea:not([disabled])', 'iframe', 'audio[controls]', 'video[controls]',
  '[contenteditable]:not([contenteditable="false"])', '[tabindex]:not([tabindex="-1"])',
].join(',');

export function focusables(root) {
  if (!root) return [];
  return [...root.querySelectorAll(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && !el.closest('[hidden], [inert]') && el.getClientRects().length > 0);
}

let locks = 0;
function lockScroll() {
  if (locks++ === 0) {
    const sb = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    if (sb > 0) document.body.style.paddingRight = `${sb}px`;
  }
}
function unlockScroll() {
  if (--locks <= 0) {
    locks = 0;
    document.body.style.overflow = '';
    document.body.style.paddingRight = '';
  }
}

/** How long a closing window stays: --t-exit of the look; 0 without motion. */
function exitMs() {
  if (reducedMotion()) return 0;
  const ms = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--t-exit'));
  return Number.isFinite(ms) ? ms : 140;
}

/**
 * useModal({ open, onClose, initialFocus, dismissible })
 * Returns { mounted, closing, panelRef, onKeyDown }.
 */
export function useModal({ open, onClose, initialFocus, dismissible = true }) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const panelRef = useRef(null);
  const returnTo = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return undefined;
    }
    if (!mounted) return undefined;
    setClosing(true);
    const t = setTimeout(() => { setMounted(false); setClosing(false); }, exitMs());
    return () => clearTimeout(t);
  }, [open]);

  // Remember / restore focus, lock scroll.
  useEffect(() => {
    if (!open) return undefined;
    returnTo.current = document.activeElement;
    lockScroll();
    const raf = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const target = (typeof initialFocus === 'string' ? panel.querySelector(initialFocus) : initialFocus?.current)
        || panel.querySelector('[autofocus], [data-autofocus]')
        || focusables(panel).find((el) => !el.matches('[data-modal-close]'))
        || panel;
      target.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      unlockScroll();
      const el = returnTo.current;
      if (el && typeof el.focus === 'function' && document.contains(el)) el.focus({ preventScroll: true });
    };
  }, [open]);

  useHotkeyScope(open, 'modal');
  useHotkeys({ Escape: { handler: () => { if (dismissible) closeRef.current?.(); }, allowInInput: true } }, { enabled: open });

  const onKeyDown = (e) => {
    if (e.key !== 'Tab') return;
    const list = focusables(panelRef.current);
    if (!list.length) { e.preventDefault(); return; }
    const first = list[0];
    const last = list[list.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  return { mounted, closing, panelRef, onKeyDown };
}
