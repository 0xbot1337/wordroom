// Marks on the `soundalike` items of word entries, for the exercises that use them as wrong options
// (web/src/study/distractors.js):
//   ear: 1 — the pair can be told apart by ear: both transcriptions are known and differ in every shared accent.
//            Without the mark (too / two, or no transcription) a listening task must not offer the word.
//   dup: 1 — the two words share a Russian meaning somewhere in their entries, so the option could be right as well.

const low = (s) => String(s ?? '').trim().toLowerCase();
/** The note says the two sound the same («почти одинаково» does not count). */
const SAME = /(звуч|звук|произн|читает|слух)[^.;]*(одинаков|так же|не отлича|неотличим|совпада)|(одинаков|так же)[^.;,]*(звуч|произн|читает)|омофон/i;
const saysSame = (note) => SAME.test(String(note ?? '').replace(/почти[^.;,]*?(одинаков[а-яё]*|так же|совпада[а-яё]*)/gi, ''));

/** Rough shape of a transcription: notation habits (stress, length, dots, ɹ / r, ɛ / e, oʊ / əʊ) do not count. */
export function soundOf(ipa) {
  return low(ipa).replace(/[ˈˌː.()\s‿ˑ̩̯'-]/g, '').replace(/ɹ/g, 'r').replace(/ɡ/g, 'g').replace(/ɫ/g, 'l').replace(/[ɛ]/g, 'e')
    .replace(/[əo]ʊ/g, 'o').replace(/ʌ/g, 'ə').replace(/ɝ|ɚ|[ɜə]r/g, 'ɚ').replace(/ɪ$/, 'i');
}

const parts = (ru) => String(ru ?? '').split(/[;,]/).flatMap((s) => [s, s.replace(/\([^)]*\)/g, '')])
  .map((s) => s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim()).filter(Boolean);
const meanings = (e) => new Set([e.ru, ...(e.details?.senses ?? []).map((s) => s.ru)].flatMap(parts));
const sounds = (e) => e.details?.ipa ?? {};

/** Two entries sound different: at least one accent to compare, and no accent (or mix of accents) where they agree. */
export function differByEar(a, b) {
  const x = sounds(a), y = sounds(b);
  if (!['uk', 'us'].some((k) => x[k] && y[k])) return false;
  const mine = new Set(Object.values(x).map(soundOf));
  return !Object.values(y).some((v) => mine.has(soundOf(v)));
}

export function markSoundalikes(entries, log = () => {}) {
  const byWord = new Map();
  for (const e of entries) byWord.set(low(e.en), [...(byWord.get(low(e.en)) ?? []), e]);
  const st = { pairs: 0, ear: 0, dup: 0 };
  for (const e of entries) {
    const own = e.details?.soundalike?.length ? meanings(e) : null;
    for (const x of e.details?.soundalike ?? []) {
      delete x.ear;
      delete x.dup;
      st.pairs++;
      const same = byWord.get(low(x.en)) ?? [];
      if (same.length && !saysSame(x.note) && same.every((o) => differByEar(e, o))) { x.ear = 1; st.ear++; }
      if ([x.ru, ...same.flatMap((o) => [...meanings(o)])].flatMap(parts).some((m) => own.has(m))) { x.dup = 1; st.dup++; }
    }
  }
  log(`  sound-alikes: ${JSON.stringify(st)}`);
  return st;
}
