// wordfreq "large" lists: msgpack [header{format:'cB'}, bucket0..] ; bucket i => zipf = 9 - i/100.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decode } from '@msgpack/msgpack';

export function loadWordfreq(path) {
  const arr = decode(gunzipSync(readFileSync(path)));
  const map = new Map();
  for (let i = 1; i < arr.length; i++) {
    const z = 9 - (i - 1) / 100;
    for (const w of arr[i]) if (!map.has(w)) map.set(w, z);
  }
  return map;
}

// Frequency of a (multi-word) expression as wordfreq does it: 1/f = sum(1/f_i).
export function phraseZipf(freq, text) {
  const toks = text.toLowerCase().replace(/[’‘]/g, "'").split(/[\s-]+/).filter(Boolean);
  if (!toks.length) return 0;
  if (toks.length === 1) return freq.get(toks[0]) ?? freq.get(toks[0].replace(/\.$/, '')) ?? 0;
  let inv = 0;
  for (const t of toks) {
    const z = freq.get(t) ?? freq.get(t.replace(/[.']/g, ''));
    if (!z) return 0;
    inv += 1 / 10 ** z;
  }
  // wordfreq additionally divides by 10 per extra token (n-gram penalty)
  return Math.log10(1 / inv) - (toks.length - 1);
}
