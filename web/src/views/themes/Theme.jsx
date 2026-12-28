// One themed lesson (/themes/:id?part=…): steps in any order, the next one is offered.
import { useMemo, useRef, useState } from 'preact/hooks';
import { ArrowLeft, Check } from 'lucide-preact';
import { Button, EmptyState, LevelChip, cx } from '../../components/index.js';
import { href, navigate } from '../../lib/router.js';
import { theory, updateTheory } from '../../lib/store.js';
import { logSlips, recordActivity } from '../../lib/study.js';
import { formatDay } from '../../lib/date.js';
import { VocabBlock } from '../speaking/SpeakBlocks.jsx';
import { shuffle } from '../../study/text.js';
import { Quiz } from '../../study/kit/Quiz.jsx';
import { Dialogue } from '../../study/kit/Dialogue.jsx';
import { Talk } from '../../study/kit/Talk.jsx';
import { Line, useLang } from '../../study/kit/lang.jsx';
import { Write } from '../../study/kit/Write.jsx';
import { PARTS, themeOf } from './themes.js';
import { partOf, withPart } from './state.js';
import '../speaking/speaking.css';
import './themes.css';

/** Rows of themes.js as tasks: the last item of a question is a sentence of the text or an explanation. */
const question = (row, body) => {
  const [q, right, ...rest] = row, last = rest.at(-1), inText = body?.some((p) => p.includes(last));
  return { q, right, wrong: rest.slice(0, -1), why: inText ? '' : last, ...(inText && { proof: last }) };
};
const meaning = (words) => words.map(([en, ru]) => ({ q: en, right: ru, wrong: shuffle(words.filter((w) => w[0] !== en)).slice(0, 3).map((w) => w[1]), why: '' }));
const recall = (words) => shuffle(words).slice(0, 5).map(([en, ru]) => ({ type: 'type', lang: 'ru', q: ru, right: en, why: '' }));

export function Part({ theme, part, finish }) {
  const lang = useLang();
  const [step, go] = useState(0);
  const score = useRef([0, 0]);
  const add = (ok, n) => { score.current = [score.current[0] + ok, score.current[1] + n]; };
  const tasks = useMemo(() => ({
    words: [meaning(theme.words), recall(theme.words)],
    grammar: theme.grammar.tasks.map((r) => question(r)),
    reading: theme.text.qs.map((r) => question(r, theme.text.body)),
    listening: theme.audio.qs.map((r) => question(r)),
    later: theme.later.gaps.map(([q, right]) => ({ type: 'type', q, right, why: `Подсказка: ${theme.words.find((w) => w[0] === right)?.[1] ?? theme.words.find((w) => right.startsWith(w[0].split(' ')[0]))?.[1] ?? 'слово из темы'}.` })),
  }), [theme.id, part]);
  const done = (ok, n) => { add(ok, n); finish(...score.current); };

  if (part === 'words') {
    if (step === 0) return (
      <div class="kit">
        {lang === 'en' ? <VocabBlock block={{ title: 'Слова темы', items: theme.words.map(([en, ru]) => ({ en, ru, ex: exampleOf(theme, en) })) }} />
          : <ul class="kit-variants">{theme.words.map(([w, ru]) => <li key={w}><strong lang={lang}>{w}</strong><span>{ru}</span><q class="muted" lang={lang}>{exampleOf(theme, w)}</q></li>)}</ul>}
        <Button onClick={() => go(1)}>К заданиям</Button>
      </div>
    );
    return step === 1
      ? <Quiz key="m" tasks={tasks.words[0]} label="Значение" onDone={(ok, n) => { add(ok, n); go(2); }} />
      : <Quiz key="r" tasks={tasks.words[1]} label="Напиши по памяти" onDone={done} doneLabel="Закончить" />;
  }
  if (part === 'grammar') return (
    <div class="kit"><h2>{theme.grammar.title}</h2><p>{theme.grammar.rule}</p>
      <Quiz tasks={tasks.grammar} label="Задание" onDone={done} doneLabel="Закончить" onAnswer={(t, ok, second) => { if (!ok && !second && lang === 'en') logSlips([theme.level === 'A1' ? 'agreement' : 'tense']); }} /></div>
  );
  if (part === 'reading') return (
    <div class="kit"><h2 lang={lang}>{theme.text.title}</h2>
      <div class="theme-text">{theme.text.body.map((p) => <Line key={p} as="p" text={p} />)}</div>
      <Quiz tasks={tasks.reading} body={theme.text.body} label="Вопрос" onDone={done} doneLabel="Закончить" /></div>
  );
  if (part === 'listening') return (
    <div class="kit"><h2>{theme.audio.title}</h2><p>Сначала послушай без текста, потом ответь на вопросы. Любую реплику можно включить отдельно.</p>
      <Dialogue lines={theme.audio.lines} open={step === 1} />
      <Quiz tasks={tasks.listening} label="Вопрос" onDone={(ok, n) => { add(ok, n); finish(...score.current); }} doneLabel="Закончить" onAnswer={() => go(1)} /></div>
  );
  if (part === 'talk') return <div class="kit"><h2>{theme.talk.title}</h2><Talk talk={theme.talk} words={theme.words.map((w) => w[0])} onDone={(r) => finish(r.turns, r.turns)} /></div>;
  if (part === 'writing') return <Write id={`theme-${lang === 'en' ? '' : `${lang}-`}${theme.id}`} task={theme.writing.task} phrases={theme.writing.phrases} model={theme.writing.model} min={{ A1: 25, A2: 40, B1: 60, B2: 120, C1: 180 }[theme.level] ?? 60} formal={['B1', 'B2', 'C1'].includes(theme.level) && !/другу|Друг/.test(theme.writing.task)} onDone={() => finish(1, 1)} />;
  return <div class="kit"><h2>{theme.later.title}</h2><p>Вставь выражение из темы «{theme.title}». Варианты не показаны: так видно, что запомнилось.</p><Quiz tasks={tasks.later} label="Предложение" onDone={done} doneLabel="Закончить" /></div>;
}
/** A sentence of the lesson with the word. */
export function exampleOf(theme, en) {
  const stem = en.toLowerCase().split(' ')[0].slice(0, 5);
  return [...theme.text.body, ...theme.audio.lines.map((l) => l[1]), theme.writing.model].flatMap((p) => p.match(/[^.!?\n]+[.!?]+/g) ?? []).find((s) => s.toLowerCase().includes(stem))?.trim() ?? '';
}

