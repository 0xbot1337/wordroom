// «Шаг на сегодня»: a check of earlier steps, three questions before the rule, the rule, practice, an own sentence.
import { useMemo, useRef, useState } from 'preact/hooks';
import { ArrowRight, X } from 'lucide-preact';
import { Button, Card, ErrorState, ProgressBar, Skeleton, Textarea, WritingHints } from '../../components/index.js';
import { progress, theory, updateTheory } from '../../lib/store.js';
import { recordActivity } from '../../lib/study.js';
import { getLessonFile, getLessonsIndex, getSearch, rowObject } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { href } from '../../lib/router.js';
import { dayKey } from '../../lib/date.js';
import { countLabel } from '../../lib/labels.js';
import { Blocks } from './blocks.jsx';
import { ruleFor } from './rules.js';
import { RouteItem } from './RouteItem.jsx';
import { dueSteps, itemsOf, keepSentence, nextStep, placeAt, placement, record, sample, testItems, testSteps } from './route-model.js';
import './grammar.css';
import './route.css';

const TRY = 3;
const PRACTICE = 6;
const DAYS = ['день', 'дня', 'дней'];
const sampleOne = (list) => list[Math.floor(Math.random() * list.length)];
const save = (fn) => updateTheory((t) => ({ route: fn(t.route ?? {}) }));
const saveStep = (id, score) => save((r) => ({ ...r, steps: { ...r.steps, [id]: record(r.steps?.[id], score, dayKey()) } }));

/** A word the learner is studying now, for the own sentence. */
async function studiedWord() {
  const ids = [...progress.peek()].filter(([key, p]) => key.startsWith('words:') && p.status === 'learning').map(([key]) => key.slice(6));
  if (!ids.length) return null;
  try {
    const search = await getSearch();
    const row = rowObject(search.byId.get(ids[Math.floor(Math.random() * ids.length)]), search.fields);
    return row ? { en: row.en, ru: row.ru } : null;
  } catch { return null; }
}

/** The one or two sections of the lesson that explain this step. */
export function rulesOf(step, lesson, practice) {
  const part = practice.parts[step.part];
  const votes = new Map();
  for (const id of step.ex) {
    const rule = ruleFor(lesson.sections, part, part.exercises.find((e) => e.id === id) ?? {});
    if (rule) votes.set(rule.index, (votes.get(rule.index) ?? 0) + 1);
  }
  return [...votes].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([i]) => i).sort((a, b) => a - b).map((i) => ({ ...lesson.sections[i], index: i }));
}

async function loadSession(stepId) {
  const index = await getLessonsIndex();
  const steps = index?.route ?? [];
  const route = theory.peek().route ?? {};
  const step = steps.find((s) => s.id === stepId) ?? nextStep(steps, route);
  const meta = (s) => index.grammar.find((l) => l.id === s.lesson);
  const due = stepId ? [] : dueSteps(steps, route, dayKey());
  const cards = [];
  for (const s of due) {
    if (s.id === step?.id) continue;
    // A file that does not load leaves its check for the next day.
    const practice = await getLessonFile(meta(s).practice).catch(() => null);
    const items = practice ? sample(itemsOf(s, practice), 2) : [];
    if (items.length === 2) cards.push(...items.map((x) => ({ type: 'item', phase: 'check', x })));
  }
  let rules = [];
  if (step) {
    const lesson = meta(step);
    const [theoryFile, practice, word] = await Promise.all([getLessonFile(lesson.file), getLessonFile(lesson.practice), studiedWord()]);
    const items = itemsOf(step, practice);
    const first = sample(items, TRY);
    const rest = sample(items, PRACTICE, { skip: new Set(first.map((x) => x.id)) });
    rules = rulesOf(step, theoryFile, practice);
    cards.push(
      ...first.map((x) => ({ type: 'item', phase: 'try', x })),
      { type: 'rule' },
      ...rest.map((x) => ({ type: 'item', phase: 'practice', x })),
      { type: 'write', word },
    );
  }
  return { step, lesson: step && meta(step), rules, cards };
}

const PHASES = { check: 'Повторение', try: 'Попробуй до правила', practice: 'Практика' };

