// Writes pipeline/agent-data/requests/legacy-ru-NNN.json: Wordroom 1 words whose Russian translation an LLM worker
// re-checks (most common learner meaning first). Results are applied by the build (legacy-ru kind).
// Usage: node pipeline/src/legacy-ru-requests.js
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA = join(ROOT, 'web/public/data');
const OUT = join(ROOT, 'pipeline/agent-data/requests');
const m = JSON.parse(readFileSync(join(DATA, 'manifest.json'), 'utf8'));
const details = {};
for (const lv of Object.keys(m.files.details)) for (const f of m.files.details[lv]) Object.assign(details, JSON.parse(readFileSync(join(DATA, f), 'utf8')));
const items = [];
for (const lv of Object.keys(m.files.levels)) {
  const { words } = JSON.parse(readFileSync(join(DATA, m.files.levels[lv]), 'utf8'));
  for (const w of words) {
    if (w.lsrc !== 'wordroom') continue;
    const d = details[w.id];
    const def = d?.senses?.find((s) => s.def)?.def ?? null;
    items.push({ key: w.id, en: w.en, pos: w.pos, level: lv, ru: w.ru, def, ex: w.ex || null });
  }
}
const INSTRUCTIONS = `Each item is an English headword from a learner's dictionary for Russian-speaking students, with its part of speech, CEFR level, an English definition of its main sense (may be null), an example (may be null) and the CURRENT Russian translation (variants separated by "; "). Many current translations put a rare, archaic, technical or wrong meaning first (kid → «козлёнок; парень», team → «артель; группа», bottle → «сноп; рюмка», cook → «кок; повар», order → «орден; порядок»).
Output item: {"key": <same key>, "ru": "<corrected translation>"}.
Rules: 1–3 variants separated by "; ", the most common everyday meaning for a learner of this level FIRST, matching the part of speech (verbs in the infinitive, nouns in the nominative singular, adjectives in the masculine form); keep correct variants from the current translation where possible; drop wrong, archaic, rare or overly technical variants; no stress marks, no brackets unless needed to tell meanings apart; function words (articles, particles, auxiliaries) may keep a short explanation as they have. If the current translation is already good and correctly ordered, return it unchanged.`;
mkdirSync(OUT, { recursive: true });
let n = 0;
for (let i = 0; i < items.length; i += 250) {
  const file = join(OUT, `legacy-ru-${String(n++).padStart(3, '0')}.json`);
  writeFileSync(file, JSON.stringify({ kind: 'legacy-ru', instructions: INSTRUCTIONS, items: items.slice(i, i + 250) }, null, 1));
}
console.log(`legacy-ru: ${items.length} items in ${n} files`);