export default function Theme({ params, query = {} }) {
  const theme = themeOf(params.id);
  const th = theory.value;
  const [part, open] = useState(PARTS.some((p) => p.id === query.part) || query.part === 'later' ? query.part : null);
  const [last, note] = useState(null);
  const began = useRef(Date.now());
  if (!theme) return <div class="page"><EmptyState title="Такой темы нет" action={<Button href={href('/themes')}>Все темы</Button>} /></div>;
  const start = (id) => { began.current = Date.now(); note(null); open(id); window.scrollTo?.(0, 0); };
  const finish = (ok, n) => {
    const p = PARTS.find((x) => x.id === part), ms = Date.now() - began.current;
    updateTheory((t) => withPart(t, theme.id, part, ok, n));
    if (part !== 'writing') recordActivity(ms, { skill: p?.skill ?? 'vocab', amount: part === 'reading' ? theme.text.body.join(' ').split(/\s+/).length : ok });
    note({ id: part, ok, n });
    open(null);
    window.scrollTo?.(0, 0);
  };
  const next = PARTS.find((p) => !partOf(th, theme.id, p.id));
  const words = partOf(th, theme.id, 'words'), later = partOf(th, theme.id, 'later');
  return (
    <div class="page theme">
      <Button variant="ghost" icon={ArrowLeft} onClick={() => (part ? open(null) : navigate('/themes'))}>{part ? theme.title : 'Все темы'}</Button>
      {part ? <Part key={part} theme={theme} part={part} finish={finish} /> : (
        <>
          <header class="page-head"><div class="page-head__text"><h1>{theme.title}</h1><p class="page-head__lead">{theme.lead}</p></div><LevelChip level={theme.level} /></header>
          {last && <p role="status" class="kit-note theme-ok"><strong>Готово.</strong> {last.n > 1 ? `Верно ${last.ok} из ${last.n}.` : ''}</p>}
          <ol class="theme-steps">
            {PARTS.map((p) => {
              const r = partOf(th, theme.id, p.id);
              return (
                <li key={p.id} style={{ '--skill': `var(--skill-${p.skill})` }} class={cx(r && 'is-done')}>
                  <span class="theme-steps__mark" aria-hidden="true">{r && <Check />}</span>
                  <span class="theme-steps__text"><strong>{p.label}</strong><span class="muted">{r ? `${formatDay(r[0])}${r[2] > 1 ? `, верно ${r[1]} из ${r[2]}` : ''}` : `около ${p.minutes} мин`}</span></span>
                  <Button variant={next?.id === p.id ? 'primary' : 'secondary'} onClick={() => start(p.id)}>{r ? 'Повторить' : 'Начать'}</Button>
                </li>
              );
            })}
            <li style={{ '--skill': 'var(--skill-vocab)' }} class={cx(later && 'is-done')}>
              <span class="theme-steps__mark" aria-hidden="true">{later && <Check />}</span>
              <span class="theme-steps__text"><strong>Те же слова в новой ситуации</strong><span class="muted">{later ? formatDay(later[0]) : words ? 'Лучше всего через три дня после слов' : 'Откроется после слов'}</span></span>
              <Button variant="secondary" disabled={!words} onClick={() => start('later')}>{later ? 'Повторить' : 'Проверить'}</Button>
            </li>
          </ol>
        </>
      )}
    </div>
  );
}