function OwnSentence({ step, word, onNext }) {
  const [text, setText] = useState('');
  const clean = text.trim();
  const missing = word && clean && !clean.toLowerCase().includes(word.en.toLowerCase().slice(0, Math.max(3, word.en.length - 2)));
  const done = () => { save((r) => keepSentence(r, { day: dayKey(), step: step.id, word: word?.en ?? '', text: clean.slice(0, 300) })); onNext(); };
  return (
    <div class="rt-item">
      <h2>Теперь своё предложение</h2>
      <p>Тема: «{step.title}».{word && <> Возьми слово, которое сейчас учишь: <b lang="en">{word.en}</b>{word.ru && ` (${word.ru})`}.</>}</p>
      <Textarea value={text} onInput={(e) => setText(e.currentTarget.value)} rows={2} maxLength={300} lang="en" aria-label="Твоё предложение" />
      <WritingHints text={text} />
      {missing && <p class="muted">Слова «{word.en}» пока нет в предложении.</p>}
      <p class="muted">Сайт не проверяет такие предложения. Они сохранятся на странице маршрута, их удобно показать преподавателю.</p>
      <div class="row"><Button disabled={clean.split(/\s+/).length < 3} onClick={done}>Сохранить</Button><Button variant="ghost" onClick={onNext}>Пропустить</Button></div>
    </div>
  );
}

function Player({ session, onAgain }) {
  const { step, lesson, rules } = session;
  const [cards, setCards] = useState(session.cards);
  const [at, setAt] = useState(0);
  const score = useRef({ checks: new Map(), try: [], practice: [] });
  const saved = useRef(false);
  const started = useRef(Date.now());
  const [end, setEnd] = useState(null);
  const card = cards[at];

  const finishStep = () => {
    if (saved.current || !step) return;
    const s = score.current;
    // Three right answers before the rule count too: the practice was shortened for them.
    const answers = s.try.length && s.try.every(Boolean) ? [...s.try, ...s.practice] : s.practice;
    if (!answers.length) return;
    saved.current = true;
    const result = { ok: answers.filter(Boolean).length, total: answers.length };
    saveStep(step.id, result);
    recordActivity(Math.min(Date.now() - started.current, 20 * 60_000), { kind: 'grammar', skill: 'grammar', amount: answers.length });
    setEnd({ ...result, record: theory.peek().route.steps[step.id] });
  };
  const answer = (right) => {
    const s = score.current;
    if (card.phase === 'check') {
      const id = card.x.step.id;
      const list = [...(s.checks.get(id) ?? []), right];
      s.checks.set(id, list);
      if (list.length === 2) saveStep(id, { ok: list.filter(Boolean).length, total: 2, check: true });
    } else if (!card.again) {
      s[card.phase].push(right);
      if (card.phase === 'practice' && !right) {
        setCards((list) => { const out = [...list]; out.splice(out.findIndex((c) => c.type === 'write'), 0, { ...card, again: true }); return out; });
      }
    }
  };
  const next = () => {
    const s = score.current;
    let list = cards;
    if (card.phase === 'try' && s.try.length === TRY && s.try.every(Boolean)) {
      // The learner already knows it: no rule and half of the practice.
      list = cards.filter((c) => c.type !== 'rule');
      const extra = list.filter((c) => c.phase === 'practice').slice(PRACTICE / 2);
      list = list.filter((c) => !extra.includes(c));
      setCards(list);
    }
    const following = list[at + 1];
    if (!following || following.type === 'write') finishStep();
    setAt(at + 1);
    window.scrollTo(0, 0);
  };

  if (!card) {
    const checks = [...score.current.checks.values()].filter((l) => l.length === 2);
    const failed = checks.filter((l) => !l.every(Boolean)).length;
    const passed = end && end.record[0] > 0;
    return (
      <Card class="rt-item" padding="l">
        <h2>{!step ? 'Повторение закончено' : passed ? 'Шаг пройден' : 'Шаг стоит повторить'}</h2>
        {end && <p>{step.title}: верно {end.ok} из {end.total}. {passed ? `Вернёмся к теме через ${countLabel([1, 2, 7, 30, 90][end.record[0]], DAYS)}.` : 'Завтра он снова будет первым, с другими заданиями.'}</p>}
        {checks.length > 0 && <p>Проверено прошлых шагов: {checks.length}. {failed ? `Забылось: ${failed}, эти темы вернутся в маршрут.` : 'Всё помнишь.'}</p>}
        <div class="row"><Button iconRight={ArrowRight} onClick={onAgain}>{step && !passed ? 'Повторить сейчас' : 'Ещё шаг'}</Button><Button variant="secondary" href={href('/grammar/route')}>К маршруту</Button></div>
      </Card>
    );
  }
  return (
    <Card class="rt-play" padding="l">
      <div class="rt-play__bar">
        <ProgressBar size="s" value={at} max={cards.length} label="Шаг маршрута" valueText={`${at + 1} из ${cards.length}`} />
        <a class="rt-close" href={href('/grammar/route')} aria-label="Закрыть шаг"><X aria-hidden="true" /></a>
      </div>
      {card.type === 'item' && <p class="rt-phase">{PHASES[card.phase]}{card.again && ', ещё раз'}{card.phase === 'check' && `. ${card.x.step.title}`}</p>}
      {card.type === 'item' && <RouteItem key={at} x={card.x} onAnswer={answer} onNext={next} />}
      {card.type === 'rule' && (
        <div class="rt-item">
          <p class="rt-phase">Правило. {lesson.title}</p>
          {!rules.length && <p>Правило к этому шагу есть в уроке.</p>}
          {rules.map((s) => <section key={s.index}><h2>{s.title}</h2><Blocks blocks={s.blocks} /></section>)}
          <div class="row"><Button iconRight={ArrowRight} onClick={next}>К практике</Button><a href={href(`/grammar/${lesson.id}${rules[0] ? `?section=${rules[0].index}` : ''}`)} target="_blank" rel="noopener">Весь урок</a></div>
        </div>
      )}
      {card.type === 'write' && <OwnSentence step={step} word={card.word} onNext={next} />}
    </Card>
  );
}

