import { readFileSync } from 'node:fs';
import { LEVELS } from './util.js';

// Original teaching material. Keep it separate from corpus rankings and their caps.
export function readRows(name, width) {
  const file = new URL('../../expansion/' + name + '.txt', import.meta.url);
  return readFileSync(file, 'utf8').trim().split(/\r?\n/).map((line, i) => {
    const row = line.split('|').map(s => s.trim());
    if (row.length !== width || row.some(s => !s) || !LEVELS.includes(row[0])) {
      throw new Error(name + ':' + (i + 1) + ' invalid row');
    }
    return row;
  });
}

export function extraWords() {
  return ['life', 'world', 'travel'].flatMap(name => readRows(name, 9))
    .concat(['plus0','plus1','plus2','plus3','intensity','lost'].flatMap(name => readRows(name, 11))).map(row => row.with(1, row[1].split('/'))).map(
    // «curb/kerb»: the headword and another spelling the build cannot pair by itself
    ([level, [en, ...variants], pos, ru, def, ex, exRu, topic, links, ex2, exRu2]) => ({
      level, en, pos, ru, def, topic, ...(variants.length ? { variants } : {}), examples: [{en: ex, ru: exRu}, ...(ex2 ? [{en: ex2, ru: exRu2}] : [])],
      related: links.split(',').map(s => s.trim()),
    })
  );
}

export function extraVerbs() {
  const tags = { yes: true, no: false, intransitive: 'none', both: 'both' };
  return readRows('verbs', 7).map(([level, w, ru, ex, exRu, tag, def]) => {
    if (!Object.hasOwn(tags, tag)) throw new Error('Bad grammar tag for ' + w);
    return { c: { w, ex: [] }, res: {
      level, ru, example: ex, exampleRu: exRu, separable: tags[tag], senses: [{ru, def, ex, exRu}],
    }};
  });
}
