// Vocabulary of an exam, counted in its own tasks and tied to the words of the dictionary: { groups: [{ id, title, text, rows }] }.
// A row: { c, id, en, ru, level, n, note?, more? }; c and id are the card of the dictionary («words», «phrasal», «colloc»), so
// nothing is learnt twice. n: in how many tasks the word is met. Rows without a card (formulas of dialogues) have no id.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const STOP_LEVEL = new Set(['A1']);
const WORD = /[a-z]+(?:['’-][a-z]+)*/g;

/** The dictionary as it is published now; ids never change, so a build before this one is good enough. */
export function dictionary(dataDir) {
  const read = (p) => JSON.parse(readFileSync(p, 'utf8')), man = join(dataDir, 'manifest.json');
  if (!existsSync(man)) return null;
  const { files } = read(man), get = (k) => (files[k] && existsSync(join(dataDir, files[k])) ? read(join(dataDir, files[k])) : null);
  const search = get('search');
  if (!search) return null;
  const byId = new Map(), byEn = new Map();
  for (const r of search.rows) { const w = { id: r[0], en: r[1], ru: r[2], level: r[3], pos: r[4] }; byId.set(w.id, w); if (!byEn.has(w.en.toLowerCase())) byEn.set(w.en.toLowerCase(), w); }
  const colloc = get('colloc'), rel = get('rel');
  return {
    byId, byEn, forms: get('forms') ?? {}, phrasal: (get('phrasal')?.entries ?? []).map((e) => ({ id: e.id, en: e.en, ru: e.ru, level: e.level })),
    phrasalForms: get('phrasal')?.lexicon ?? {}, colloc: (colloc?.rows ?? []).map((r) => ({ id: r[0], en: r[1], ru: r[2], level: r[4] })),
    prepositions: get('prepositions')?.words ?? [], rel,
  };
}

const bump = (m, k, task) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(task); };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** topics: [{ id, sets }] as published. */
export function examWords(topics, dict, { max = 150 } = {}) {
  if (!dict) return null;
  const wordOf = (t) => dict.byEn.get(t) ?? dict.byId.get(dict.forms[t]) ?? null;
  const words = new Map(), tasks = [], family = new Map(), pairs = new Map(), govern = new Map(), formulas = new Map();
  for (const t of topics) {
    for (const s of t.sets) {
      for (const it of s.items) {
        const key = `${t.id}|${it.id}`, full = [it.q, ...(it.options ?? []), ...(it.answers ?? []), ...(it.parts ?? [])].filter((x) => x && !/[а-яё]/i.test(x)).join(' \n ').toLowerCase().replace(/’/g, "'");
        // The whole text counts once for its first task, otherwise four questions make every word of it frequent.
        const text = it.passage && s.items.find((x) => x.passage === it.passage) === it ? String(s.passages[it.passage]?.text ?? '').toLowerCase() : '';
        tasks.push({ key, text: `${full} ${text}` });
        for (const w of new Set(`${full} ${text}`.match(WORD) ?? [])) { const e = wordOf(w); if (e && !STOP_LEVEL.has(e.level) && /^[a-z]/.test(e.en) && e.pos !== 'det') bump(words, e.id, key); }
        if (it.base && it.answers) { const b = it.base.toLowerCase(); if (!family.has(b)) family.set(b, new Map()); for (const a of it.answers.slice(0, 1)) family.get(b).set(a.toLowerCase(), (family.get(b).get(a.toLowerCase()) ?? 0) + 1); }
        if (it.options && ['v.syn', 'v.confuse'].includes(it.sk?.[0])) {
          const o = it.options.map((x) => wordOf(x.toLowerCase())).filter(Boolean), right = wordOf(it.options[it.answer].toLowerCase());
          if (right) for (const x of o) if (x.id !== right.id) bump(pairs, [x.id, right.id].sort().join('|'), key);
        }
        if (it.sk?.[0] === 'v.govern' || it.sk?.[1] === 'v.govern') {
          const prep = it.answers?.[0] ?? it.options?.[it.answer];
          for (const p of dict.prepositions) for (const u of p.uses) if (u.prep === prep && new RegExp(`\\b${esc(p.en)}\\w{0,3}\\b`, 'i').test(it.q ?? '')) bump(govern, `${p.en}|${u.prep}|${u.form}|${u.ru}`, key);
        }
        if (t.id === 'a13-a14' && it.options) { const f = it.options[it.answer].trim(); if (f.split(' ').length <= 6) bump(formulas, f, key); }
      }
    }
  }
  const all = tasks.map((t) => t.text), top = (rows, n = max) => rows.sort((a, b) => b.n - a.n || (a.en < b.en ? -1 : 1)).slice(0, n);
  const inTasks = (phrase, forms = []) => { const re = new RegExp(`\\b(?:${[phrase, ...forms].map(esc).join('|')})\\b`); return all.reduce((n, t) => n + (re.test(t) ? 1 : 0), 0); };
  const card = (e, c, n, extra = {}) => ({ c, id: e.id, en: e.en, ru: e.ru, level: e.level, n, ...extra });
  const groups = [
    { id: 'words', title: 'Частые слова', text: 'Слова от A2, которые чаще всего стоят в заданиях, вариантах и текстах.', rows: top([...words].filter(([, s]) => s.size >= 6).filter(([id]) => ['noun', 'verb', 'adj', 'adv'].includes(dict.byId.get(id).pos)).map(([id, s]) => card(dict.byId.get(id), 'words', s.size)), 400) },
    { id: 'family', title: 'Семьи слов', text: 'Основа и слова, которые от неё просят образовать в B19–B22.', rows: top([...family].map(([b, m]) => { const e = wordOf(b); return e && m.size ? card(e, 'words', [...m.values()].reduce((a, x) => a + x, 0), { more: [...m.keys()] }) : null; }).filter(Boolean), 250) },
    { id: 'phrasal', title: 'Фразовые глаголы', text: 'Фразовые глаголы из заданий и текстов.', rows: top(dict.phrasal.map((e) => card(e, 'phrasal', inTasks(e.en.toLowerCase(), (dict.phrasalForms[e.id]?.forms ?? []).map((f) => f[1].toLowerCase()))))).filter((r) => r.n >= 2) },
    { id: 'colloc', title: 'Сочетания', text: 'Слова, которые в заданиях стоят вместе.', rows: top(dict.colloc.filter((e) => e.en.split(' ').length > 1 && !STOP_LEVEL.has(e.level)).map((e) => card(e, 'colloc', inTasks(e.en.toLowerCase())))).filter((r) => r.n >= 3) },
    { id: 'govern', title: 'Слово и предлог', text: 'Какой предлог идёт после слова: задания B1–B3.', rows: top([...govern].map(([k, s]) => { const [en, prep, form, ru] = k.split('|'), e = dict.byEn.get(en); return e ? card(e, 'words', s.size, { en: form, ru, key: `${en}|${prep}` }) : null; }).filter(Boolean)) },
    { id: 'confuse', title: 'Слова, которые путают', text: 'Пары, из которых выбирают в A9–A12.', rows: top([...pairs].filter(([, s]) => s.size >= 2).map(([k, s]) => { const [a, b] = k.split('|').map((id) => dict.byId.get(id)); return card(a, 'words', s.size, { pair: { c: 'words', id: b.id, en: b.en, ru: b.ru } }); })) },
    { id: 'formulas', title: 'Речевые формулы', text: 'Короткие ответы из диалогов A13–A14.', rows: top([...formulas].filter(([, s]) => s.size >= 2).map(([en, s]) => ({ en, n: s.size })), 80) },
  ];
  // Antonyms: both words are met in the tasks.
  if (dict.rel) {
    const no = dict.rel.types.indexOf('ant'), syn = dict.rel.types.indexOf('syn'), make = (type) => { const seen = new Set(), rows = []; for (const [id, list] of Object.entries(dict.rel.adj)) for (const [k, to] of list) { const key = [id, to].sort().join('|'); if (k !== type || seen.has(key) || !((words.get(id)?.size ?? 0) >= 3 && (words.get(to)?.size ?? 0) >= 3)) continue; seen.add(key); const a = dict.byId.get(id), b = dict.byId.get(to); if (a && b) rows.push(card(a, 'words', Math.min(words.get(id).size, words.get(to).size), { pair: { c: 'words', id: to, en: b.en, ru: b.ru } })); } return top(rows); };
    groups.push({ id: 'ant', title: 'Антонимы', text: 'Оба слова встречаются в заданиях.', rows: make(no) }, { id: 'syn', title: 'Синонимы', text: 'Близкие слова из заданий.', rows: make(syn) });
  }
  return { groups: groups.filter((g) => g.rows.length) };
}