function LevelTest({ start }) {
  const [log, setLog] = useState({});
  const state = placement(log, start);
  const asked = Object.values(log).reduce((n, [ok, bad]) => n + ok + bad, 0);
  const seen = useRef(new Set());
  const { data, error, reload } = useAsync(async () => {
    const index = await getLessonsIndex();
    if (state.level) return { index };
    const all = testSteps(index.route, state.ask);
    const fresh = all.filter((s) => !seen.current.has(s.lesson));
    const step = sampleOne(fresh.length ? fresh : all);
    seen.current.add(step.lesson);
    const practice = await getLessonFile(index.grammar.find((l) => l.id === step.lesson).practice);
    return { index, asked, x: sampleOne(testItems(itemsOf(step, practice))) };
  }, [asked, state.level]);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (state.level) {
    if (!data) return <Skeleton lines={3} />;
    const go = () => save((r) => ({ ...r, ...placeAt(data.index.route, state.level, dayKey(), r.steps) }));
    return (
      <Card class="rt-item" padding="l">
        <h2>Начнём с уровня {state.level}</h2>
        <p>{state.level === 'A1' ? 'Маршрут начнётся с основ и пойдёт без пропусков.' : `Темы ниже ${state.level} отмечены как знакомые. Каждый день маршрут проверит несколько из них, и если найдётся пробел, тема вернётся.`}</p>
        <div class="row"><Button iconRight={ArrowRight} href={href('/grammar/route/go')} onClick={go}>Первый шаг</Button><Button variant="secondary" href={href('/grammar/route')} onClick={go}>Посмотреть маршрут</Button></div>
      </Card>
    );
  }
  if (!data?.x || data.asked !== asked) return <Skeleton lines={4} />;
  return (
    <Card class="rt-play" padding="l">
      <p class="rt-phase">Вопрос {asked + 1}. Обычно хватает 6–9</p>
      <RouteItem key={asked} x={data.x} quiet onNext={() => {}} onAnswer={(right) => setLog((l) => { const [ok, bad] = l[state.ask] ?? [0, 0]; return { ...l, [state.ask]: right ? [ok + 1, bad] : [ok, bad + 1] }; })} />
    </Card>
  );
}

function Today({ stepId }) {
  const [round, setRound] = useState(0);
  const [only, setOnly] = useState(stepId);
  const { data, error, slow, reload } = useAsync(() => loadSession(only), [round, only]);
  const key = useMemo(() => `${round}-${only}`, [round, only]);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return slow && <Skeleton lines={5} />;
  if (!data.cards.length) return <Card padding="l"><h2>На сегодня всё</h2><p>Маршрут пройден, повторений сейчас нет.</p><Button href={href('/grammar/route')}>К маршруту</Button></Card>;
  return <Player key={key} session={data} onAgain={() => { setOnly(null); setRound((n) => n + 1); window.scrollTo(0, 0); }} />;
}

export default function RouteSession({ query = {} }) {
  return (
    <div class="page rt-page">
      <h1 class="visually-hidden">Шаг маршрута по грамматике</h1>
      {query.test ? <LevelTest start={query.test} /> : <Today key={query.step ?? ''} stepId={query.step ?? null} />}
    </div>
  );
}
