// «/exams/:exam/test/:test»: a full test on time. Intro → run (kept on this device, see run.js) → result and
// the review of every answer (?view=result). Gloss, hints and translations are off while the test runs.
// «…/test/random» puts a new test together from the bank at every start; the run keeps its seed.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ArrowLeft, ArrowRight, Flag, LayoutGrid, Play, RotateCcw, Timer as TimerIcon, TriangleAlert, X } from 'lucide-preact';
import { Button, Card, ConfirmDialog, Dialog, IconButton, Segmented, cx } from '../../components/index.js';
import { getLessonFile } from '../../lib/data.js';
import { formatDay } from '../../lib/date.js';
import { useAsync, useInterval } from '../../lib/hooks.js';
import { useHotkeys } from '../../lib/hotkeys.js';
import { MINUTE_FORMS, countLabel, plural } from '../../lib/labels.js';
import { href, navigate, useSessionMode } from '../../lib/router.js';
import { theory, updateTheory } from '../../lib/store.js';
import { recordActivity } from '../../lib/study.js';
import { pageTitle, registerCloseRequest } from '../../lib/ui.js';
import { CODE, RANDOM, allQuestions, decimal, formatTimer, gradeTest, hasVariant, isAnswered, needsSubmit, outOf, pointsOf, randomTest, scaleTop, scoreText } from './model.js';
import { saveAnswer, saveTest, testItem, testResult } from './progress.js';
import { AddressToggle, Back, Beside, Question, ReviewList, Txt, pageState, useExam } from './parts.jsx';
import { QUESTIONS } from './Practice.jsx';
import { clearRun, newRun, readRun, runKey, runState, timeLeft, writeRun } from './run.js';

const POINTS = ['балл', 'балла', 'баллов'];
const pointsLabel = (n) => `${decimal(n)} ${Number.isInteger(n) ? plural(n, POINTS) : 'балла'}`;

// ---------------------------------------------------------------- before the test
function Intro({ exam, test, run, onStart }) {
  const { best, log } = testResult(theory.value, exam.id, test.id);
  const questions = allQuestions(test.sections);
  const max = questions.reduce((n, q) => n + pointsOf(q.item), 0);
  return (
    <>
      <header class="gl-head">
        <h1 class="gl-head__title">{test.title}</h1>
        {test.summary && <Txt as="p" class="gl-head__sub" text={test.summary} />}
      </header>
      <dl class="exm-facts">
        <div><dt>Время</dt><dd>{countLabel(test.minutes, MINUTE_FORMS)}</dd></div>
        <div><dt>Задания</dt><dd>{questions.length}</dd></div>
        <div><dt>Максимум</dt><dd>{pointsLabel(max)}</dd></div>
        {best && <div><dt>Лучший результат</dt><dd>{scoreText(best)}</dd></div>}
      </dl>
      <Card class="exm-rules" padding="l">
        <h2 class="exm-rules__title">Перед началом</h2>
        <ul class="lx-list">
          <li>Таймер идёт и тогда, когда страница закрыта. Ответы сохраняются на этом устройстве, поэтому к тесту можно вернуться.</li>
          <li>Вопросы можно пропускать, откладывать и решать в любом порядке.</li>
          <li>Подсказки к словам и переводы выключены. Верные ответы и объяснения откроются после сдачи.</li>
          <li>Когда время выйдет, тест сдастся сам.</li>
        </ul>
        <AddressToggle texts={[...test.sections.map((s) => s.instruction), ...questions.map((q) => q.item.q)]} />
        <div class="exm-buttons">
          <Button size="l" icon={Play} onClick={onStart}>{test.id === RANDOM.id && run?.doneAt ? 'Начать новый вариант' : 'Начать тест'}</Button>
          {run?.doneAt && <Button size="l" variant="secondary" href={href(`/exams/${exam.id}/test/${test.id}?view=result`)}>Разбор прошлой попытки</Button>}
        </div>
        {run?.doneAt && <p class="muted">Новая попытка заменит этот разбор. Результаты останутся в истории.</p>}
      </Card>
      <History log={log} />
    </>
  );
}

