// «/exams/:exam/errors»: every mistake with its rule, the step of the rule and the day of the next repetition.
import { useMemo, useState } from 'preact/hooks';
import { RotateCcw, Target } from 'lucide-preact';
import { Button, Card, Chip, EmptyState, ErrorState, Segmented, Skeleton } from '../../../components/index.js';
import { getLessonFile } from '../../../lib/data.js';
import { dayKey, daysBetween, formatDay } from '../../../lib/date.js';
import { useAsync } from '../../../lib/hooks.js';
import { DAY_FORMS, countLabel } from '../../../lib/labels.js';
import { href } from '../../../lib/router.js';
import { theory } from '../../../lib/store.js';
import { allQuestions, testSets } from '../model.js';
import { Feedback, Question, Txt } from '../parts.jsx';
import { mistakes } from '../progress.js';
import { ERROR_VIEWS, STEPS, dueAt, dueRules, reasonAdvice } from './errors.js';
import { Explain, SelfMark } from './Explain.jsx';
import { CONFIDENCE } from './log.js';
import { PrepPage, trainHref } from './shared.jsx';
import { skillOf, skillTitle } from './skills.js';
import { prepState } from './state.js';

const MISTAKES = ['ошибка', 'ошибки', 'ошибок'];
const STATE = { open: ['Не исправлена', 'bad'], again: ['Исправлена, нужна проверка', 'warn'], fixed: ['Исправлена', 'good'] };
const GROUPS = [{ value: 'skill', label: 'По правилам' }, { value: 'topic', label: 'По заданиям' }, { value: 'severity', label: 'По важности' }, { value: 'date', label: 'По дате' }];
const PAGE = 12;

/** Files the shown mistakes live in: topics and full variants. → Map «topic|id» → question */
async function load(exam, list) {
  const tests = [...new Set(list.map((e) => /^test:([^:]+):/.exec(e.id)?.[1]).filter(Boolean))], topics = [...new Set(list.filter((e) => !e.id.startsWith('test:')).map((e) => e.topic))];
  const get = (f) => (f ? getLessonFile(f.file) : null), out = new Map();
  const [a, b] = await Promise.all([Promise.all(topics.map((id) => get(exam.topics.find((t) => t.id === id)))), Promise.all(tests.map((id) => get(exam.tests.find((t) => t.id === id))))]);
  for (const f of a.filter(Boolean)) for (const q of allQuestions(f.sets)) out.set(`${f.id}|${q.id}`, q);
  for (const t of exam.topics) for (const s of testSets(b.filter(Boolean), t.id)) for (const q of allQuestions([s])) out.set(`${t.id}|${q.id}`, q);
  return out;
}

function Mistake({ exam, e, q, card, today }) {
  const [open, setOpen] = useState(false), topic = exam.topics.find((t) => t.id === e.topic), due = card && !card.done ? daysBetween(today, dayKey(new Date(dueAt(card)))) : null;
  return (
    <li><Card class="prep-error" padding="m">
      <div class="prep-error__head"><Chip size="s" tone={STATE[e.state][1]}>{STATE[e.state][0]}</Chip><Chip size="s">{topic?.tasks}</Chip>{e.test && <Chip size="s">Вариант</Chip>}<span class="muted">{formatDay(dayKey(new Date(e.last)))}{e.wrong > 1 ? `, ${countLabel(e.wrong, MISTAKES)}` : ''}</span></div>
      {q ? <Txt as="p" text={q.item.q || q.item.parts?.join(' ')} /> : <p class="muted">Это задание убрано из базы или изменено. Правило осталось в повторении.</p>}
      <p class="muted">{skillTitle(e.skills[0])}{e.confidence >= 4 ? `. Ответ был с отметкой «${CONFIDENCE[e.confidence]}»: на такие ошибки смотри в первую очередь` : ''}</p>
      {card && <div><span class="prep-steps" aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <i key={i} class={card.done || i < card.step ? 'is-on' : ''} />)}</span><p class="muted">{card.done ? 'Правило закреплено во всех видах заданий.' : `Шаг ${card.step} из 5: ${STEPS[card.step].toLowerCase()}. ${due <= 0 ? 'Пора повторить.' : `Вернётся через ${countLabel(due, DAY_FORMS)}.`}`}</p></div>}
      {q && <><button type="button" class="link-btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Скрыть ответ' : 'Показать ответ и разбор'}</button>
        {open && <><Question q={q} value={e.chosen ?? undefined} checked right={false} context={false} /><Feedback item={q.item} value={e.chosen ?? ''} right={false} /><Explain exam={exam} topic={topic} q={q} value={e.chosen ?? ''} right={false} open /></>}</>}
      <SelfMark exam={exam.id} topic={e.topic} id={e.id} right={false} marked={e.reason} />
    </Card></li>
  );
}

