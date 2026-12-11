// Token index over the whole English Tatoeba corpus (src/lib/tatoeba-corpus.js): every sentence is lowercased and
// tokenised once into integer ids, so the frequency passes (lemma counts for fine levels, multiword and phrasal-verb
// counts, collocation mining) run over typed arrays instead of strings.
import { loadTatoebaEnglish } from './tatoeba-corpus.js';

const TOK = /[A-Za-z]+(?:['’][A-Za-z]+)*/g;

export async function loadCorpus(log = console.log) {
  const t0 = Date.now();
  const sents = await loadTatoebaEnglish(log);
  const vocab = new Map();
  const words = [];
  let cap = 1 << 24;
  let toks = new Int32Array(cap);
  const starts = new Int32Array(sents.length + 1);
  let n = 0;
  for (let i = 0; i < sents.length; i++) {
    starts[i] = n;
    const m = sents[i].match(TOK);
    if (!m) continue;
    for (const raw of m) {
      const w = raw.toLowerCase().replace(/’/g, "'");
      let id = vocab.get(w);
      if (id === undefined) { id = words.length; vocab.set(w, id); words.push(w); }
      if (n >= cap) { const t = new Int32Array(cap * 2); t.set(toks); toks = t; cap *= 2; }
      toks[n++] = id;
    }
  }
  starts[sents.length] = n;
  const freq = new Int32Array(words.length);
  for (let k = 0; k < n; k++) freq[toks[k]]++;
  log(`  tatoeba English corpus: ${sents.length} sentences, ${n} tokens, ${words.length} types (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  return {
    sents, vocab, words, toks: toks.subarray(0, n), starts, freq, nTokens: n,
    id: (w) => vocab.get(w) ?? -1,
    count: (w) => { const id = vocab.get(w); return id === undefined ? 0 : freq[id]; },
    // zipf scale (log10 of occurrences per billion tokens), comparable to wordfreq
    zipf: (count) => (count > 0 ? Math.log10((count * 1e9) / n) : 0),
  };
}
