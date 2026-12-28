import { alternatives, normalize } from '../../lib/normalize.js';
import { hasCyrillic, keyReadings } from '../../lib/keyboard.js';
import { label, shuffle } from './lex.js';

// These are sense constraints, not a list of words sharing a Russian gloss.
// The first two fields describe a lemma task and a separate, inflected gap task.
const frames = {
  'kennen:verb': ['знать человека или место', 'Ich ___ die Stadt gut.', 'kenne'],
  'wissen:verb': ['знать факт или ответ', 'Ich ___, wo die Stadt liegt.', 'weiß'],
  'wann:adv': ['когда (вопрос о времени)', '___ beginnt der Kurs?', 'wann'],
  'wenn:conj': ['когда (каждый раз, когда)', 'Ich lese, ___ ich Zeit habe.', 'wenn'],
  'ein:num': ['один перед существительным среднего рода', 'Nur ___ Kind fehlt.', 'ein'],
  'eins:num': ['один при счёте', 'Drei, zwei, ___, los!', 'eins'],
  'schon:adv': ['уже', 'Er ist ___ da.', 'schon', 'bereits'],
  'bereits:adv': ['уже', 'Er ist ___ da.', 'bereits', 'schon'],
  'einladen:verb': ['приглашать в гости', 'Ich ___ dich zum Essen ___.', 'lade ein'],
  'vorstellen:verb': ['представлять кого-либо при знакомстве', 'Ich ___ dir Lea ___.', 'stelle vor'],
  'unterhalten:verb': ['развлекать', 'Die Band ___ die Gäste.', 'unterhält'],
  'werden:verb': ['становиться', 'Es ___ kalt.', 'wird'],
  'gerade:adj': ['чётный (о числе)', 'Vier ist eine ___ Zahl.', 'gerade'],
  'der:pron': ['который (о мужчине)', 'Der Mann, ___ hier wohnt, ist Arzt.', 'der'],
  'wollen:verb': ['хотеть', 'Wir ___ Deutsch lernen.', 'wollen'],
  'Treppe:noun': ['лестница между этажами', 'Nimm die ___ statt des Aufzugs.', 'Treppe'],
  'filmen:verb': ['снимать на видео', 'Darf ich hier ___?', 'filmen'],
  'abnehmen:verb': ['снимать с себя головной убор', 'Bitte den Hut ___.', 'abnehmen'],
  'Partei:noun': ['политическая партия', 'Die ___ gewinnt die Wahl.', 'Partei'],
  'Partie:noun': ['партия в игре', 'Wir spielen eine ___ Schach.', 'Partie'],
  'Gerücht:noun': ['слух, непроверенная новость', 'Das ist nur ein ___.', 'Gerücht'],
  'Orgel:noun': ['орган (музыкальный инструмент)', 'Sie spielt in der Kirche ___.', 'Orgel'],
  'See:noun': ['озеро', 'Wir schwimmen im ___.', 'See'],
  'Bank:noun': ['скамейка в парке', 'Wir sitzen auf einer ___ im Park.', 'Bank'],
  'Wort:noun': ['слово как отдельная единица языка', 'Dieses ___ hat mehrere Bedeutungen.', 'Wort'],
  'Band:noun': ['лента, тесьма', 'Sie bindet ein ___ um das Geschenk.', 'Band'],
  'Schloss:noun': ['замок для ключа', 'Der Schlüssel steckt im ___.', 'Schloss'],
  'Messe:noun': ['месса в церкви', 'Der Priester feiert die ___.', 'Messe'],
};
const neutral = new Set(['schon:adv', 'bereits:adv']);