function History({ log }) {
  if (!log.length) return null;
  return (
    <section class="section" aria-labelledby="exm-log">
      <h2 id="exm-log" class="section__title">Прошлые попытки</h2>
      <div class="lx-table-wrap" tabIndex={0} role="region" aria-labelledby="exm-log">
        <table class="lx-table exm-table">
          <thead><tr><th scope="col">Дата</th><th scope="col">Результат</th><th scope="col">Время</th></tr></thead>
          <tbody>
            {log.map((r, i) => <tr key={i}><td>{formatDay(new Date(r.at))}</td><td>{scoreText(r)}</td><td>{r.minutes} мин</td></tr>)}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Time ran out while the page was closed: the learner decides, nothing is recorded behind their back. */
function Expired({ test, run, onSubmit, onRestart }) {
  const questions = allQuestions(test.sections);
  const answered = questions.filter((q) => isAnswered(q.item, run.answers[q.id])).length;
  return (
    <Card class="exm-rules" padding="l">
      <h1 class="exm-rules__title">Время теста вышло</h1>
      <p>Пока страница была закрыта, таймер дошёл до нуля. Ответов сохранено: {answered} из {questions.length}.</p>
      <div class="exm-buttons">
        {answered > 0 && <Button onClick={onSubmit}>Показать результат</Button>}
        <Button variant={answered ? 'secondary' : 'primary'} icon={RotateCcw} onClick={onRestart}>Начать заново</Button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- the running test
const NEAR = [1, 5, 10]; // minutes left that a screen reader announces

/** Only this small part redraws every second. */
function Clock({ run, onEnd }) {
  const [now, setNow] = useState(() => Date.now());
  useInterval(() => setNow(Date.now()), 500);
  const left = timeLeft(run, now);
  const over = left <= 0;
  useEffect(() => { if (over) onEnd(); }, [over]);
  const total = (run.endsAt - run.startedAt) / 60_000;
  const near = NEAR.find((m) => m < total && left <= m * 60_000);
  return (
    <span class={cx('exm-clock', left <= 5 * 60_000 && 'is-low')}>
      <TimerIcon aria-hidden="true" />
      <span role="timer" aria-label="Осталось времени">{formatTimer(left)}</span>
      <span class="visually-hidden" role="status">{near && !over ? `Осталось меньше ${near === 1 ? 'минуты' : `${near} минут`}` : ''}</span>
    </span>
  );
}

function Navigator({ questions, run, at, onPick }) {
  return (
    <nav class="exm-nav" id="exm-nav" aria-label="Все вопросы теста">
      <ol class="exm-nav__list">
        {questions.map((q, i) => {
          const done = isAnswered(q.item, run.answers[q.id]);
          const later = run.flags.includes(q.id);
          return (
            <li key={q.id}>
              <button
                type="button"
                class={cx('exm-nav__q', done && 'is-done', later && 'is-later', i === at && 'is-current')}
                aria-current={i === at ? 'true' : undefined}
                aria-label={`${q.no}: ${done ? 'есть ответ' : 'без ответа'}${later ? ', отложен' : ''}`}
                onClick={() => onPick(i)}
              >
                {q.no}
                {later && <Flag aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ol>
      <p class="exm-nav__legend" aria-hidden="true">
        <span><i class="exm-nav__key is-done" /> есть ответ</span>
        <span><i class="exm-nav__key" /> без ответа</span>
        <span><Flag /> отложен</span>
      </p>
    </nav>
  );
}

const listOf = (qs) => `${qs.slice(0, 12).map((q) => q.no).join(', ')}${qs.length > 12 ? ' и другие' : ''}`;

function Runner({ exam, test, run, kept, onChange, onSubmit, onDrop }) {
  useSessionMode(true);
  const questions = useMemo(() => allQuestions(test.sections), [test]);
  const at = Math.min(run.at, questions.length - 1);
  const q = questions[at];
  const value = run.answers[q.id];
  const later = run.flags.includes(q.id);
  const last = at === questions.length - 1;
  const [nav, setNav] = useState(false);
  const [asking, setAsking] = useState(null); // 'submit' | 'leave' | 'drop'
  const [textOpen, setTextOpen] = useState(true);
  const root = useRef(null);
  const input = useRef(null);
  const blank = questions.filter((x) => !isAnswered(x.item, run.answers[x.id]));
  const flagged = questions.filter((x) => run.flags.includes(x.id));

  const go = (i) => { if (i >= 0 && i < questions.length && i !== at) onChange(() => ({ at: i })); };
  const next = () => { if (last) setAsking('submit'); else go(at + 1); };
  const answer = (v) => onChange((r) => {
    const answers = { ...r.answers, [q.id]: v };
    // A second click takes the choice back: the question is blank again.
    if (needsSubmit(q.item) ? !v?.length : v === r.answers[q.id]) delete answers[q.id];
    return { answers };
  });
  const flag = () => onChange((r) => ({ flags: r.flags.includes(q.id) ? r.flags.filter((id) => id !== q.id) : [...r.flags, q.id] }));

  useEffect(() => registerCloseRequest(() => setAsking('leave')), []);
  const keys = { Escape: () => setAsking('leave'), Enter: next, ArrowLeft: () => go(at - 1), ArrowRight: () => go(at + 1) };
  if (!needsSubmit(q.item)) (q.item.options ?? q.item.parts).forEach((_, i) => { keys[String(i + 1)] = () => answer(i); });
  useHotkeys(keys, { enabled: !asking });

  const showQuestion = () => {
    window.scrollTo?.(0, 0);
    const typing = q.item.type === 'write' && window.matchMedia?.('(hover: hover)').matches;
    (typing ? input.current : root.current?.querySelector('[data-question]'))?.focus({ preventScroll: true });
  };
  useEffect(showQuestion, [q.id]);
  // The list opens above the question: a page scrolled down would not show it.
  useEffect(() => { if (nav) window.scrollTo?.(0, 0); }, [nav]);
  // On a phone the list fills the screen, so it closes to show the chosen question.
  const pick = (i) => {
    if (!window.matchMedia?.('(min-width: 768px)').matches) setNav(false);
    if (i === at) showQuestion(); else go(i);
  };

  return (
    <div class="session exm-run" ref={root}>
      <div class="session__bar exm-bar">
        <IconButton icon={X} label="Выйти из теста" onClick={() => setAsking('leave')} />
        <Clock run={run} onEnd={() => onSubmit(true)} />
        <span class="exm-bar__count"><span class="exm-bar__word">Ответы: </span>{questions.length - blank.length}<span aria-hidden="true">/</span><span class="visually-hidden"> из </span>{questions.length}</span>
        <IconButton icon={LayoutGrid} label="Все вопросы" variant={nav ? 'soft' : 'ghost'} aria-expanded={nav} aria-controls={nav ? 'exm-nav' : undefined} onClick={() => setNav(!nav)} />
        <Button variant={blank.length ? 'secondary' : 'primary'} onClick={() => setAsking('submit')}>Сдать</Button>
      </div>
      <div class="exm-run__top">
        {!kept && <p class="exm-warning" role="alert"><TriangleAlert aria-hidden="true" /> Браузер не даёт сохранить ответы. Не закрывай и не обновляй страницу до сдачи.</p>}
        {nav && <Navigator questions={questions} run={run} at={at} onPick={pick} />}
        <Beside q={q} gloss={false} open={textOpen} onToggle={setTextOpen}>
          <div class="exm-head" tabIndex={-1} data-question="">
            <h1 class="exm-head__title">Задание {q.no}</h1>
            <span class="muted">{pointsLabel(pointsOf(q.item))}</span>
          </div>
          <Question key={q.id} q={q} value={value} onChange={answer} onSubmit={next} gloss={false} inputRef={input} />
        </Beside>
      </div>
      <div class="session__actions exm-actions exm-actions--test">
        <IconButton icon={ArrowLeft} label="Предыдущий вопрос" variant="secondary" size="l" disabled={at === 0} onClick={() => go(at - 1)} />
        <Button size="l" variant={later ? 'soft' : 'secondary'} icon={Flag} aria-pressed={later} onClick={flag}>{later ? 'Отложен' : 'Отложить'}</Button>
        <Button size="l" iconRight={ArrowRight} onClick={next}>{last ? 'К сдаче' : 'Дальше'}</Button>
      </div>

      <ConfirmDialog
        open={asking === 'submit'}
        onClose={() => setAsking(null)}
        onConfirm={() => { setAsking(null); onSubmit(false); }}
        title={blank.length ? `Без ответа ${countLabel(blank.length, QUESTIONS)}` : 'Сдать тест?'}
        text={[
          blank.length ? `Пропущены: ${listOf(blank)}. За них баллов не будет.` : 'Ответы есть на все вопросы.',
          flagged.length ? `Отложены: ${listOf(flagged)}.` : '',
          'После сдачи изменить ответы нельзя.',
        ].filter(Boolean).join(' ')}
        confirmLabel="Сдать тест"
        cancelLabel="Вернуться"
      />
      <Dialog
        open={asking === 'leave'}
        onClose={() => setAsking(null)}
        title="Выйти из теста?"
        description={kept ? 'Ответы сохранены на этом устройстве, таймер продолжит идти. Вернуться можно со страницы экзамена.' : 'Браузер не даёт сохранить ответы: они есть только в этой вкладке.'}
        size="s"
        initialFocus="[data-stay]"
        footer={(
          <>
            <Button variant="ghost" onClick={() => setAsking('drop')}>Удалить попытку</Button>
            <Button variant="secondary" data-stay="" onClick={() => setAsking(null)}>Остаться</Button>
            <Button onClick={() => navigate(`/exams/${exam.id}`)}>Выйти</Button>
          </>
        )}
      />
      <ConfirmDialog
        open={asking === 'drop'}
        onClose={() => setAsking(null)}
        onConfirm={onDrop}
        title="Удалить попытку?"
        text="Ответы пропадут, а результат не попадёт в историю."
        confirmLabel="Удалить"
        cancelLabel="Остаться"
        tone="danger"
      />
    </div>
  );
}

// ---------------------------------------------------------------- result
const FILTERS = { all: () => true, wrong: (x) => x.answered && !x.right, blank: (x) => !x.answered };

function Result({ exam, test, run }) {
  const [filter, setFilter] = useState('all');
  const title = useRef(null);
  const g = useMemo(() => gradeTest(test, run.answers), [test, run]);
  const questions = useMemo(() => allQuestions(test.sections), [test]);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  const topicOf = (id) => exam.topics.find((t) => t.id === id);
  const low = g.tasks.filter((t) => t.weak).sort((a, b) => a.points / a.max - b.points / b.max);
  const weak = low.filter((t) => topicOf(t.topic));
  const shown = questions.filter((q) => FILTERS[filter]({ answered: isAnswered(q.item, run.answers[q.id]), right: g.marks[q.id] }));
  const minutes = Math.max(1, Math.round((run.doneAt - run.startedAt) / 60_000));
  const top = scaleTop(test.scale);
  return (
    <>
      <Card class="exm-result" padding="l">
        <h1 class="exm-result__title" ref={title} tabIndex={-1}>{test.title}: {outOf(g.points, g.max)}</h1>
        {run.auto && <p>Время вышло, и тест сдался сам. Засчитаны ответы, которые были к этому моменту.</p>}
        <dl class="exm-facts">
          {g.scaled != null && <div><dt>Примерный балл</dt><dd>{decimal(g.scaled)} из {top}</dd></div>}
          <div><dt>Верно</dt><dd>{g.ok} из {g.total}</dd></div>
          <div><dt>Без ответа</dt><dd>{g.total - g.answered}</dd></div>
          <div><dt>Время</dt><dd>{minutes} мин из {test.minutes}</dd></div>
        </dl>
        {g.scaled != null && <p class="muted">Балл пересчитан приблизительно. На настоящем экзамене шкала может отличаться.</p>}
        <div class="exm-buttons">
          <Button href={href(`/exams/${exam.id}`)}>К экзамену</Button>
          <Button variant="secondary" icon={RotateCcw} href={href(`/exams/${exam.id}/test/${test.id}`)}>{test.id === RANDOM.id ? 'Новый вариант' : 'Пройти ещё раз'}</Button>
        </div>
      </Card>

      <section class="section" aria-labelledby="exm-tasks">
        <h2 id="exm-tasks" class="section__title">Результат по заданиям</h2>
        {weak.length > 0
          ? <p>Начни с самых слабых мест: {weak.slice(0, 3).map((t, i) => <span key={t.title}>{i ? ', ' : ''}<a href={href(`/exams/${exam.id}/${t.topic}`)}>{t.title}</a></span>)}.</p>
          : <p class="muted">{low.length ? `Меньше 70% баллов: ${low.map((t) => t.title).join(', ')}. Посмотри разбор ниже.` : 'Слабых мест нет: в каждом задании набрано не меньше 70% баллов.'}</p>}
        <div class="lx-table-wrap" tabIndex={0} role="region" aria-labelledby="exm-tasks">
          <table class="lx-table exm-table">
            <thead><tr><th scope="col">Задания</th><th scope="col">Верно</th><th scope="col">Баллы</th><th scope="col">Теория</th></tr></thead>
            <tbody>
              {g.tasks.map((t) => {
                const topic = topicOf(t.topic);
                return (
                  <tr key={`${t.title} ${t.topic}`}>
                    <th scope="row" class={CODE.test(t.title) ? undefined : 'exm-table__name'}>{t.title}</th>
                    <td class="exm-table__num">{t.ok} из {t.total}</td>
                    <td class="exm-table__num">{decimal(t.points)} из {decimal(t.max)}</td>
                    <td>{topic && (t.weak
                      ? <a href={href(`/exams/${exam.id}/${topic.id}`)}>Повторить<span class="visually-hidden">: {topic.title}</span></a>
                      : <span class="muted">Хорошо</span>)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section class="section" aria-labelledby="exm-answers">
        <h2 id="exm-answers" class="section__title">Разбор ответов</h2>
        <Segmented
          label="Какие ответы показать"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `Все (${g.total})` },
            { value: 'wrong', label: `Ошибки (${g.answered - g.ok})` },
            { value: 'blank', label: `Без ответа (${g.total - g.answered})` },
          ]}
        />
        {shown.length
          ? <ReviewList questions={shown} answers={run.answers} marks={g.marks} source={`${exam.id}/${test.id}`} />
          : <p class="muted">Таких ответов нет.</p>}
      </section>
    </>
  );
}

// ---------------------------------------------------------------- page
const newSeed = () => Math.random().toString(36).slice(2, 10);

/** `test`: the file of a fixed test; `topics`: files of the topics a random variant is made of. */
function TestPage({ exam, test: fixed, topics, view, back }) {
  const id = fixed?.id ?? RANDOM.id;
  const key = runKey(exam.id, id);
  const path = `/exams/${exam.id}/test/${id}`;
  const [run, setRun] = useState(() => readRun(key));
  const [seed] = useState(newSeed); // for the page before the start
  const test = useMemo(() => fixed ?? randomTest(exam, topics, run?.seed ?? seed), [fixed, topics, run?.seed, seed]);
  const [kept, setKept] = useState(true);
  // Time that ran out while the page was closed is a question to the learner; in an open test it submits.
  const [stale, setStale] = useState(() => runState(run) === 'expired');
  const latest = useRef(run); // two changes between two renders must not lose the first one
  const show = (next) => { latest.current = next; setRun(next); };
  const save = (next) => { show(next); setKept(writeRun(key, next)); };

  // The same test in another tab: keep one version of the answers.
  useEffect(() => {
    const sync = (e) => { if (e.key === key) show(readRun(key)); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key]);

  const submit = (auto) => {
    const cur = readRun(key) ?? latest.current;
    if (!cur || cur.doneAt) { show(cur); return; }
    const doneAt = Math.min(Date.now(), cur.endsAt);
    const g = gradeTest(test, cur.answers);
    save({ ...cur, doneAt, auto });
    setStale(false);
    // An empty test says nothing about the learner: it stays out of the history.
    if (g.answered) {
      const minutes = Math.max(1, Math.round((doneAt - cur.startedAt) / 60_000));
      updateTheory((t) => saveTest(t, exam.id, test.id, { points: g.points, max: g.max, scaled: g.scaled, minutes }, doneAt));
      recordActivity(Math.min(doneAt - cur.startedAt, g.answered * 3 * 60_000), { goal: g.answered >= 5, kind: g.answered >= 5 ? 'exam' : null, skill: 'exam', amount: g.answered });
      // Mistakes go to «Мои ошибки» of each topic. Questions of a random variant live in the topics themselves.
      for (const q of allQuestions(test.sections)) {
        if (!isAnswered(q.item, cur.answers[q.id]) || !exam.topics.some((t) => t.id === q.topic)) continue;
        const id = fixed ? testItem(test.id, q.id) : q.id.slice(q.topic.length + 1);
        updateTheory((t) => saveAnswer(t, exam.id, q.topic, id, g.marks[q.id], doneAt));
      }
    }
    navigate(`${path}?view=result`, { replace: true });
  };
  const start = () => { save({ ...newRun(test.minutes), ...(fixed ? {} : { seed: newSeed() }) }); setStale(false); if (view) navigate(path, { replace: true }); };
  const drop = () => { clearRun(key); show(null); navigate(`/exams/${exam.id}`); };

  if (run && !run.doneAt && !stale) {
    return (
      <div class="page page--wide exm-page exm-page--run">
        <Runner exam={exam} test={test} run={run} kept={kept} onChange={(patch) => save({ ...latest.current, ...patch(latest.current) })} onSubmit={submit} onDrop={drop} />
      </div>
    );
  }
  return (
    <div class="page exm-page">
      {back}
      {run && stale ? <Expired test={test} run={run} onSubmit={() => submit(true)} onRestart={start} />
        : run?.doneAt && view === 'result' ? <Result exam={exam} test={test} run={run} />
          : <Intro exam={exam} test={test} run={run} onStart={start} />}
    </div>
  );
}

export default function ExamTest({ params = {}, query = {} }) {
  const { exam: examId, test: testId } = params;
  const idx = useExam(examId);
  const random = testId === RANDOM.id && hasVariant(idx.exam);
  const entry = random ? RANDOM : idx.exam?.tests?.find((t) => t.id === testId) ?? null;
  const file = useAsync(
    () => (random ? Promise.all(idx.exam.topics.map((t) => getLessonFile(t.file))) : entry ? getLessonFile(entry.file) : null),
    [random, entry?.file],
  );
  useEffect(() => {
    if (!entry) return undefined;
    pageTitle.value = entry.title;
    return () => { if (pageTitle.peek() === entry.title) pageTitle.value = null; };
  }, [entry?.title]);
  const to = idx.exam ? `/exams/${examId}` : '/exams';
  const back = <Back to={to}>{idx.exam?.title ?? 'Все экзамены'}</Back>;
  const state = pageState({
    back, idx, file, found: entry, title: 'Такого теста нет', text: 'Возможно, ссылка устарела. Выбери тест на странице экзамена.',
    to, action: idx.exam ? 'К экзамену' : 'К списку экзаменов',
  });
  return state ?? <TestPage key={runKey(examId, testId)} exam={idx.exam} test={random ? null : file.data} topics={random ? file.data : null} view={query.view} back={back} />;
}
