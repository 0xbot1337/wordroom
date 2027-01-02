// «/exams/:exam/train»: a round put together from the whole bank. Without `mode` it is the form «Только слабые темы».
//   mode=weak&skills=a,b  weak skills   mode=due       rules to repeat    mode=diag&kind=quick|full
//   mode=topic&topic=a5   one kind      mode=check&skill=… | &topic=…     a check on tasks never met
//   n, level (1–3), topics narrow any of them. Tasks of the full variants never come here.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ArrowRight, Dumbbell, Play, RotateCcw } from 'lucide-preact';
import { Button, Card, Chip, EmptyState, ErrorState, ProgressBar, Segmented, Skeleton } from '../../../components/index.js';
import { countLabel } from '../../../lib/labels.js';
import { href } from '../../../lib/router.js';
import { useExam } from '../parts.jsx';
import { ReviewList } from '../parts.jsx';
import { PracticeRun, moreOf } from '../Practice.jsx';
import { ConfidenceToggle } from './Confidence.jsx';
import { dueRules } from './errors.js';
import { skillStates, STATES } from './mastery.js';
import { DIAGNOSTICS, pickCheck, pickDiagnostic, pickDue, pickSkills } from './pick.js';
import { PrepPage, StateMark, hasPrep, rangeText, topicsWith, trainHref, usePool } from './shared.jsx';
import { AREAS, SKILLS, isSkill, skillTitle } from './skills.js';
import { answersOf } from './log.js';
import { events, prepState } from './state.js';

const TASKS = ['задание', 'задания', 'заданий'];
const clamp = (v, a, b, d) => (Number(v) >= a ? Math.min(b, Math.round(Number(v))) : d);

/** What the address asks for, with everything unknown thrown away. */
export function readQuery(exam, q) {
  const mode = ['weak', 'due', 'diag', 'topic', 'check'].includes(q.mode) ? q.mode : null;
  const skills = String(q.skills ?? q.skill ?? '').split(',').filter(isSkill).slice(0, 8);
  const topics = String(q.topics ?? q.topic ?? '').split(',').filter((t) => exam.topics.some((x) => x.id === t));
  return { mode, skills, topics, kind: DIAGNOSTICS[q.kind] ? q.kind : 'quick', n: clamp(q.n, 4, 60, mode === 'check' ? 10 : 20), level: [1, 2, 3].includes(Number(q.level)) ? Number(q.level) : null };
}
const TITLE = { weak: 'Слабые темы', due: 'Повторение ошибок', diag: 'Диагностика', topic: 'Задания одного вида', check: 'Проверка темы' };
const LOG = { weak: 'w', due: 'e', diag: 'd', topic: 'x', check: 'c' };

function Round({ exam, want, again }) {
  // What was known before the round: the plan of it and the «было → стало» of the summary.
  const [before] = useState(() => ({ state: prepState(exam), at: Date.now() }));
  const weak = want.skills.length ? want.skills : before.state.weak.slice(0, 4).map((s) => s.id);
  const rules = useMemo(() => {
    const due = dueRules(before.state.cards, before.at);
    return due.length ? due : [...before.state.cards.values()].filter((c) => !c.done).sort((a, b) => a.step - b.step);
  }, []);
  const need = want.mode === 'weak' ? topicsWith(exam, weak) : want.mode === 'due' ? topicsWith(exam, rules.slice(0, 12).map((r) => r.skill))
    : want.mode === 'check' && want.skills.length ? topicsWith(exam, want.skills) : want.topics.length ? want.topics : exam.topics.map((t) => t.id);
  const { pool, error, reload } = usePool(exam, need);
  const questions = useMemo(() => {
    if (!pool) return null;
    const { answers } = before.state, o = { n: want.n, answers };
    if (want.mode === 'weak') return pickSkills(pool, weak, { ...o, level: want.level, topics: want.topics.length ? want.topics : null });
    if (want.mode === 'due') return pickDue(pool, rules, o);
    if (want.mode === 'diag') return pickDiagnostic(pool, exam, want.kind, o);
    if (want.mode === 'check') return pickCheck(pool, { skill: want.skills[0] ?? null, topic: want.topics[0] ?? null }, o);
    return pickCheck(pool, { topic: want.topics[0] ?? null }, o);
  }, [pool]);
  const back = href(`/exams/${exam.id}/plan`);
  if (error) return <div class="page"><ErrorState error={error} onRetry={reload} /></div>;
  if (!questions) return <div class="page" aria-busy="true"><Skeleton lines={8} /></div>;
  if (!questions.length) {
    return <div class="page"><EmptyState icon={Dumbbell} title={want.mode === 'due' ? 'Повторять пока нечего' : 'Подходящих заданий нет'} text={want.mode === 'due' ? 'Ошибки появятся здесь сами, как только ты их сделаешь.' : want.mode === 'weak' && !weak.length ? 'Слабые темы станут видны после диагностики.' : 'Убери ограничение по трудности или добавь виды заданий.'} action={<Button href={want.mode === 'weak' && !weak.length ? trainHref(exam, { mode: 'diag' }) : back}>{want.mode === 'weak' && !weak.length ? 'Пройти диагностику' : 'К плану'}</Button>} /></div>;
  }
  const run = JSON.stringify([want, questions.length]);
  const drill = { questions, mode: LOG[want.mode], bySkill: want.mode === 'check' && want.skills.length > 0, title: TITLE[want.mode], home: `/exams/${exam.id}/plan`, Summary: (p) => <Summary exam={exam} want={want} before={before} {...p} /> };
  return <div class="page page--wide exm-page exm-page--run"><PracticeRun exam={exam} topic={{ id: 'train', sets: [] }} run={run} drill={drill} onRestart={again} /></div>;
}

