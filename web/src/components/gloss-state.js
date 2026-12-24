// Shared state of the hover glossary (GlossHost ↔ GlossPopover).
import { signal } from '@preact/signals';

/**
 * Open popover: { token, anchor: Element, via: 'hover' | 'tap' | 'key', term?, ru? } or null.
 * `term`: the token is a whole word or expression from a word's lists; `ru`: its translation there.
 */
export const glossOpen = signal(null);
/** Word being added through «Добавить в мои слова» (the dialog outlives the popover): { en, ru } or null. */
export const glossAdd = signal(null);

export const closeGloss = () => { if (glossOpen.peek()) glossOpen.value = null; };
