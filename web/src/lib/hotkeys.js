// Scoped keyboard shortcuts. Only the top scope is active: a Dialog/Sheet pushes its own
// scope, so page shortcuts (Space, 1–4, Enter) pause while it is open.
//
//   useHotkeys({ Space: flip, '1': () => pick(0), Enter: next, Escape: close });
//   useHotkeys({ '/': focusSearch }, { enabled: !open });
//
// Key names: KeyboardEvent.key, with ' ' → 'Space'. Modifiers: 'Mod+k' (Ctrl or ⌘),
// 'Alt+…', 'Shift+…' (only for named keys like Enter; printable keys already include Shift).
// Handlers do not fire while typing in a field unless the binding is { handler, allowInInput: true }.
// Key auto-repeat is ignored unless the binding is { handler, repeat: true }.
// Returning false from a handler lets the event through (no preventDefault).
import { useEffect, useRef } from 'preact/hooks';

let seq = 0;
const scopes = [{ id: 0, name: 'app' }];
const bindings = []; // { id, scopeId, getMap }
let attached = false;

const topScope = () => scopes[scopes.length - 1].id;

/** Pushes a new active scope; returns a token for popScope. */
export function pushScope(name = 'layer') {
  const id = ++seq;
  scopes.push({ id, name });
  return id;
}

export function popScope(id) {
  const i = scopes.findIndex((s) => s.id === id);
  if (i > 0) scopes.splice(i, 1);
}

export const currentScope = () => scopes[scopes.length - 1];

export function isTypingTarget(el) {
  if (!el || el === document.body) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'color', 'file'].includes(type);
  }
  return false;
}

/** 'Mod+k', 'Space', 'Shift+Enter', '1' … */
export function comboOf(e) {
  let key = e.key === ' ' ? 'Space' : e.key === 'Esc' ? 'Escape' : e.key;
  if (key && key.length === 1 && /[a-zа-яё]/i.test(key)) key = key.toLowerCase();
  const named = key && key.length > 1;
  return `${e.ctrlKey || e.metaKey ? 'Mod+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey && named ? 'Shift+' : ''}${key}`;
}

function onKeyDown(e) {
  if (e.defaultPrevented || e.isComposing) return;
  const combo = comboOf(e);
  const scope = topScope();
  const typing = isTypingTarget(e.target);
  for (let i = bindings.length - 1; i >= 0; i--) {
    const b = bindings[i];
    if (b.scopeId !== scope) continue;
    const entry = b.getMap()?.[combo];
    if (!entry) continue;
    const handler = typeof entry === 'function' ? entry : entry.handler;
    const allowInInput = typeof entry === 'object' && entry.allowInInput;
    if (typing && !allowInInput) continue;
    // A held key must not answer card after card (e.g. «Уже знаю» on every new word).
    if (e.repeat && !(typeof entry === 'object' && entry.repeat)) { e.preventDefault(); return; }
    // Space/Enter on a focused button keep their native meaning.
    if ((combo === 'Space' || combo === 'Enter') && e.target?.closest?.('button, a[href], [role="button"], summary')) continue;
    const out = handler(e);
    if (out !== false) e.preventDefault();
    return;
  }
}

function attach() {
  if (attached || typeof document === 'undefined') return;
  attached = true;
  document.addEventListener('keydown', onKeyDown);
}

/** Registers bindings in the current top scope. Returns an unregister function. */
export function registerHotkeys(mapOrGetter, scopeId = topScope()) {
  attach();
  const id = ++seq;
  const getMap = typeof mapOrGetter === 'function' ? mapOrGetter : () => mapOrGetter;
  bindings.push({ id, scopeId, getMap });
  return () => {
    const i = bindings.findIndex((b) => b.id === id);
    if (i >= 0) bindings.splice(i, 1);
  };
}

/** Hook version; the latest map is always used without re-registering. */
export function useHotkeys(map, { enabled = true } = {}) {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    if (!enabled) return undefined;
    return registerHotkeys(() => ref.current);
  }, [enabled]);
}

/** Hook: pushes a scope while `active` (used by Dialog/Sheet). Returns the scope id. */
export function useHotkeyScope(active, name = 'layer') {
  const ref = useRef(null);
  if (active && ref.current == null) ref.current = pushScope(name);
  useEffect(() => {
    if (!active) return undefined;
    if (ref.current == null) ref.current = pushScope(name);
    const id = ref.current;
    return () => { popScope(id); ref.current = null; };
  }, [active]);
  return ref.current;
}
