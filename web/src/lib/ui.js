// Shell-level UI state shared between the shell and views.
import { signal } from '@preact/signals';

/** Word id shown in the word sheet (WordLink sheet mode), or null. */
export const wordSheet = signal(null);
export const openWordSheet = (id) => { wordSheet.value = id; };
export const closeWordSheet = () => { wordSheet.value = null; };

/** Focus panel as a sheet (< 1280 px). */
export const focusSheetOpen = signal(false);

/** Phone "Ещё" sheet. */
export const moreSheetOpen = signal(false);

/** Page title override for the phone top bar (views may set it; reset on route change). */
export const pageTitle = signal(null);
