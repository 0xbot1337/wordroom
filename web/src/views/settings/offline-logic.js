// Pure helpers for the offline page.
import { NEURAL_VOICES } from '../../lib/speech.js';

/** Voice passed to lib/offline.js: a neural voice includes clips, anything else skips audio. */
export const downloadVoice = (withAudio, voice) => (withAudio && NEURAL_VOICES.includes(voice) ? voice : 'none');

/** Voice a level was downloaded with (to remove exactly those files). */
export const recordedVoice = (meta) => meta?.voice || 'none';

/** 0..100 */
export const percentDone = (p) => (p && p.total > 0 ? Math.round((p.done / p.total) * 100) : 0);

/** «Занято 120 МБ из 2 ГБ» parts: share 0..1 or null. */
export const usageShare = (est) => (est && est.quota > 0 ? Math.min(1, est.usage / est.quota) : null);