function Body({ exam }) {
  const st = prepState(exam), now = Date.now(), today = dayKey();
  const due = useMemo(() => new Set(dueRules(st.cards, now).map((c) => c.skill)), [st]);
  const [view, setView] = useState('all'), [group, setGroup] = useState('skill'), [n, setN] = useState(PAGE);
  const lists = Object.fromEntries(Object.entries(ERROR_VIEWS).map(([k, v]) => [k, st.errors.filter((e) => v.test(e, now, due))]));
  const ordered = useMemo(() => {
    const l = [...lists[view]];
    if (group === 'severity') l.sort((a, b) => b.severity - a.severity);
    if (group === 'skill' || group === 'topic') { const k = group === 'skill' ? (e) => e.skills[0] ?? '' : (e) => e.topic, c = {}; for (const e of l) c[k(e)] = (c[k(e)] ?? 0) + 1; l.sort((a, b) => c[k(b)] - c[k(a)] || (k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : b.last - a.last)); }
    return l;
  }, [st, view, group]);
  const shown = ordered.slice(0, n), files = useAsync(() => load(exam, shown), [shown.map((e) => `${e.topic}|${e.id}`).join()]);
  const advice = reasonAdvice(st.errors), headOf = (e) => (group === 'skill' ? skillTitle(e.skills[0]) : group === 'topic' ? `${exam.topics.find((t) => t.id === e.topic)?.tasks}` : null);
  const known = new Set(st.errors.map((e) => `${e.topic}|${e.id}`));
  const old = exam.topics.map((t) => ({ t, n: mistakes(theory.value, exam.id, t.id).filter((id) => !known.has(`${t.id}|${id}`)).length })).filter((x) => x.n);
  const groups = [];
  for (const e of shown) { const h = headOf(e); if (!groups.length || groups.at(-1).h !== h) groups.push({ h, skill: e.skills[0], list: [] }); groups.at(-1).list.push(e); }
  const before = old.length > 0 && <Card class="prep-card" padding="m"><h2>Ошибки до обновления</h2><p class="muted">Они сохранены и открываются в своих темах.</p><div class="prep-pick">{old.map(({ t, n: k }) => <Button key={t.id} size="s" variant="secondary" href={href(`/exams/${exam.id}/${t.id}?view=practice&run=mistakes`)}>{t.tasks}: {k}</Button>)}</div></Card>;
  if (!st.errors.length) return <div class="prep-stack"><EmptyState icon={Target} title="Ошибок пока нет" text="Неверный ответ попадёт сюда сам вместе с правилом, которое стоит повторить." action={<Button href={trainHref(exam, { mode: 'diag' })}>Пройти диагностику</Button>} />{before}</div>;
  return (
    <div class="prep-stack">
      <Card class="prep-card" padding="l">
        <h2>{due.size ? `Пора повторить: ${due.size}` : 'На сегодня всё повторено'}</h2>
        <p>Правило вернётся в новых предложениях, в других видах заданий и в варианте. Запомнить один ответ недостаточно.</p>
        {advice && <p>{advice.text}</p>}
        <div class="exm-buttons"><Button icon={RotateCcw} href={trainHref(exam, { mode: 'due', n: 15 })}>{due.size ? 'Повторить' : 'Повторить заранее'}</Button></div>
      </Card>
      <div class="prep-pick" role="group" aria-label="Какие ошибки показать">{Object.entries(ERROR_VIEWS).map(([k, v]) => <Chip key={k} selected={view === k} onClick={() => { setView(k); setN(PAGE); }}>{v.title} ({lists[k].length})</Chip>)}</div>
      <Segmented label="Порядок" value={group} onChange={setGroup} options={GROUPS} />
      {files.error ? <ErrorState error={files.error} onRetry={files.reload} /> : !shown.length ? <p class="muted">Таких ошибок нет.</p>
        : groups.map((g, i) => <section key={`${g.h}${i}`} aria-label={g.h ?? 'Ошибки'}>
          {g.h && <div class="prep-words__head"><h2 class="section__title">{g.h}</h2>{group === 'skill' && g.skill && <span class="exm-buttons">{skillOf(g.skill)?.lesson && <Button size="s" variant="ghost" href={href(`/grammar/${skillOf(g.skill).lesson}`)}>Правило</Button>}<Button size="s" variant="secondary" href={trainHref(exam, { mode: 'weak', skills: g.skill, n: 10 })}>Потренировать</Button></span>}</div>}
          <ul class="prep-errors">{g.list.map((e) => (files.data ? <Mistake key={`${e.topic}|${e.id}`} exam={exam} e={e} q={files.data.get(`${e.topic}|${e.id}`)} card={st.cards.get(e.skills[0])} today={today} /> : <li key={`${e.topic}|${e.id}`}><Skeleton lines={3} /></li>))}</ul>
        </section>)}
      {ordered.length > n && <Button variant="secondary" onClick={() => setN(n + PAGE)}>Показать ещё</Button>}
      {before}
    </div>
  );
}

export default function Errors({ params = {} }) {
  return <PrepPage id={params.exam} page="errors" title="Мои ошибки">{(exam) => <Body exam={exam} />}</PrepPage>;
}