// Block conflicting versions of the editorial records, including in distractors.
// Newer packs may carry the revised trilingual example under the same stable ID.
const revised = {
  'einladen:verb': ['приглашать', 'invite', 'lade'],
  'werden:verb': ['становиться', 'become', 'wird'],
  'gerade:adj': ['чётный', 'even', 'Zahl'],
  'vorstellen:verb': ['представлять', 'introduce', 'stelle'],
  'unterhalten:verb': ['развлекать', 'entertain', 'unterhält'],
  'Messe:noun': ['месса', 'mass', 'Priester'],
  'Nachhaltigkeit:noun': ['устойчивое развитие', 'sustainability', 'Nachhaltigkeit'],
};
const suspect = {
  'fördern:verb': 'требовать', 'hinnehmbar:adj': 'неприемлемый', 'steinreich:adj': 'каменистый',
  'Kiesel:noun': 'кремень', 'Eisregen:noun': 'град', 'Drehleier:noun': 'шарманка',
  'Nussbaum:noun': 'грецкий орех, орех', 'einhändig:adj': 'однорукий', 'Böse:noun': 'зло',
  'erschwinglich:adj': 'общедоступный', 'gemeinfrei:adj': 'общедоступный', 'anführen:verb': 'цитировать',
  'Darbietung:noun': 'предложение', 'entschlafen:verb': 'засыпать', 'eher:adv': 'раньше',
  'Grenadine:noun': 'гранат',
};
export function needsReview(w) {
  if (!w?.id || typeof w.w !== 'string' || typeof w.ru !== 'string' || !w.w.trim() || !w.ru.trim()) return true;
  if (suspect[w.id] === w.ru || (w.id === 'Leiter:noun' && w.de?.startsWith('Person,'))) return true;
  if (w.id === 'Rat:noun' && (w.pl || w.ru.includes('('))) return true;
  const check = revised[w.id];
  return !!check && !(w.ru.startsWith(check[0]) && w.en?.toLowerCase().includes(check[1]) && w.ex?.includes(check[2]));
}

export const meaning = w => frames[w.id]?.[0] ?? w.ru;
const form = s => typeof s === 'string' && /^[\p{L}][\p{L} -]*$/u.test(s);
const articles = ['der', 'die', 'das'];
const cache = new WeakMap();

// Index all levels together, including folder runs. Never infer synonyms from collisions.
export function wordIndex(words) {
  if (cache.has(words)) return cache.get(words);
  const byId = new Map(), byLevel = new Map(), byPart = new Map(), clues = new Map(), labels = new Map();
  const ambiguous = new Set(), safe = new Set(), homographs = new Set();
  for (const w of words) {
    byId.set(w.id, w);
    // A withdrawn entry can still be a valid answer to another word's clue.
    if (!w.w || !w.ru) continue;
    const de = normalize(label(w));
    if (labels.has(de)) {
      homographs.add(labels.get(de));
      homographs.add(w.id);
    } else labels.set(de, w.id);
    const key = normalize(meaning(w));
    const previous = clues.get(key);
    if (!previous) clues.set(key, w);
    else if (!neutral.has(w.id) || !neutral.has(previous.id)) {
      ambiguous.add(w.id);
      ambiguous.add(previous.id);
    }
    if (needsReview(w)) continue;
    safe.add(w.id);
    if (!byLevel.has(w.level)) byLevel.set(w.level, []);
    byLevel.get(w.level).push(w);
    const part = w.level + ':' + w.p;
    if (!byPart.has(part)) byPart.set(part, []);
    byPart.get(part).push(w);
  }
  const index = { words, byId, byLevel, byPart, safe, ambiguous, homographs };
  cache.set(words, index);
  return index;
}

function gap(w) {
  const frame = frames[w.id];
  if (frame) return { text: frame[1], answers: frame.slice(2) };
  if (typeof w.ex !== 'string' || !form(w.w) || w.w.includes(' ')) return null;
  let count = 0;
  const text = w.ex.replace(/[\p{L}\p{M}-]+/gu, part => {
    if (part !== w.w && !(part === w.w[0].toUpperCase() + w.w.slice(1) && w.ex.startsWith(part))) return part;
    count++;
    return '___';
  });
  return count === 1 && /\p{L}/u.test(text) ? { text, answers: [w.w] } : null;
}

export function eligible(w, kind, index) {
  if (!index.safe.has(w.id)) return false;
  if (kind === 'article' || kind === 'plural') {
    return w.p === 'noun' && articles.includes(w.art) && (kind === 'article' || form(w.pl));
  }
  if (kind === 'context' || kind === 'spell' || kind === 'reverse') {
    if (index.ambiguous.has(w.id)) return false;
    return kind === 'context' ? !!gap(w) : form(w.w);
  }
  if (kind === 'phrases' && w.p !== 'phrase' && !w.w.includes(' ')) return false;
  if (kind === 'daily') return !index.homographs.has(w.id) || eligible(w, 'spell', index);
  return !index.homographs.has(w.id);
}

// Short labels are only used for recognition. Keep the full sense for recall.
const short = {
  'ich:pron': 'я', 'du:pron': 'ты', 'wir:pron': 'мы', 'ihr:pron': 'вы', 'es:pron': 'оно',
  'sich:pron': 'себя', 'man:pron': 'люди вообще', 'der:pron': 'который',
};
function gloss(w) {
  const text = meaning(w);
  if (short[w.id]) return short[w.id];
  return [...new Set(text.split(';').map(x=>x.trim()).filter(Boolean))].slice(0,3).join('; ');
}

