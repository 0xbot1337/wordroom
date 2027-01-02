// Mistakes and their return in new sentences. Pure; counted from the log (log.js).
//
// Two things are kept apart: the task that was answered wrongly and the rule behind it. A rule has a card with the same
// FSRS intervals as the words (lib/srs.js) and five steps of transfer:
//   1 the same task, 2 the same rule in another sentence, 3 in another kind of task, 4 in a text or mixed, 5 in a full variant.
// A right answer moves the rule one step at most once a day, so a learnt-by-heart answer never closes it.
import { dayKey } from '../../../lib/date.js';
import { rate } from '../../../lib/srs.js';

const DAY = 86_400_000;
export const STEPS = [null, 'То же задание', 'Другое предложение', 'Другой вид задания', 'В тексте и вперемешку', 'Как на экзамене'];
const TEXT = new Set(['a1-a4', 'b4-b8', 'b19-b22', 'a15-a18']);
const exam = (e) => e.mode === 't' || e.mode === 'r';
const key = (e) => `${e.topic}|${e.id}`;
/** An honest right answer: not called a guess and without a hint. */
const sure = (e) => e.right && !e.guess && !e.hint && e.confidence !== 1 && e.confidence !== 2;

/** Every task answered wrongly at least once: { topic, id, skills, wrong, rightSince, first, last, at, chosen, confidence, reason, state, severity }. */
export function errorList(events, now = Date.now()) {
  const map = new Map();
  for (const e of events) {
    const k = key(e), r = map.get(k);
    if (e.kind === 'mark') { if (r) r.reason = e.reason; continue; }
    if (e.blank) continue;
    if (!e.right) {
      const x = r ?? { topic: e.topic, id: e.id, skills: e.skills, wrong: 0, first: e.at, reason: null };
      map.set(k, { ...x, wrong: x.wrong + 1, last: e.at, at: e.at, chosen: e.chosen, confidence: e.confidence, level: e.level, test: exam(e), rightSince: 0, sureAt: null });
    } else if (r) { r.at = e.at; if (sure(e)) { r.rightSince++; r.sureAt = e.at; } }
  }
  return [...map.values()].map((r) => {
    // One right answer on the same day is «corrected», not «learnt»: a second one a day later closes the task.
    const state = !r.rightSince ? 'open' : r.sureAt - r.last >= DAY ? 'fixed' : 'again';
    const fresh = Math.max(0, 1 - (now - r.last) / (60 * DAY));
    const careless = r.reason === 'care' || r.reason === 'typo';
    const severity = (r.wrong - 1) * 1.5 + (r.confidence >= 4 ? 2 : 0) + (r.test ? 1 : 0) + fresh - (careless ? 1 : 0) - (state === 'fixed' ? 2 : 0);
    return { ...r, state, severity };
  }).sort((a, b) => b.last - a.last);
}

/** «Мои ошибки»: the filters of the section. */
export const ERROR_VIEWS = {
  all: { title: 'Все', test: () => true },
  repeated: { title: 'Повторяющиеся', test: (e) => e.wrong > 1 && e.state !== 'fixed' },
  recent: { title: 'Недавние', test: (e, now) => now - e.last < 7 * DAY },
  due: { title: 'Пора повторить', test: (e, now, due) => e.state !== 'fixed' && due.has(e.skills[0]) },
  fixed: { title: 'Исправленные', test: (e) => e.state === 'fixed' },
};

/** What kind of step an answer is for a rule that failed in `card`. */
function contextOf(e, card) {
  if (exam(e)) return 5;
  if (card.tasks.has(key(e))) return 1;
  if (e.mode === 'x' || e.mode === 'd' || (TEXT.has(e.topic) && !card.topics.has(e.topic))) return 4;
  return card.topics.has(e.topic) ? 2 : 3;
}

/** Rules with mistakes: Map «skill» -> { skill, step 1–5, done, due, card, lapses, wrong, tasks, topics, last }. */
export function ruleCards(events, { now = Date.now(), retention = 0.9 } = {}) {
  const map = new Map();
  for (const e of events) {
    if (e.kind !== 'answer' || e.blank || e.at > now) continue;
    const skill = e.skills[0];
    if (!skill) continue;
    let c = map.get(skill);
    const day = dayKey(new Date(e.at));
    if (!e.right) {
      c ??= { skill, step: 1, done: false, card: null, lapses: 0, wrong: 0, tasks: new Set(), topics: new Set(), day: null, good: 0, here: 0 };
      c.step = c.wrong ? Math.max(1, Math.min(c.step, 5) - 1) : 1;
      if (c.wrong) c.lapses++;
      c.wrong++; c.done = false; c.good = 0; c.here = 0;
      c.tasks.add(key(e)); c.topics.add(e.topic);
      c.card = rate(c.card, 1, new Date(e.at), { retention, fuzz: false }).card;
      c.day = day; c.last = e.at;
      map.set(skill, c);
    } else if (c && !c.done) {
      const context = contextOf(e, c);
      // Only one review a day moves the card; a guess repeats the rule without a step up.
      if (c.day === day) continue;
      if (!sure(e)) { c.card = rate(c.card, 2, new Date(e.at), { retention, fuzz: false }).card; c.day = day; c.last = e.at; continue; }
      if (context === 1 && c.step > 1) continue; // the same old task again: fine, but not a new proof
      c.card = rate(c.card, e.confidence === 5 && context > c.step ? 4 : 3, new Date(e.at), { retention, fuzz: false }).card;
      c.good++; c.day = day; c.last = e.at;
      // Two new sentences on different days stand for any step of any rule: some rules live in one kind of task only.
      c.here++;
      if (context >= c.step || c.here >= 2) { c.here = 0; if (c.step >= 5) c.done = true; else c.step++; }
    }
  }
  return map;
}
export const dueAt = (c) => (c.card?.due ? Date.parse(c.card.due) : 0);
/** Rules whose time has come, the longest waiting first. Counted in local days, like the words (isDue in lib/srs.js). */
export const dueRules = (cards, now = Date.now()) => [...cards.values()].filter((c) => !c.done && dayKey(new Date(dueAt(c))) <= dayKey(new Date(now))).sort((a, b) => dueAt(a) - dueAt(b) || (a.skill < b.skill ? -1 : 1));

/** Advice from the learner's own marks: { reason, n, text } for the most frequent one, or null. */
export function reasonAdvice(errors) {
  const n = {};
  for (const e of errors) if (e.reason && e.state !== 'fixed') n[e.reason] = (n[e.reason] ?? 0) + 1;
  const [reason, count] = Object.entries(n).sort((a, b) => b[1] - a[1])[0] ?? [];
  if (!reason || count < 3) return null;
  return {
    reason, n: count,
    text: {
      rule: 'Чаще всего ты не знаешь правило. Начинай с теории, потом решай.',
      words: 'Чаще всего ты путаешь слова. Добавь их в карточки и повторяй парами.',
      text: 'Чаще всего мешает непонятый текст. Читай его дважды и ищи в нём слова из вопроса.',
      care: 'Чаще всего подводит внимание. Перечитывай предложение целиком с выбранным ответом.',
      guess: 'Много ответов наугад. Отмечай их сразу, план вернёт эти правила.',
      typo: 'Много опечаток. Проверяй написание перед отправкой: на экзамене ответ с опечаткой не засчитают.',
    }[reason],
  };
}
