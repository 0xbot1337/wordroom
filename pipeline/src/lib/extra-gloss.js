// Related words that have no dictionary entry of their own (synonyms, antonyms, family, look-alikes and
// sound-alikes of the entries). The site shows them as tappable words with a translation instead of dead text.
//   -> { "term in lower case": [ru, id of the entry that mentions it, ipa?] }
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const MANUAL = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'agent-data', 'extra-ru.json');
const MAX_MEANINGS = 3;
export const termKey = (s) => String(s ?? '').normalize('NFC').replace(/[’‘ʼ`´]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
const meanings = (ru) => String(ru ?? '').split(/\s*;\s*/).map((x) => x.trim()).filter(Boolean);

// Slurs and obscenities from the thesauri: the site is used by school students.
const RUDE = /\b(fuck\w*|motherfuck\w*|shit\w*|bullshit|asshole\w*|arsehole\w*|bitch\w*|cunt|dick|dickhead|cock|pussy|whore|slut|bastard|faggot|fag|nigger|dumbass|jackass|piss|pissed|pissoir|wank\w*|twat|hooker)\b/i;
const readManual = () => (existsSync(MANUAL) ? JSON.parse(readFileSync(MANUAL, 'utf8')) : {});

/** Removes rude words, and list items that nobody could translate or open, from the entries' lists. */
export function cleanRelated(entries, known, manual = readManual()) {
  let rude = 0, dead = 0;
  for (const e of entries) {
    const d = e.details || {};
    for (const field of ['synonyms', 'antonyms', 'family', 'related']) {
      if (!d[field]) continue;
      const kept = d[field].filter((en) => {
        if (RUDE.test(en)) { rude++; return false; }
        const key = termKey(en);
        if (known(key) || d.relRu?.[en] || manual[key]) return true;
        dead++;
        return false;
      });
      if (kept.length) d[field] = kept; else delete d[field];
    }
    for (const field of ['similar', 'soundalike']) {
      if (!d[field]) continue;
      const kept = d[field].filter((x) => !RUDE.test(x.en));
      rude += d[field].length - kept.length;
      if (kept.length) d[field] = kept; else delete d[field];
    }
    if (d.relRu) for (const en of Object.keys(d.relRu)) if (RUDE.test(en)) delete d.relRu[en];
  }
  return { rude, dead };
}

/** `known(key)` tells whether the site already opens this spelling (headword, form, phrasal verb, collocation). */
export function buildExtraGloss(entries, known, { ipaFor = () => null, manual = readManual() } = {}) {
  const found = new Map();
  const add = (e, en, ru) => {
    const key = termKey(en);
    if (!key || !/[a-z]/.test(key) || known(key)) return;
    let x = found.get(key);
    if (!x) found.set(key, x = { id: e.id, ru: new Map() });
    for (const m of meanings(ru)) x.ru.set(m, (x.ru.get(m) || 0) + 1);
  };
  for (const e of entries) {
    const d = e.details || {};
    for (const field of ['synonyms', 'antonyms', 'family', 'related']) for (const en of d[field] || []) add(e, en, d.relRu?.[en]);
    for (const field of ['similar', 'soundalike']) for (const x of d[field] || []) add(e, x.en, x.ru);
  }
  const out = {};
  const missing = [];
  for (const key of [...found.keys()].sort()) {
    const x = found.get(key);
    const ru = x.ru.size ? [...x.ru].sort((a, b) => b[1] - a[1]).slice(0, MAX_MEANINGS).map(([m]) => m).join('; ') : manual[key];
    if (!ru) { missing.push([key, x.id]); continue; }
    const ipa = /^[a-z'-]+$/.test(key) ? ipaFor(key) : null;
    out[key] = ipa ? [ru, x.id, ipa] : [ru, x.id];
  }
  return { extra: out, missing };
}