function optionsFor(w, reverse, index, familiar) {
  if (!reverse && w.id === 'Hallo:intj') return shuffle(['привет', 'пока', 'спасибо', 'прости']);
  const key = reverse ? label : gloss;
  const answer = key(w);
  const options = [answer];
  const lemmas = new Set([normalize(w.w)]);
  const sensesOf = x => [...alternatives(meaning(x)), ...alternatives(x.ru), normalize(gloss(x))];
  const glosses = new Set(sensesOf(w));
  if (neutral.has(w.id)) { lemmas.add('bereits'); lemmas.add('schon'); }
  const seen = familiar.has(w.id);
  const pool = index.byPart.get(w.level + ':' + w.p) || [];
  for (const x of shuffle(pool)) {
    if (reverse && familiar.has(x.id) !== seen) continue;
    if (lemmas.has(normalize(x.w)) || index.homographs.has(x.id)) continue;
    const option = key(x);
    const difference = Math.abs(option.length - answer.length);
    if (difference > Math.max(3, Math.min(option.length, answer.length) * .8)) continue;
    if (Math.abs(option.split(' ').length - answer.split(' ').length) > 1) continue;
    const senses = sensesOf(x);
    if (senses.some(s => glosses.has(s))) continue;
    options.push(option);
    senses.forEach(s => glosses.add(s));
    lemmas.add(normalize(x.w));
    if (options.length === 4) break;
  }
  return shuffle(options);
}

export function question(w, kind, index, familiar = new Set()) {
  if (!eligible(w, kind, index)) return null;
  const clue = meaning(w);
  if (kind === 'article') return { kind, prompt: w.w, clue, answers: [w.art], choices: articles };
  if (kind === 'plural') return { kind, prompt: label(w), clue, answers: [w.pl], choices: [] };
  if (kind === 'context') {
    const { text, answers } = gap(w);
    return { kind, prompt: text, clue, answers, choices: [] };
  }
  if (kind === 'spell') {
    const answers = neutral.has(w.id) ? frames[w.id].slice(2) : [w.w];
    return { kind, prompt: clue, answers, choices: [] };
  }
  const reverse = kind === 'reverse';
  const choices = optionsFor(w, reverse, index, familiar);
  if (choices.length < 4) return null;
  return { kind, prompt: reverse ? clue : label(w), answers: [reverse ? label(w) : gloss(w)], choices };
}

export function answerError(q, value) {
  if (q.choices.length) return q.choices.includes(value) ? '' : 'Выбери один из вариантов.';
  const input = normalize(readTyped(q, value));
  if (!input) return 'Введи ответ или выбери «Не знаю».';
  if (!/^[\p{Script=Latin} \-]+$/u.test(input)) return 'Введи один ответ латиницей.';
  if (q.answers.some(a => normalize(a) === input)) return '';
  if (/^(der|die|das) /.test(input) && q.answers.every(a => !/^(der|die|das) /i.test(a))) {
    return 'Напиши ответ без артикля.';
  }
  if (!q.answers.some(a => a.split(' ').length === input.split(' ').length)) {
    return 'Проверь количество слов в ответе.';
  }
  return '';
}

/** A right answer typed with the Russian layout on, as the keys mean it (QWERTZ or QWERTY). Other Cyrillic stays. */
export function readTyped(q, value) {
  if (value == null || q.choices.length || !hasCyrillic(value)) return value;
  return keyReadings(value).find(v => q.answers.some(a => normalize(a) === normalize(v))) ?? value;
}

export function evaluate(q, value) {
  value = readTyped(q, value);
  // null is the explicit «Не знаю» action. Empty or malformed submissions never rate a card.
  if (value !== null && answerError(q, value)) return null;
  const matched = q.answers.find(a => normalize(a) === normalize(value));
  return { value, ok: !!matched, alternate: matched && matched !== q.answers[0] ? matched : null };
}

export function channelFor(kind) {
  if (kind === 'article' || kind === 'plural') return 'form';
  if (kind === 'spell' || kind === 'context') return 'recall';
  return 'recognition';
}

export function countAnswer(previous, kind, ok) {
  const channel = channelFor(kind);
  const increment = record => ({
    tries: (record?.tries || 0) + 1,
    right: (record?.right || 0) + Number(ok),
  });
  const channels = previous?.channels;
  return {
    ...increment(previous),
    channels: { ...channels, [channel]: { ...increment(channels?.[channel]), last: ok } },
  };
}