function Summary({ exam, want, before, st, keyOf, onRestart }) {
  const title = useRef(null);
  useEffect(() => { window.scrollTo?.(0, 0); title.current?.focus({ preventScroll: true }); }, []);
  const seen = st.questions.filter((q) => keyOf(q) in st.marks), wrong = seen.filter((q) => !st.marks[keyOf(q)]), ok = seen.length - wrong.length;
  const after = useMemo(() => skillStates(answersOf(events(exam.id))), []);
  const rows = new Map();
  for (const q of seen) { const id = q.item.sk?.[0]; if (!id) continue; const r = rows.get(id) ?? { id, n: 0, ok: 0 }; r.n++; if (st.marks[keyOf(q)]) r.ok++; rows.set(id, r); }
  const list = [...rows.values()].map((r) => ({ ...r, was: before.state.skills.get(r.id), now: after.get(r.id) })).sort((a, b) => a.ok / a.n - b.ok / b.n);
  const sure = seen.filter((q) => st.sure?.[keyOf(q)] >= 4 && !st.marks[keyOf(q)]).length;
  const weak = list.filter((r) => r.ok < r.n).slice(0, 3).map((r) => r.id);
  return (
    <div class="exm-summary">
      <Card padding="l">
        <h1 class="exm-summary__title" ref={title} tabIndex={-1}>{TITLE[want.mode]}: верно {ok} из {seen.length}</h1>
        <ProgressBar value={ok} max={Math.max(1, seen.length)} tone="good" label="Верных ответов" valueText={`${ok} из ${seen.length}`} />
        {want.mode === 'diag' && <p>Это первая оценка, а не приговор: она уточняется с каждым ответом. План уже пересчитан.</p>}
        {sure > 0 && <p>Уверенных, но неверных ответов: {sure}. Начни разбор с них: такие ошибки сам не замечаешь.</p>}
        <div class="exm-buttons">
          {want.mode === 'diag' ? <Button href={href(`/exams/${exam.id}/map`)} iconRight={ArrowRight}>Открыть карту</Button> : <Button href={href(`/exams/${exam.id}/plan`)} iconRight={ArrowRight}>К плану</Button>}
          {weak.length > 0 && <Button variant="secondary" icon={Dumbbell} href={trainHref(exam, { mode: 'weak', skills: weak.join(), n: 12 })}>Потренировать ошибки</Button>}
          <Button variant="ghost" icon={RotateCcw} onClick={onRestart}>Ещё раунд</Button>
        </div>
      </Card>
      {list.length > 0 && <section class="section" aria-labelledby="train-skills">
        <h2 id="train-skills" class="section__title">Навыки этого раунда</h2>
        <div class="lx-table-wrap" tabIndex={0} role="region" aria-labelledby="train-skills"><table class="lx-table exm-table">
          <thead><tr><th scope="col">Навык</th><th scope="col">Верно</th><th scope="col">Было</th><th scope="col">Стало</th></tr></thead>
          <tbody>{list.map((r) => <tr key={r.id}><th scope="row" class="exm-table__name">{skillTitle(r.id)}</th><td class="exm-table__num">{r.ok} из {r.n}</td><td>{STATES[r.was?.state ?? 'none'].title}</td><td><StateMark state={r.now?.state ?? 'none'} /></td></tr>)}</tbody>
        </table></div>
      </section>}
      {wrong.length > 0 && <section class="section" aria-labelledby="train-wrong">
        <h2 id="train-wrong" class="section__title">Разбор ошибок</h2>
        <ReviewList questions={wrong} answers={st.answers} marks={st.marks} source={`${exam.id}/train`} more={moreOf(exam, (q) => exam.topics.find((t) => t.id === q.topic))} label={(q) => `${exam.topics.find((t) => t.id === q.topic)?.tasks}, вопрос ${st.questions.indexOf(q) + 1}`} />
      </section>}
    </div>
  );
}

