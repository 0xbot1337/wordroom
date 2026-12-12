import { LEVELS } from './util.js';
import { frequencyMap, fineOf } from './fine.js';
import { phraseZipf } from './wordfreq.js';
import { buildGloss } from './forms.js';
import { extraWords } from './expansion.js';
import { supplement } from './supplement-data.js';

// Run only after v3 selection. Extend its indexes without rerunning candidate selection,
// changing existing difficulty votes, or introducing new placement list words.
export function addSupplement({ entries, byLemma, lock, usedIds, v3, freq, anchors, ipaFor }) {
  const added = [];
  const difficulty = frequencyMap(anchors);
  const assoc = v3.rel.types.indexOf('assoc');
  for (const row of [...supplement, ...extraWords()]) {
    const { en, pos, ru, def, level, topic, examples, forms, variants, senses = [] } = row;
    const key = en.toLowerCase();
    if (byLemma.has(key)) continue;
    const id = Object.hasOwn(lock, en) ? lock[en] : `${level}:${en}`;
    if (usedIds.has(id)) throw new Error('duplicate id ' + id);
    usedIds.add(id);
    lock[en] = id;

    // Editorial lesson band, with frequency deciding the fine level within that band.
    const zipf = freq.get(key) || phraseZipf(freq, key);
    const base = LEVELS.indexOf(level) * 2;
    const d = zipf > 0 ? Math.max(base, Math.min(base + 1.9, Math.round(difficulty(zipf) * 10) / 10)) : base + 0.9;
    const details = { senses: [{ pos, ru, def }, ...senses], examples, srcs: ['wordroom'] };
    if (forms) details.forms = forms;
    const entry = {
      id, en, pos, ru: [ru, ...senses.map(s => s.ru)].join('; '), level, fine: fineOf(d), d, lsrc: 'freq',
      order: entries.length, zipf, topic, cluster: topic, hyper: [], details, variants,
      ipa: row.ipa || ipaFor(en) || '', ex: examples[0].en, exRu: examples[0].ru,
    };
    byLemma.set(key, entry);
    entries.push(entry);
    added.push({ entry, row });
  }

  // Resolve after registration so links and spelling variants can refer to later rows.
  for (const { entry, row } of added) {
    const { en, id, details } = entry;
    delete v3.forms[en.toLowerCase()];
    for (const form of [...Object.values(row.forms || {}), ...(row.variants || [])]) {
      const key = form.toLowerCase();
      if (!byLemma.has(key) && !Object.hasOwn(v3.forms, key)) v3.forms[key] = id;
    }
    const targets = row.related.map(w => byLemma.get(w.toLowerCase())).filter(t => t && t !== entry);
    if (targets.length) {
      details.related = targets.map(t => t.en);
      v3.rel.adj[id] = targets.map((t, i) => [assoc, t.id, 0.8 - i * 0.1]);
    }
  }
  Object.assign(v3.gloss, buildGloss({ entries: added.map(a => a.entry) }));
  return added.length;
}
