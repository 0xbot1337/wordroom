// Which skills an exam task checks (web/src/views/exams/prep/skills.js). Rules read the topic, the answer and the
// Russian explanation; the first matching rules win. A model or an editor may correct the list: content/exams/<exam>/skills.json
// { "<topic>": { "<item>": ["g.article"] } } goes before the rules.
import { isSkill } from '../../web/src/views/exams/prep/skills.js';

const low = (s) => String(s ?? '').toLowerCase();
const PARTICLE = /^(up|down|off|out|away|back|over|through|along|round|around)$/;

// [skill, pattern over the explanation (Russian text with English terms)]
const WHY = [
  ['g.report', /косвенн|reported/],
  ['g.cond', /услови|conditional|\bwish\b|if only|unless|нереальн|сослагат/],
  ['g.seq', /согласовани\S* врем|future in the past/],
  ['g.passive', /пассив|страдател|passive/],
  ['g.habit', /used to/],
  ['g.tense.future', /future|going to|будущ/],
  ['g.tense.perfect', /perfect/],
  ['g.tense.cont', /continuous|длитс|в процессе/],
  ['g.agree', /подлежащ\S* .{0,60}(единствен|множествен)|окончани\S* \*{0,2}-s|нужн\S* \*{0,2}-s|третье\S* лиц/],
  ['g.tense', /present simple|past simple|прошедш\S* врем|настоящ\S* врем/],
  ['g.comp', /степен|сравнител|превосходн|as \.\.\. as|чем .{0,20}тем/],
  ['g.article', /артикл/],
  ['g.count', /неисчисляем|исчисляем|множественн\S* числ|единственн\S* числ/],
  ['g.part', /причасти/],
  ['g.nonfin', /герунди|инфинитив|\bto do\b|форм\S* (с|на) \*{0,2}-ing|-ing/],
  ['g.inv', /инверси|обратн\S* поряд|so do i|neither/],
  ['g.modal', /модальн|время и лицо уже|\*\*(can|could|may|might|must|should|ought to|need|needn't|have to|had to|can't|mustn't)\*\*/],
  ['g.quest', /хвостик|разделительн|вопрос\S* слов|косвенн\S* вопрос|двойн\S* отрицан|отрицани/],
  ['g.there', /\bthere (is|are|was|were)\b|формальн\S* подлежащ/],
  ['g.adv', /нареч/],
  ['g.order', /порядок слов|ставят\S* перед|стоит перед/],
  ['g.clause', /придаточн|относительн|присоединя/],
  ['g.link', /союз/],
  ['g.pron', /местоимен|притяжательн|возвратн/],
  ['g.det', /some|any|much|many|few|little|each|every|both|either|another|other|all|none/],
  ['v.phrasal', /фразов/],
  ['v.govern', /требует предлог|предлог/],
];
const pick = (why, allowed = null) => WHY.filter(([id, re]) => (!allowed || allowed(id)) && re.test(why)).map(([id]) => id);

const LINK = /^(although|though|because|but|so|and|or|while|when|whereas|since|until|till|unless|if|than|as|whether|however|before|after|once|nor|yet)$/;
const PRON = /^(it|its|he|she|him|her|his|hers|they|them|their|theirs|we|us|our|ours|you|your|yours|me|my|mine|myself|yourself|himself|herself|itself|ourselves|themselves|one|ones|something|anything|nothing|somebody|anybody|nobody|everyone|someone|anyone)$/;
const DET = /^(some|any|no|none|much|many|few|little|less|each|every|both|either|neither|another|other|others|all|enough|several|most|half)$/;
const REL = /^(who|whom|whose|which|that|what|where|why|how)$/;
const MODAL = /^(can|could|may|might|must|should|ought|would|shall|cannot|can't|couldn't|needn't|mustn't|shouldn't)$/;
const AUX = /^(be|am|is|are|was|were|been|being|have|has|had|do|does|did|will)$/;
const PREP = /^(in|on|at|to|for|of|from|with|without|by|about|into|onto|through|across|over|under|between|among|against|during|towards?|along|past|behind|near|off|upon|like|except|since|until|till)$/;
const POLITE = /просьб|предлож|приглаш|разреш|извин|благодар|вежлив|комплимент|совет|поздрав/;

function gapWord(w, why) {
  const out = [];
  if (/фразов/.test(why)) out.push('v.phrasal');
  if (/^(a|an|the)$/.test(w)) out.push('g.article');
  else if (REL.test(w) && !/союз/.test(why)) out.push('g.clause');
  else if (MODAL.test(w)) out.push(/услови|if/.test(why) ? 'g.cond' : 'g.modal');
  else if (PRON.test(w)) out.push(/формальн|it takes|безличн/.test(why) ? 'g.there' : 'g.pron');
  else if (w === 'there') out.push('g.there');
  else if (DET.test(w)) out.push('g.det');
  else if (/^(more|most|than|less|least|as)$/.test(w) && /сравн|степен|as/.test(why)) out.push('g.comp');
  else if (AUX.test(w)) out.push(pick(why, (id) => /^g\.(passive|tense|cond|quest|inv|there|agree)/.test(id))[0] ?? 'g.tense');
  else if (w === 'to' && /инфинитив|to do|to \+|have to|used to/.test(why)) out.push(/used to/.test(why) ? 'g.habit' : 'g.nonfin');
  else if (LINK.test(w) && !/предлог/.test(why)) out.push('g.link');
  else if (PREP.test(w) || PARTICLE.test(w)) { if (!out.length) out.push(govern(why)); }
  else if (!out.length) out.push('v.context');
  return out;
}
/** A preposition chosen by another word, by a set phrase or by time and place. */
function govern(why) {
  // «**guilty of sth** — …», «**by mistake**»: the phrase itself says whether a word rules the preposition.
  const phrase = /\*\*([a-z' ]+)\*\*/.exec(why)?.[1]?.split(' ') ?? [];
  if (/\b(sth|sb|smth|smb|doing sth)\b/.test(why)) return PARTICLE.test(phrase[1] ?? '') ? 'v.phrasal' : 'v.govern';
  if (/времен|час|дат|месяц|год|недел|день|дня|утр|вечер|место|месте|сторон|внутр|поверхност|движени|город|стран|действия/.test(why) && !/выражени|устойчив/.test(why)) return 'g.prep';
  if (PARTICLE.test(phrase.at(-1) ?? '') && phrase.length === 2) return 'v.phrasal';
  if (phrase.length > 1 && phrase.length < 5) return PREP.test(phrase[0]) ? 'v.fixed' : 'v.govern';
  if (/фразов/.test(why)) return 'v.phrasal';
  if (/выражени|устойчив|без артикля/.test(why)) return 'v.fixed';
  if (/(с|что|кого|кому|чему|чем|ком|чём)-(то|нибудь)|something|somebody|\bdoing\b|требует|после (глагол|прилагательн|существительн)|глагол/.test(why)) return 'v.govern';
  return 'g.prep';
}

const NEG = /^(un|in|im|il|ir|dis|mis|non)/;
function formed(item, why) {
  const a = low(item.answers?.[0]).split(' ').at(-1);
  const base = low(item.base ?? /от ([A-Z' -]+)\./.exec(item.q ?? '')?.[1]);
  const out = [];
  if ((NEG.test(a) && !NEG.test(base)) || (/less(ly|ness)?$/.test(a) && !/less$/.test(base))) out.push('v.form.neg');
  if (/наречи/.test(why) && /ly$|hard|fast|well|late|early/.test(a)) out.push('v.form.adv');
  else if (/глагол\S* в|нужен глагол|нужна форма глагол|нужно сказуем/.test(why) && !/существительн|прилагательн/.test(why)) out.push('v.form.verb');
  else if (/прилагательн/.test(why) && !/нужно существительн|нужен человек|перед прилагательн/.test(why)) out.push('v.form.adj');
  else if (/существительн|человек|професси|множествен/.test(why)) out.push('v.form.noun');
  else if (/(ful|ous|able|ible|ive|ical|ic|ish|less|al|ary|ed|ing|y)$/.test(a) && !/(ly|ity|ty)$/.test(a)) out.push('v.form.adj');
  else if (/ly$/.test(a)) out.push('v.form.adv');
  else if (/(ion|ions|ment|ments|ness|ity|ty|ance|ence|er|or|ers|ors|ist|ists|ship|th|hood|dom|ism|ure|al)$/.test(a)) out.push('v.form.noun');
  return out.length ? out : ['v.form'];
}

function reading(q) {
  const s = low(q);
  if (/refer to|stand for\b|instead of the word|does '?(it|they|this|that|them|one)/.test(s)) return ['r.cohesion'];
  if (/main (idea|point|purpose)|mainly about|best title|title|text about|message|sums? up/.test(s)) return ['r.main'];
  if (/closest in meaning|mean by|means?\b|meaning|phrase|word\b|expression/.test(s)) return ['r.word'];
  if (/writer|author|narrator/.test(s) && /feel|attitude|opinion|purpose|why does|think|mention|tone/.test(s)) return ['r.author'];
  if (/infer|conclude|suggest|imply|implies|can we|probably|most likely|learn about/.test(s)) return ['r.infer'];
  return ['r.detail'];
}

function lexical(item, why) {
  if (/фразов|частиц/.test(why)) return ['v.phrasal'];
  if (/устойчив|выражени|идиом/.test(why)) return ['v.fixed'];
  if (/предлог/.test(why)) return ['v.govern'];
  if (/make|do\b|take|сочета|употребля|говорят|не (ставят|говорят)/.test(why)) return ['v.colloc'];
  if ((item.options ?? []).filter((o) => PREP.test(low(o)) || PARTICLE.test(low(o))).length >= 3) return [govern(why)];
  const opts = (item.options ?? []).map(low);
  const near = opts.filter((o) => o[0] === opts[0]?.[0]).length;
  if (near >= 3 || /обычно бывает|не путай|похож/.test(why)) return ['v.confuse'];
  return ['v.syn'];
}

/** Skills of one item, the main one first; at most three. */
export function skillsOf(topic, item, own = null) {
  if (Array.isArray(own) && own.length && own.every(isSkill)) return own.slice(0, 3);
  const why = low(item.why), answer = low(item.answers?.[0] ?? item.options?.[item.answer]);
  let out;
  if (topic === 'a5') out = ['g.article'];
  else if (topic === 'a15-a18') out = reading(item.q);
  else if (topic === 'a13-a14') out = [POLITE.test(why) ? 's.polite' : 's.react'];
  else if (topic === 'b19-b22') out = formed(item, why);
  else if (topic === 'a9-a12') out = lexical(item, why);
  else if (topic === 'b1-b3') out = [govern(why)];
  else if (topic === 'b4-b8') out = gapWord(answer, why);
  else if (topic === 'b9-b18') {
    const g = gapWord(answer, why);
    const main = /повторя|дважды|уже (есть|служит|значит|построен)|два(жды)? /.test(why) && !/артикл/.test(why) ? 'g.double' : null;
    out = [main, ...g].filter(Boolean);
  } else if (topic === 'a1-a4') out = pick(why, (id) => /^g\.(tense|passive|cond|seq|report|modal|nonfin|habit|part|agree)/.test(id));
  else if (topic === 'a6') {
    out = pick(why, (id) => id !== 'g.article' && id !== 'v.phrasal');
    if (LINK.test(answer.split(' ')[0]) && !out.includes('g.comp')) out.unshift('g.link');
    if (/\?$/.test(item.q ?? '') && /, ___\?/.test(item.q ?? '')) out = ['g.quest'];
  } else {
    out = pick(why);
    if (!out.length) out = /сочета|«сделать|разниц|путай|едва|значит/.test(why) && !/\b(sth|sb)\b/.test(why) ? ['v.confuse'] : [govern(why)];
  }
  out = [...new Set(out)].filter(isSkill).slice(0, 3);
  return out.length ? out : [topic.startsWith('a1') ? 'g.tense' : 'g.other'];
}
