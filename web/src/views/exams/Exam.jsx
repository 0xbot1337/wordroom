// «/exams/:exam»: facts, structure by task number, topics with progress, full tests, note and sources.
import { useEffect } from 'preact/hooks';
import { Clock, ExternalLink, FileText, Target } from 'lucide-preact';
import { Button, Card, Chip, ProgressBar } from '../../components/index.js';
import { MINUTE_FORMS, countLabel } from '../../lib/labels.js';
import { href } from '../../lib/router.js';
import { theory } from '../../lib/store.js';
import { pageTitle } from '../../lib/ui.js';
import { CODE, RANDOM, hasVariant, scoreText, topicGroups } from './model.js';
import { testResult, topicSummary } from './progress.js';
import { ExamPlan, nextTest } from './ExamPlan.jsx';
import { PrepCard } from './prep/PrepCard.jsx';
import { hasPrep } from './prep/shared.jsx';
import { Back, Txt, pageState, useExam } from './parts.jsx';
import { MISTAKES, QUESTIONS } from './Practice.jsx';
import { readRun, runKey, runState, timeLeft } from './run.js';

function Structure({ exam }) {
  if (!exam.structure?.length) return null;
  const points = exam.structure.some((r) => r.points != null);
  const counts = exam.structure.some((r) => r.count != null);
  return (
    <section class="section" aria-labelledby="exm-structure">
      <h2 id="exm-structure" class="section__title">Из чего состоит экзамен</h2>
      <div class="lx-table-wrap" tabIndex={0} role="region" aria-labelledby="exm-structure">
        <table class="lx-table exm-table">
          <thead>
            <tr>
              <th scope="col">Задания</th>
              <th scope="col">Что проверяют</th>
              {counts && <th scope="col">Сколько</th>}
              {points && <th scope="col">Баллы за одно</th>}
            </tr>
          </thead>
          <tbody>
            {exam.structure.map((r) => {
              const topic = exam.topics.find((t) => t.id === r.topic);
              return (
                <tr key={`${r.tasks} ${r.topic ?? r.what}`}>
                  <th scope="row" class={CODE.test(r.tasks) ? undefined : 'exm-table__name'}>{topic ? <a href={href(`/exams/${exam.id}/${topic.id}`)}>{r.tasks}</a> : r.tasks}</th>
                  <td><Txt text={r.what} /></td>
                  {counts && <td>{r.count ?? ''}</td>}
                  {points && <td>{r.points ?? ''}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function TopicCard({ exam, topic, as }) {
  const s = topicSummary(theory.value, exam.id, topic);
  return (
    <Card href={href(`/exams/${exam.id}/${topic.id}`)} class="exm-topic" padding="m">
      <Txt as="span" class="exm-topic__tasks" text={topic.tasks} gloss={false} />
      <Txt as={as} class="exm-topic__title" text={topic.title} gloss={false} />
      <Txt as="p" class="exm-topic__text" text={topic.summary} gloss={false} />
      {s.sets > 0 && (
        <div class="exm-topic__progress">
          <ProgressBar value={s.done} max={s.sets} size="s" tone="good" label={`${topic.tasks}: пройдено наборов`} valueText={`${s.done} из ${s.sets}`} />
          <p class="exm-topic__meta">
            <span>Наборы: {s.done} из {s.sets}</span>
            {s.average != null && <span>Верно {s.average}%</span>}
            {s.mistakes > 0 && <Chip size="s" tone="warn" icon={Target}>{countLabel(s.mistakes, MISTAKES)}</Chip>}
          </p>
        </div>
      )}
    </Card>
  );
}

function TestCard({ exam, test }) {
  const { best } = testResult(theory.value, exam.id, test.id);
  const run = readRun(runKey(exam.id, test.id));
  const active = runState(run) === 'active';
  return (
    <Card class="exm-test" padding="m">
      <h3 class="exm-test__title">{test.title}</h3>
      {test.summary && <Txt as="p" class="muted" text={test.summary} />}
      <p class="exm-test__meta">
        <span><Clock aria-hidden="true" /> {countLabel(test.minutes, MINUTE_FORMS)}</span>
        <span><FileText aria-hidden="true" /> {countLabel(test.items, QUESTIONS)}</span>
      </p>
      <p>{best ? <>Лучший результат: <strong>{scoreText(best)}</strong></> : <span class="muted">Результата пока нет.</span>}</p>
      <Button variant={active ? 'primary' : 'secondary'} href={href(`/exams/${exam.id}/test/${test.id}`)}>
        {active ? (run.free ? 'Продолжить' : `Продолжить, осталось ${Math.ceil(timeLeft(run) / 60_000)} мин`) : test.id === RANDOM.id ? 'Собрать вариант' : best ? 'Открыть ещё раз' : 'Открыть тест'}
      </Button>
    </Card>
  );
}

/** A long list of variants: cards would take a screen each, so every variant is one link with its state. */
const MANY = 12;
function TestTiles({ exam, tests }) {
  const rows = tests.map((t) => {
    const { best } = testResult(theory.value, exam.id, t.id), run = readRun(runKey(exam.id, t.id)), active = runState(run) === 'active';
    return { t, best, active, state: active ? (run.free ? 'Не закончен' : `Осталось ${Math.ceil(timeLeft(run) / 60_000)} мин`) : best ? scoreText(best) : 'Не решён' };
  });
  const done = rows.filter((r) => r.best).length;
  return (
    <>
      <p class="muted">Решено вариантов: {done} из {rows.length}.</p>
      <ul class="exm-tiles">
        {rows.map(({ t, best, active, state }) => (
          <li key={t.id}><a class={`exm-tile${active ? ' is-active' : best ? ' is-done' : ''}`} href={href(`/exams/${exam.id}/test/${t.id}`)}><strong>{t.title}</strong> <span>{state}</span></a></li>
        ))}
      </ul>
    </>
  );
}

export default function Exam({ params = {} }) {
  const idx = useExam(params.exam);
  const { exam } = idx;
  useEffect(() => {
    if (!exam) return undefined;
    pageTitle.value = exam.title;
    return () => { if (pageTitle.peek() === exam.title) pageTitle.value = null; };
  }, [exam?.title]);

  const back = <Back to="/exams">Все экзамены</Back>;
  const state = pageState({
    back, idx, found: exam, title: 'Такого экзамена нет', text: 'Возможно, ссылка устарела. Выбери экзамен из списка.', to: '/exams', action: 'К списку экзаменов',
  });
  if (state) return state;
  const groups = topicGroups(exam.topics);
  const tests = hasVariant(exam)
    ? [{ ...RANDOM, minutes: exam.variant.minutes, items: exam.structure.reduce((n, r) => n + r.count, 0) }, ...exam.tests]
    : exam.tests;

  return (
    <div class="page exm-page">
      {back}
      <header class="gl-head">
        <h1 class="gl-head__title">{exam.title}</h1>
        {exam.subtitle && <Txt as="p" class="gl-head__sub" text={exam.subtitle} />}
        <Txt as="p" class="gl-head__summary" text={exam.summary} />
      </header>

      {hasPrep(exam) ? <PrepCard exam={exam} /> : exam.topics.length > 0 && <ExamPlan exam={exam} />}
      {!hasPrep(exam) && exam.topics.length > 0 && <div class="row"><Button variant="secondary" icon={Target} href={href(`/exams/${exam.id}/notebook`)}>Диагностика и тетрадь ошибок</Button></div>}

      {exam.facts?.length > 0 && (
        <dl class="exm-facts exm-facts--rows">
          {exam.facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd><Txt text={String(value)} /></dd></div>)}
        </dl>
      )}

      <Structure exam={exam} />

      {exam.topics.length > 0 && (
        <section class="section" aria-labelledby="exm-topics">
          <h2 id="exm-topics" class="section__title">Темы: теория и практика</h2>
          {groups.length < 2
            ? <div class="exm-grid">{exam.topics.map((t) => <TopicCard key={t.id} exam={exam} topic={t} as="h3" />)}</div>
            : groups.map((g, i) => (
              <div class="exm-part-group" key={i}>
                <Txt as="h3" class="exm-part-group__title" text={g.title} gloss={false} />
                <div class="exm-grid">{g.topics.map((t) => <TopicCard key={t.id} exam={exam} topic={t} as="h4" />)}</div>
              </div>
            ))}
        </section>
      )}

      {tests.length > 0 && (
        <section class="section" aria-labelledby="exm-tests">
          <h2 id="exm-tests" class="section__title">Полные тесты</h2>
          <p class="muted">Все задания подряд и таймер, как на экзамене. Подсказки и переводы во время теста выключены, разбор откроется после сдачи.</p>
          {exam.tests.length > MANY ? (
            <>
              <div class="exm-grid">{tests.slice(0, tests.length - exam.tests.length).concat(nextTest(exam)).filter((t, i, all) => t && all.findIndex((x) => x.id === t.id) === i).map((t) => <TestCard key={t.id} exam={exam} test={t} />)}</div>
              <TestTiles exam={exam} tests={exam.tests} />
            </>
          ) : <div class="exm-grid">{tests.map((t) => <TestCard key={t.id} exam={exam} test={t} />)}</div>}
        </section>
      )}

      {(exam.note || exam.sources?.length > 0) && (
        <section class="section exm-about" aria-labelledby="exm-about">
          <h2 id="exm-about" class="section__title">Откуда эти данные</h2>
          {exam.note && <Txt as="p" text={exam.note} />}
          {exam.sources?.length > 0 && (
            <ul class="exm-sources">
              {exam.sources.map((s) => (
                <li key={s.url ?? s.title}>
                  {/^https?:\/\//.test(s.url ?? '')
                    ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.title} <ExternalLink aria-hidden="true" /><span class="visually-hidden"> (откроется в новой вкладке)</span></a>
                    : s.title}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
