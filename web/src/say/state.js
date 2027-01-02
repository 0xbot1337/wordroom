// «Wordroom 2.0» at run time: is its style or its header on, and has its code arrived. Everything else of the look
// (styles, fonts, pictures, header) waits in ./look.js, so those who do not use it download nothing.
import { computed, signal } from '@preact/signals';
import { lookOf } from '../lib/looks.js';
import { settings } from '../lib/store.js';

/** ./look.js once it is here: { SayHeader }; until then the page keeps the usual narrow menu. */
export const v2 = signal(null);

export const styleV2 = computed(() => lookOf(settings.value).style === 'v2');
const layoutV2 = computed(() => lookOf(settings.value).layout === 'v2');
export const headerV2 = computed(() => layoutV2.value && v2.value !== null);

/** Style and header together: «Учиться», «Словарь» and «Экзамены» are pictures on the English home page, not links in the header. */
export const hubsAtHome = computed(() => styleV2.value && layoutV2.value && (settings.value.course ?? 'en') === 'en');

/** Does a look need the code? `look`: of a preview; by default the one that is on. */
export const needsV2 = (look = lookOf(settings.value)) => look.style === 'v2' || look.layout === 'v2';

let loading = null;
export function loadV2() {
  loading ??= import('./look.js').then((mod) => { v2.value = mod; return mod; }, (err) => { loading = null; throw err; });
  return loading;
}