const MINUTES = [10, 15, 20, 30, 45];
/** «Только слабые темы»: time, number of tasks, topics, difficulty. */
function Form({ exam }) {
  const st = prepState(exam), all = new Set(exam.topics.flatMap((t) => Object.keys(t.sk ?? {})));
  const [skills, setSkills] = useState(() => st.weak.filter((s) => all.has(s.id)).slice(0, 4).map((s) => s.id));
  const [topics, setTopics] = useState([]), [level, setLevel] = useState(0), [minutes, setMinutes] = useState(15), [more, setMore] = useState(false);
  const flip = (list, set, id) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const n = Math.max(4, Math.min(60, Math.round((minutes * 60) / st.pace))), due = dueRules(st.cards).length;
  const shown = (area) => SKILLS.filter((s) => s.area === area.id && [...all].some((id) => id === s.id)).sort((a, b) => st.weak.findIndex((w) => w.id === b.id) - st.weak.findIndex((w) => w.id === a.id));
  return (
    <div class="prep-stack">
      <Card class="prep-card" padding="l">
        <h2>Только слабые темы</h2>
        {st.weak.length ? <p class="muted">Уже выбраны темы, где ошибок больше всего. Список можно поменять.</p> : <p>Слабые темы пока не видны: ответов мало. Выбери темы сам или начни с диагностики.</p>}
        <div class="prep-form">
          <fieldset><legend>Темы</legend>
            <div class="prep-pick">{[...new Set([...st.weak.filter((s) => all.has(s.id)).slice(0, 8).map((s) => s.id), ...skills])].map((id) => <Chip key={id} selected={skills.includes(id)} onClick={() => flip(skills, setSkills, id)}>{skillTitle(id)}{st.skills.get(id) ? `, ${rangeText(st.skills.get(id))}` : ''}</Chip>)}</div>
            <button type="button" class="link-btn" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Свернуть список' : 'Все темы'}</button>
            {more && AREAS.map((a) => shown(a).length > 0 && <div key={a.id}><h3>{a.title}</h3><div class="prep-pick">{shown(a).map((s) => <Chip key={s.id} selected={skills.includes(s.id)} onClick={() => flip(skills, setSkills, s.id)}>{s.title}</Chip>)}</div></div>)}
          </fieldset>
          <fieldset><legend>Время</legend>
            <Segmented label="Сколько минут" value={minutes} onChange={setMinutes} options={MINUTES.map((m) => ({ value: m, label: `${m} мин` }))} />
            <p class="muted">Примерно {countLabel(n, TASKS)} с разбором.</p>
          </fieldset>
          <fieldset><legend>Трудность</legend><Segmented label="Трудность" value={level} onChange={setLevel} options={[{ value: 0, label: 'Любая' }, { value: 1, label: 'Лёгкая' }, { value: 2, label: 'Средняя' }, { value: 3, label: 'Сложная' }]} /></fieldset>
          <fieldset><legend>Виды заданий</legend><div class="prep-pick">{exam.topics.map((t) => <Chip key={t.id} selected={topics.includes(t.id)} onClick={() => flip(topics, setTopics, t.id)}>{t.tasks}</Chip>)}</div><p class="muted">{topics.length ? '' : 'Ничего не выбрано: подойдут любые.'}</p></fieldset>
          <ConfidenceToggle />
        </div>
        <div class="exm-buttons"><Button size="l" icon={Play} disabled={!skills.length} href={skills.length ? trainHref(exam, { mode: 'weak', skills: skills.join(), n, ...(level ? { level } : {}), ...(topics.length ? { topics: topics.join() } : {}) }) : undefined}>Начать</Button></div>
      </Card>
      <div class="exm-modes">
        <Card class="prep-card" padding="m"><h2>Повторить ошибки</h2><p class="muted">{due ? `Пора вернуться к правилам: ${due}. Предложения будут новыми.` : st.cards.size ? 'На сегодня всё повторено. Можно пройтись заранее.' : 'Ошибок пока нет.'}</p>{st.cards.size > 0 && <Button variant="secondary" href={trainHref(exam, { mode: 'due', n: 15 })}>Повторить</Button>}</Card>
        {Object.entries(DIAGNOSTICS).map(([id, d]) => <Card key={id} class="prep-card" padding="m"><h2>{d.title} диагностика</h2><p class="muted">{d.text} Около {d.minutes} минут.</p><Button variant="secondary" href={trainHref(exam, { mode: 'diag', kind: id })}>Начать</Button></Card>)}
      </div>
    </div>
  );
}

export default function Train({ params = {}, query = {} }) {
  const idx = useExam(params.exam), [round, setRound] = useState(0);
  const want = idx.exam && readQuery(idx.exam, query);
  if (hasPrep(idx.exam) && want.mode) return <Round key={`${JSON.stringify(want)}:${round}`} exam={idx.exam} want={want} again={() => setRound(round + 1)} />;
  return <PrepPage id={params.exam} page="train" title="Тренировка">{(exam) => <Form exam={exam} />}</PrepPage>;
}
