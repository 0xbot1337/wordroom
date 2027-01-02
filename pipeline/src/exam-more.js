// More CT training out of sentences the site already has: the dictionary's own examples and the prepositions lists.
// Only changes that are certainly wrong (or certainly the only right form) are used; every rule names its reason.
//   node pipeline/src/exam-more.js     writes content/exams/ct/bank/{a6,a7-a8,b1-b3,b9-b18}--more.json
// Run it after the dictionary build, then build again: exams.js adds these files to their topics.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOPICS } from './exam-bank.js';
import { unsuitable } from './lib/suitable.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA = join(ROOT, 'web', 'public', 'data');
const BANK = join(ROOT, 'content', 'exams', 'ct', 'bank');
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const TIMES = 4; // the bank becomes this many times larger
const PER_SET = 10;

export const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; h ^= h >>> 13; h = Math.imul(h, 1540483477) >>> 0; return (h ^ (h >>> 15)) >>> 0; };
const mixed = (list, key) => [...list].sort((a, b) => hash(key(a)) - hash(key(b)));
const LEVEL = { A1: 'easy', A2: 'easy', B1: 'medium', B2: 'hard' };
const wordsOf = (s) => s.split(' ');
const bare = (w) => w.replace(/[^A-Za-z'’-]/g, '');

const MODALS = "can|could|must|should|will|would|might|may|can't|couldn't|mustn't|shouldn't|won't|wouldn't";
const NEG = "don't|doesn't|didn't";
const TO_VERBS = 'want|wants|wanted|decided|hope|hopes|hoped|plan|plans|planned|agreed|refused|promised|managed|need|needs|needed';
const ING_VERBS = 'enjoy|enjoys|enjoyed|finished|avoid|avoids|avoided|suggested|mind';
const DETS = 'the|a|an|my|your|his|her|our|their|this|that|these|those|me|him|us|them|it|some|any';

const isDet = (t) => new RegExp(`^(${DETS})$`).test(t);
// «He was told the news» is right too
const TWO_OBJECTS = /^(gave|told|showed|taught|offered|sent|asked|paid|bought|promised|lent|handed|awarded|granted|denied|refused|charged|read|made|called|left|named|considered|elected|won|brought|found|got|had)$/;

/** Splits a sentence into five parts with word `at` (and `n` words from it) inside one part; its place depends on the sentence. */
export function fiveParts(sentence, at, n = 1) {
  const w = wordsOf(sentence);
  if (w.length < 6) return null;
  const cuts = [];
  for (let a = 1; a < w.length - 3; a++) for (let b = a + 1; b < w.length - 2; b++) for (let c = b + 1; c < w.length - 1; c++) for (let d = c + 1; d < w.length; d++) {
    const edges = [0, a, b, c, d, w.length];
    const bad = edges.findIndex((x, i) => i < 5 && at >= x && at + n <= edges[i + 1]);
    if (bad < 0) continue;
    const sizes = edges.slice(1).map((x, i) => x - edges[i]);
    if (Math.max(...sizes) > Math.ceil(w.length / 5) + 1) continue;
    cuts.push({ edges, bad });
  }
  if (!cuts.length) return null;
  const places = [...new Set(cuts.map((c) => c.bad))];
  const place = places[hash(sentence) % places.length];
  const fits = cuts.filter((c) => c.bad === place);
  const { edges, bad } = fits[hash(`${sentence}!`) % fits.length];
  return { bad, parts: edges.slice(0, 5).map((x, i) => w.slice(x, edges[i + 1]).join(' ')), from: at - edges[bad] };
}

/** An error task: `wrong` replaces the words [at, at+n) of the right sentence. */
export function errorTask(right, at, n, wrong, why) {
  const w = wordsOf(right);
  const bad = [...w.slice(0, at), ...wrong, ...w.slice(at + n)];
  const cut = fiveParts(bad.join(' '), at, Math.max(1, wrong.length));
  if (!cut) return null;
  const part = wordsOf(cut.parts[cut.bad]);
  const fix = [...part.slice(0, cut.from), ...w.slice(at, at + n), ...part.slice(cut.from + wrong.length)].join(' ');
  return { type: 'error', q: '', parts: cut.parts, answer: cut.bad, fix, why };
}

const find = (sentence, re) => { const m = re.exec(sentence); return m ? { m, at: wordsOf(sentence.slice(0, m.index)).filter(Boolean).length } : null; };

/** Every place in a right sentence where a rule is sure: { kind, at (index of the form), form, options, ... }. */
export function formsIn(sentence, verbs) {
  const out = [];
  const w = wordsOf(sentence);
  for (let i = 0; i + 1 < w.length; i++) {
    const a = w[i].toLowerCase(), form = bare(w[i + 1]);
    if (w[i + 1] !== form && !/[.,!?]$/.test(w[i + 1])) continue;
    const next = w[i + 1] === form ? bare(w[i + 2] ?? '').toLowerCase() : '';
    // «the can», «in May», «his will»: nouns and names, not modals
    if (w[i] !== a || (i > 0 && new RegExp(`^(${DETS}|no|in)$`).test(w[i - 1].toLowerCase()) && /^(can|will|may|must|might|mind|need|plan|hope)$/.test(a) && !/^(it|this|that|these|those)$/.test(w[i - 1].toLowerCase()))) { if (i > 0) continue; }
    const v = verbs.get(form.toLowerCase());
    if (!v || form !== form.toLowerCase()) continue;
    if (new RegExp(`^(${MODALS})$`).test(a) && v.base === form && i > 0) out.push({ kind: 'modal', at: i + 1, form, v, word: a, next });
    if (new RegExp(`^(${NEG})$`).test(a) && v.base === form && i > 0) out.push({ kind: 'neg', at: i + 1, form, v, word: a });
    if (/^(have|has|had)$/.test(a) && v.pp === form && v.pp !== v.past && i > 0) out.push({ kind: 'perfect', at: i + 1, form, v, word: a });
    if (a === 'to' && i > 0 && new RegExp(`^(${TO_VERBS})$`).test(w[i - 1].toLowerCase()) && v.base === form && isDet(next)) out.push({ kind: 'to', at: i + 1, form, v, word: w[i - 1].toLowerCase() });
    if (new RegExp(`^(${ING_VERBS}|without|by)$`).test(a) && v.ing === form && i > 0) out.push({ kind: 'ing', at: i + 1, form, v, word: a });
    if (/^(he|she|it)$/.test(a) && v.third === form && i === 0) out.push({ kind: 'third', at: i + 1, form, v, word: a });
  }
  return out;
}

const WHY = {
  modal: (x) => `После модального глагола **${x.word}** смысловой глагол стоит в начальной форме без **to**: **${x.word} ${x.form}**.`,
  neg: (x) => `Время и лицо уже показывает **${x.word}**, поэтому дальше начальная форма: **${x.word} ${x.form}**.`,
  perfect: (x) => `После **${x.word}** в Perfect нужна третья форма: **${x.v.base} – ${x.v.past} – ${x.v.pp}**.`,
  to: (x) => `После **${x.word}** ставится инфинитив с **to**: **${x.word} to ${x.form}**.`,
  ing: (x) => (/without|by/.test(x.word) ? `После предлога **${x.word}** глагол стоит в форме на **-ing**: **${x.word} ${x.form}**.` : `После **${x.word}** глагол стоит в форме на **-ing**: **${x.word} ${x.form}**.`),
  third: (x) => `С **${x.word}** в Present Simple у глагола есть окончание **-s**: **${x.form}**.`,
};
const wrongForms = (x) => ({
  modal: [`to ${x.v.base}`, x.v.ing, x.v.third], neg: [x.v.third, x.v.ing, `to ${x.v.base}`], perfect: [x.v.past, x.v.base, x.v.ing],
  to: null, ing: [`to ${x.v.base}`, x.v.base, x.v.third], third: [x.v.base, x.v.ing, `to ${x.v.base}`],
})[x.kind];

export function choiceOfForm(sentence, x) {
  const w = wordsOf(sentence);
  const from = x.kind === 'to' ? x.at - 1 : x.at;
  const right = x.kind === 'to' ? `to ${x.form}` : x.form;
  const wrong = x.kind === 'to' ? [x.v.base, x.v.ing, x.v.third] : wrongForms(x);
  const tail = w[x.at].slice(x.form.length);
  if (new Set([right, ...wrong]).size !== 4) return null;
  // «He have gone / he had went» must have no second right answer: past or present alone never fits these places.
  return { type: 'choice', q: [...w.slice(0, from), `___${tail}`, ...w.slice(x.at + 1)].join(' '), right, wrong, why: WHY[x.kind](x) };
}

export function errorOfForm(sentence, x) {
  const tail = wordsOf(sentence)[x.at].slice(x.form.length);
  const wrong = { modal: ['to', x.v.base], neg: [hash(sentence) % 2 ? x.v.third : x.v.past], perfect: [x.v.past], to: [x.v.ing], ing: ['to', x.v.base], third: [x.v.base] }[x.kind];
  if (wrong.at(-1) === x.form && wrong.length === 1) return null;
  if (x.kind === 'to') return errorTask(sentence, x.at - 1, 2, [x.v.base + tail], WHY.to(x));
  return errorTask(sentence, x.at, 1, [...wrong.slice(0, -1), wrong.at(-1) + tail], WHY[x.kind](x));
}

// The synthetic B9–B18 items contain one inserted token. Keep the original sentence visible in feedback.
export function explainExtra(item) {
  if (!item || item.why.includes('После исправления')) return item;
  const [word] = item.answers;
  const tokens = item.q.split(' ');
  const at = tokens.indexOf(word);
  if (at < 0 || tokens.lastIndexOf(word) !== at) throw new Error('Ambiguous insertion: ' + item.q);
  const next = bare(tokens[at + 1] ?? '');
  let why = item.why;
  if (word === 'the') why = 'Чтобы сохранить принадлежность, оставь **' + next + '**. Перед притяжательным определителем здесь не нужен артикль **the**.';
  if (word === 'much') why = 'Здесь естественное сочетание — **very ' + next + '**. Не путай его с **very much** в выражениях вроде *Thank you very much*.';
  if (word === 'did') why = 'Форма **' + next + '** уже передаёт прошедшее время. После усилительного **did** понадобилась бы начальная форма глагола.';
  if (word === 'in' || word === 'on') why = 'Здесь **' + next + (word === 'in' ? ' ' + bare(tokens[at+2]) : '') + '** само указывает время действия. Убери **' + word + '**.';
  tokens.splice(at,1);
  return {...item, why: why + ' После исправления — *' + tokens.join(' ') + '*'};
}
export const extraInstruction = 'В каждом предложении выпиши одно лишнее слово. Сохрани время действия и указание на то, кому что принадлежит.';

/** A sentence with one word too many: { q, answers, why } or null. */
export function extraWord(sentence, verbs) {
  const w = wordsOf(sentence);
  const add = (at, word, why) => ({ q: [...w.slice(0, at), word, ...w.slice(at)].join(' '), word, why });
  const list = [];
  for (const x of formsIn(sentence, verbs)) {
    if (x.kind === 'modal') list.push(add(x.at, 'to', WHY.modal(x)), x.next && isDet(x.next) && x.v.pp !== x.form && add(x.at, 'be', `После **${x.word}** сразу идёт смысловой глагол: **${x.word} ${x.form}**. Слово **be** здесь лишнее.`));
    if (x.kind === 'neg') list.push(add(x.at, 'to', `После **${x.word}** глагол стоит без **to**: **${x.word} ${x.form}**.`));
    if (x.kind === 'third') list.push(add(x.at, 'is', `Перед глаголом в Present Simple **is** не нужен: **${x.word} ${x.form}**.`));
    if (x.kind === 'ing') list.push(add(x.at, 'to', WHY.ing(x)));
  }
  w.forEach((raw, i) => {
    const t = raw.toLowerCase(), next = bare(w[i + 1] ?? '').toLowerCase(), prev = (w[i - 1] ?? '').toLowerCase();
    if (/^(my|your|his|our|their)$/.test(t) && next && !/^(the|a|an|of|all|both)$/.test(prev) && i > 0) list.push(add(i, 'the', `Перед **${t}** артикль не ставится: **${t} ${next}**.`));
    if (/^(bigger|better|smaller|older|younger|taller|faster|cheaper|easier|stronger|worse|longer|warmer|colder)$/.test(bare(t)) && !/^(much|no|even|far|more|the)$/.test(prev) && i > 0 && (next === 'than' || /[.!?]$/.test(raw) || prev === 'a')) list.push(add(i, 'more', `**${bare(t)}** уже сравнительная степень, **more** перед ней не нужно.`));
    if (/^(he|she|we|they)$/.test(t) && i === 0) { const v = verbs.get(next); if (v && v.past === next && v.past !== v.base && w[1] === next) list.push(add(1, 'did', `В утвердительном предложении в Past Simple **did** не нужен: **${t} ${next}**.`), add(1, 'was', `Глагол **${next}** уже стоит в Past Simple и сам показывает время, **was** здесь лишнее.`)); if (v && (!isDet(bare(w[2] ?? '').toLowerCase()) || TWO_OBJECTS.test(next))) list.splice(list.findIndex((x) => x.word === 'was' && x.q.split(' ')[1] === 'was'), list.some((x) => x.word === 'was') ? 1 : 0); }
    if (/^(yesterday|tomorrow)[.,!?]?$/.test(t) && i > 0 && !/^(since|until|till|by|from|for|of|like|than|before|after|the)$/.test(prev)) list.push(add(i, 'on', `Перед **${bare(t)}** предлог не ставится.`));
    if (/^(last|next)$/.test(t) && /^(morning|week|month|year|summer|winter|day|weekend|evening)$/.test(next) && i > 0 && !/^(of|for|from|by|than|until|since|the|during|like|about|is|are|was|were|and|to|before|after|in|on|at|it|over|late|early|later|earlier|me|him|her|us|them)$/.test(prev) && !verbs.has(bare(prev))) list.push(add(i, 'in', `Перед сочетаниями с **${t}** предлог не нужен: **${t} ${next}**.`));
    if (/^(very)$/.test(t) && i > 0 && !/^(the|this|that|a|an|so)$/.test(prev) && next && raw === bare(raw) && !/^(much|many|few|little|alive|different|like|alike|own|same|aware)$|(ed|ing|en)$/.test(next)) list.push(add(i + 1, 'much', `С прилагательными и наречиями ставится только **very**: **very ${next}**.`));
  });
  const fine = list.filter((x) => x && x.q.split(' ').filter((t) => bare(t).toLowerCase() === x.word).length === 1);
  if (!fine.length) return null;
  // Rare words first, otherwise «to» is nearly always the answer.
  const rare = fine.filter((x) => x.word !== 'to');
  const { q, word, why } = (rare.length ? rare : fine)[hash(sentence) % (rare.length || fine.length)];
  return explainExtra({ type: 'write', q, answers: [word], why, kind: word });
}

/** Sentences and verb forms of the dictionary: only examples written for the site, A1–B2. */
function sources() {
  const m = read(join(DATA, 'manifest.json'));
  const sentences = new Map(), verbs = new Map();
  for (const l of ['A1', 'A2', 'B1', 'B2']) {
    const rows = read(join(DATA, m.files.levels[l])).words;
    const details = Object.assign({}, ...m.files.details[l].map((f) => { const d = read(join(DATA, f)); return d.words ?? d; }));
    for (const e of rows) {
      const d = details[e.id] ?? {};
      const f = d.forms;
      if (f?.past && f.pp && f.ing && f.third && /^[a-z]+$/.test(e.en) && Object.values(f).every((v) => typeof v === 'string' && /^[a-z]+$/.test(v))) {
        const v = { base: e.en, past: f.past, pp: f.pp, ing: f.ing, third: f.third };
        for (const k of Object.values(v)) if (!verbs.has(k) || k === e.en) verbs.set(k, v);
      }
      for (const x of [...(d.examples ?? []), ...(d.senses ?? []).flatMap((s) => s.ex ?? [])]) {
        if (!['llm', 'wordroom'].includes(x.src) || !x.ru || sentences.has(x.en)) continue;
        const n = wordsOf(x.en).length;
        if (n < 7 || n > 16 || !/^[A-Z][A-Za-z' ,-]+[.!?]$/.test(x.en) || unsuitable(x.en)) continue;
        sentences.set(x.en, LEVEL[l]);
      }
    }
  }
  // a verb form that is also another word (left, felt, thought, found, saw, lay…) tells nothing by itself
  for (const k of ['left', 'felt', 'found', 'saw', 'lay', 'bore', 'wound', 'ground', 'bound', 'rose', 'like', 'read', 'put', 'cut', 'set', 'let', 'hit', 'cost', 'being', 'be', 'do', 'have']) verbs.delete(k);
  return { sentences: mixed([...sentences].map(([en, level]) => ({ en, level })), (x) => x.en), verbs, preps: read(join(DATA, m.files.prepositions)).words };
}

/** Evenly from several kinds, no kind more than its share while others last. */
function balanced(items, need) {
  const kinds = new Map();
  for (const x of items) { if (!kinds.has(x.kind)) kinds.set(x.kind, []); kinds.get(x.kind).push(x); }
  const out = [];
  while (out.length < need && kinds.size) for (const [k, list] of kinds) { if (!list.length) { kinds.delete(k); continue; } if (out.length < need) out.push(list.shift()); }
  return mixed(out, (x) => x.q || x.parts.join(' '));
}

export function build(log = console.log) {
  const { sentences, verbs, preps } = sources();
  const uses = mixed(preps.flatMap((w) => w.uses.map((u) => ({ ...u, word: w, level: LEVEL[w.level] ?? 'hard' }))), (u) => u.ex)
    .filter((u) => (u.ex.match(new RegExp(`\\b${u.prep}\\b`, 'gi')) ?? []).length === 1 && !/\s/.test(u.prep) && new RegExp(`(^| )${u.prep}(?= |[.!?,])`, 'i').test(u.ex));
  const about = (u) => `**${u.form}** — ${u.ru}.`;
  const pool = { 'b1-b3': [], a6: [], 'a7-a8': [], 'b9-b18': [] };
  for (const u of uses) {
    const at = wordsOf(u.ex).findIndex((x) => bare(x).toLowerCase() === u.prep);
    const w = wordsOf(u.ex);
    // With another preposition the same word may fit too: such a sentence is not a task. The translation settles the rest.
    const also = u.word.uses.some((x) => x.prep !== u.prep && !u.not?.includes(x.prep));
    if (!also && u.exRu) pool['b1-b3'].push({ type: 'write', q: w.map((x, i) => (i === at ? `___${x.slice(u.prep.length)}` : x)).join(' ') + ` (${u.exRu})`, answers: [u.prep], why: about(u), level: u.level, kind: u.prep });
    const wrong = (u.not ?? []).filter((x) => /^[a-z]+$/.test(x));
    if (wrong.length && at > 0) {
      const item = errorTask(u.ex, at, 1, [wrong[hash(u.ex) % wrong.length] + w[at].slice(u.prep.length)], about(u));
      if (item) pool['a7-a8'].push({ ...item, level: u.level, kind: 'prep' });
    }
  }
  sentences.forEach(({ en, level }, i) => {
    const forms = formsIn(en, verbs);
    if (i % 3 !== 0) { const x = extraWord(en, verbs); if (x) { pool['b9-b18'].push({ ...x, level }); return; } }
    if (!forms.length) return;
    const x = forms[hash(en) % forms.length];
    const task = i % 2 ? choiceOfForm(en, x) : errorOfForm(en, x);
    if (task) pool[i % 2 ? 'a6' : 'a7-a8'].push({ ...task, level, kind: x.kind });
  });
  const TITLES = { a6: 'Формы глагола', 'a7-a8': 'Предлоги и формы глагола', 'b1-b3': 'Слова со своим предлогом', 'b9-b18': 'Лишнее слово в предложении' };
  for (const [topic, items] of Object.entries(pool)) {
    const bank = read(join(BANK, `${topic}.json`));
    // Sets made earlier stay as they are: results and mistakes of learners are kept by the ids of their tasks.
    const old = existsSync(join(BANK, `${topic}--more.json`)) ? read(join(BANK, `${topic}--more.json`)).sets : [];
    const seen = new Set([...bank.sets, ...old].flatMap((s) => s.items.map((it) => (it.parts?.join(' ') ?? it.q).toLowerCase())));
    const have = bank.sets.reduce((n, s) => n + s.items.length, 0);
    const need = Math.max(0, Math.ceil((have * (TIMES - 1)) / PER_SET) * PER_SET - old.length * PER_SET);
    const fresh = items.filter((it) => { const k = (it.parts?.join(' ') || it.q).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
    const picked = balanced(fresh, need);
    const number = bank.sets.length, sets = old.map((x, i) => ({ ...x, title: `Как на ЦТ ${number + i + 1} · ${TITLES[topic]}` }));
    for (let k = 0; k + PER_SET <= picked.length; k += PER_SET) {
      const n = old.length + k / PER_SET + 1, id = `exam-more-${n}`;
      sets.push({
        id, title: `Как на ЦТ ${number + n} · ${TITLES[topic]}`, exam: true, instruction: topic === 'b9-b18' ? extraInstruction : TOPICS[topic].instruction,
        items: picked.slice(k, k + PER_SET).map(({ kind, right, wrong, type, q, ...it }, i) => {
          const own = `${id}-${i + 1}`;
          if (type !== 'choice') return { id: own, type, q, ...it };
          const options = mixed([right, ...wrong], (o) => `${own}:${q}:${o}`);
          return { id: own, type, q, options, answer: options.indexOf(right), ...it };
        }),
      });
    }
    writeFileSync(join(BANK, `${topic}--more.json`), `${JSON.stringify({ ...bank, id: `${topic}--more`, sets }, null, 1)}\n`);
    log(`${topic}: ${have} + ${sets.length * PER_SET} (${fresh.length} possible, ${need} wanted) ${JSON.stringify(picked.reduce((o, x) => ({ ...o, [x.kind]: (o[x.kind] ?? 0) + 1 }), {}))}`);
  }
}

if (process.argv[1]?.endsWith('exam-more.js')) build();
