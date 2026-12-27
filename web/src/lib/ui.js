// Shell-level UI state shared between the shell and views.
import { signal } from '@preact/signals';

/** Word id shown in the word sheet (WordLink sheet mode), or null. */
export const wordSheet = signal(null);
export const openWordSheet = (id) => { wordSheet.value = id; };
export const closeWordSheet = () => { wordSheet.value = null; };

/** Focus panel as a sheet (< 1280 px). */
export const focusSheetOpen = signal(false);

/** «Фокус-режим»: hides the rail / tab bar / focus panel during a session until Esc or the button. Not persisted. */
export const focusMode = signal(false);

/** Search over the features of the site (views/find). */
export const findOpen = signal(false);

/** Page title override for the phone top bar (views may set it; reset on route change). */
export const pageTitle = signal(null);

// Close requests from outside a running session (Telegram Back button): the innermost session
// registers a handler that asks «Закончить занятие?» instead of leaving straight away.
const closeHandlers = [];

/** Registers a close-request handler; returns the unregister function. */
export function registerCloseRequest(fn) {
  closeHandlers.push(fn);
  return () => {
    const i = closeHandlers.lastIndexOf(fn);
    if (i >= 0) closeHandlers.splice(i, 1);
  };
}

/** Asks the innermost session to close. Returns true when a session handled it. */
export function requestSessionClose() {
  const fn = closeHandlers[closeHandlers.length - 1];
  if (!fn) return false;
  fn();
  return true;
}
