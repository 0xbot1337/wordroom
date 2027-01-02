// «/exams/:exam/test/:test»: a full test on time. Intro → run (kept on this device, see run.js) → result and
// the review of every answer (?view=result). Gloss, hints and translations are off while the test runs.
// «…/test/random» puts a new test together from the bank at every start; the run keeps its tasks.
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
import { CODE, RANDOM, allQuestions, decimal, formatTimer, gradeTest, hasVariant, idsOf, isAnswered, letter, needsSubmit, outOf, pointsOf, randomTest, scaleTop, scoreText, testFromIds } from './model.js';
import { saveAnswer, saveTest, testItem, testResult } from './progress.js';
import { AddressToggle, Back, Beside, Question, ReviewList, Txt, pageState, useExam } from './parts.jsx';
import { QUESTIONS, moreOf } from './Practice.jsx';
import { Confidence, ConfidenceToggle, asksConfidence } from './prep/Confidence.jsx';
import { attemptList, events, record, recordAttempt, rowOf } from './prep/state.js';
import { hasPrep } from './prep/shared.jsx';
import { QUICK, isWhole, unfinishedRow } from './prep/log.js';
import { clearRun, newRun, readRun, runKey, runState, spentOf, timeLeft, writeRun } from './run.js';

const POINTS = ['балл', 'балла', 'баллов'];
const pointsLabel = (n) => `${decimal(n)} ${Number.isInteger(n) ? plural(n, POINTS) : 'балла'}`;

// ---------------------------------------------------------------- before the test
function Intro({ exam, test, run, onStart }) {
  const [free, setFree] = useState(false);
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
        <Segmented label="Режим" value={free} onChange={setFree} options={[{ value: false, label: 'Строго, как на экзамене' }, { value: true, label: 'Свободно, без лимита' }]} />
        <ul class="lx-list">
          {free ? <li>Лимита нет. Время считается, только пока страница открыта. Ответы сохраняются на этом устройстве, к тесту можно вернуться когда угодно.</li>
            : <li>Таймер идёт и тогда, когда страница закрыта. Ответы сохраняются на этом устройстве, поэтому к тесту можно вернуться.</li>}
          <li>Вопросы можно пропускать, откладывать и решать в любом порядке.</li>
          <li>Подсказки к словам и переводы выключены. Верные ответы и объяснения откроются после сдачи.</li>
          {!free && <li>Когда время выйдет, тест сдастся сам.</li>}
          {hasPrep(exam) && <li>{free ? 'В прогнозе такой вариант весит меньше, чем решённый по времени.' : 'Новый для тебя вариант уточнит прогноз. Повтор уже знакомого его не меняет.'}</li>}
        </ul>
        {hasPrep(exam) && <ConfidenceToggle />}
        <AddressToggle texts={[...test.sections.map((s) => s.instruction), ...questions.map((q) => q.item.q)]} />
        <div class="exm-buttons">
          <Button size="l" icon={Play} onClick={() => onStart(free)}>{test.id === RANDOM.id && run?.doneAt ? 'Начать новый вариант' : 'Начать тест'}</Button>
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

/** Only this small part redraws every second. `since`: ref of <Runner>, when the time of the open question was last saved. */
function Clock({ run, since, onEnd }) {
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
      <span role="timer" aria-label={run.free ? 'Прошло времени' : 'Осталось времени'}>{formatTimer(run.free ? spentOf(run) + unsaved(since.current, now) : left)}</span>
      <span class="visually-hidden" role="status">{near && !over ? `Осталось меньше ${near === 1 ? 'минуты' : `${near} минут`}` : ''}</span>
    </span>
  );
}

/** What is written in the answer form: the letter, the number of the part or the word. */
const formAnswer = (q, v) => (!isAnswered(q.item, v) ? '' : q.item.type === 'choice' ? letter(v) : q.item.type === 'error' ? String(v + 1) : Array.isArray(v) ? '✓' : String(v).slice(0, 12));
const SHOW = { all: ['Все', () => true], blank: ['Без ответа', (d) => !d.done], flag: ['Отмеченные', (d) => d.later], done: ['Отвеченные', (d) => d.done] };

function Navigator({ questions, run, at, onPick }) {
  const [show, setShow] = useState('all');
  const rows = questions.map((q, i) => ({ q, i, done: isAnswered(q.item, run.answers[q.id]), later: run.flags.includes(q.id) }));
  const shown = rows.filter(SHOW[show][1]);
  return (
    <nav class="exm-nav" id="exm-nav" aria-label="Все вопросы теста">
      <h2 class="exm-nav__title">Бланк ответов</h2>
      <Segmented label="Какие задания показать" value={show} onChange={setShow} options={Object.entries(SHOW).map(([value, [label, test]]) => ({ value, label: `${label} (${rows.filter(test).length})` }))} />
      {!shown.length && <p class="muted">Таких заданий нет.</p>}
      <ol class="exm-nav__list exm-nav__list--form">
        {shown.map(({ q, i, done, later }) => {
          return (
            <li key={q.id}>
              <button
                type="button"
                class={cx('exm-nav__q', done && 'is-done', later && 'is-later', i === at && 'is-current')}
                aria-current={i === at ? 'true' : undefined}
                aria-label={`${q.no}: ${done ? `ответ ${formAnswer(q, run.answers[q.id])}` : 'без ответа'}${later ? ', отмечен' : ''}`}
                onClick={() => onPick(i)}
              >
                {q.no}
                <span class="exm-nav__a">{formAnswer(q, run.answers[q.id])}</span>
                {later && <Flag aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ol>
      <p class="exm-nav__legend" aria-hidden="true">
        <span><i class="exm-nav__key is-done" /> есть ответ</span>
        <span><i class="exm-nav__key" /> без ответа</span>
        <span><Flag /> отмечен</span>
      </p>
    </nav>
  );
}

/** Time of the open question since `from`, in ms; after a quarter of an hour nobody is reading it. */
const unsaved = (from, now = Date.now()) => Math.min(900_000, Math.max(0, now - from));
const listOf = (qs) => `${qs.slice(0, 12).map((q) => q.no).join(', ')}${qs.length > 12 ? ' и другие' : ''}`;

function Runner({ exam, test, run, kept, note, onChange, onSubmit, onDrop }) {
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
  // Seconds of the open question; a hidden tab does not count.
  const since = useRef(Date.now());
  const timed = (r) => { const s = document.hidden ? 0 : unsaved(since.current) / 1000; since.current = Date.now(); return { ...r.time, [q.id]: Math.round(((r.time?.[q.id] ?? 0) + s) * 10) / 10 }; };

  const go = (i) => { if (i >= 0 && i < questions.length && i !== at) onChange((r) => ({ at: i, time: timed(r) })); };
  const next = () => { if (last) setAsking('submit'); else go(at + 1); };
  const answer = (v) => onChange((r) => {
    const answers = { ...r.answers, [q.id]: v };
    // A second click takes the choice back: the question is blank again.
    if (needsSubmit(q.item) ? !v?.length : v === r.answers[q.id]) delete answers[q.id];
    return { answers, time: timed(r) };
  });
  const sure = (i) => onChange((r) => ({ sure: { ...r.sure, [q.id]: r.sure?.[q.id] === i ? 0 : i } }));
  const tick = useRef(null);
  tick.current = () => onChange((r) => ({ time: timed(r) }));
  useInterval(() => { if (!document.hidden && !asking) tick.current(); }, 20_000);
  useEffect(() => { const hide = () => { if (document.hidden) { const s = since.current; onChange((r) => ({ time: { ...r.time, [q.id]: Math.round(((r.time?.[q.id] ?? 0) + unsaved(s) / 1000) * 10) / 10 } })); } since.current = Date.now(); }; document.addEventListener('visibilitychange', hide); return () => document.removeEventListener('visibilitychange', hide); }, [q.id]);
  const flag = () => onChange((r) => ({ flags: r.flags.includes(q.id) ? r.flags.filter((id) => id !== q.id) : [...r.flags, q.id] }));

  useEffect(() => registerCloseRequest(() => setAsking('leave')), []);
  const keys = { Escape: () => setAsking('leave'), Enter: next, ArrowLeft: () => go(at - 1), ArrowRight: () => go(at + 1) };
  // While «Насколько уверен?» is shown its digits work, not the ones of the options: the answer changes by a click.
  const asks = hasPrep(exam) && asksConfidence() && isAnswered(q.item, value);
  if (asks) for (let i = 1; i <= 5; i++) keys[String(i)] = () => sure(i);
  else if (!needsSubmit(q.item)) (q.item.options ?? q.item.parts).forEach((_, i) => { keys[String(i + 1)] = () => answer(i); });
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
        <Clock run={run} since={since} onEnd={() => onSubmit(true)} />
        <span class="exm-bar__count"><span class="exm-bar__word">Ответы: </span>{questions.length - blank.length}<span aria-hidden="true">/</span><span class="visually-hidden"> из </span>{questions.length}</span>
        <IconButton icon={LayoutGrid} label="Бланк ответов" variant={nav ? 'soft' : 'ghost'} aria-expanded={nav} aria-controls={nav ? 'exm-nav' : undefined} onClick={() => setNav(!nav)} />
        <Button variant={blank.length ? 'secondary' : 'primary'} onClick={() => setAsking('submit')}>Сдать</Button>
      </div>
      <div class="exm-run__top">
        {!kept && <p class="exm-warning" role="alert"><TriangleAlert aria-hidden="true" /> Браузер не даёт сохранить ответы. Не закрывай и не обновляй страницу до сдачи.</p>}
        {note && <p class="exm-warning" role="status">{note}</p>}
        {nav && <Navigator questions={questions} run={run} at={at} onPick={pick} />}
        <Beside q={q} gloss={false} open={textOpen} onToggle={setTextOpen}>
          <div class="exm-head" tabIndex={-1} data-question="">
            <h1 class="exm-head__title">Задание {q.no}</h1>
            <span class="muted">{pointsLabel(pointsOf(q.item))}</span>
          </div>
          <Question key={q.id} q={q} value={value} onChange={answer} onSubmit={next} gloss={false} inputRef={input} />
          {asks && <Confidence value={run.sure?.[q.id] ?? 0} onPick={sure} label="Насколько уверен? Можно не отвечать" digits={q.item.type !== 'write'} />}
        </Beside>
      </div>
      <div class="session__actions exm-actions exm-actions--test">
        <IconButton icon={ArrowLeft} label="Предыдущий вопрос" variant="secondary" size="l" disabled={at === 0} onClick={() => go(at - 1)} />
        <Button size="l" variant={later ? 'soft' : 'secondary'} icon={Flag} aria-pressed={later} onClick={flag}>{later ? 'Отмечен' : 'Отметить'}</Button>
        <Button size="l" iconRight={ArrowRight} onClick={next}>{last ? 'К сдаче' : 'Дальше'}</Button>
      </div>

      <ConfirmDialog
        open={asking === 'submit'}
        onClose={() => setAsking(null)}
        onConfirm={() => { setAsking(null); onSubmit(false); }}
        title={blank.length ? `Без ответа ${countLabel(blank.length, QUESTIONS)}` : 'Сдать тест?'}
        text={[
          blank.length ? `Пропущены: ${listOf(blank)}. За них баллов не будет.` : 'Ответы есть на все вопросы.',
          flagged.length ? `Отмечены: ${listOf(flagged)}.` : '',
          'После сдачи изменить ответы нельзя.',
        ].filter(Boolean).join(' ')}
        confirmLabel="Сдать тест"
        cancelLabel="Вернуться"
      />
      <Dialog
        open={asking === 'leave'}
        onClose={() => setAsking(null)}
        title="Выйти из теста?"
        description={kept ? run.free ? 'Ответы сохранены на этом устройстве, время остановится. Вернуться можно со страницы экзамена.' : 'Ответы сохранены на этом устройстве, таймер продолжит идти. Вернуться можно со страницы экзамена.' : 'Браузер не даёт сохранить ответы: они есть только в этой вкладке.'}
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

function Result({ exam, test, run, note = null }) {
  const [filter, setFilter] = useState('all');
  const title = useRef(null);
  const g = useMemo(() => gradeTest(test, run.answers), [test, run]);
  const questions = useMemo(() => allQuestions(test.sections), [test]);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  const topicOf = (id) => exam.topics.find((t) => t.id === id);
  const low = g.tasks.filter((t) => t.weak).sort((a, b) => a.points / a.max - b.points / b.max);
  const weak = low.filter((t) => topicOf(t.topic));
  const shown = questions.filter((q) => FILTERS[filter]({ answered: isAnswered(q.item, run.answers[q.id]), right: g.marks[q.id] }));
  const minutes = run.minutes ?? Math.max(1, Math.round((run.free ? spentOf(run) : run.doneAt - run.startedAt) / 60_000));
  const overSure = questions.filter((q) => run.sure?.[q.id] >= 4 && !g.marks[q.id] && isAnswered(q.item, run.answers[q.id])).length;
  const idOf = (q) => (test.id === RANDOM.id ? q.id.slice(q.topic.length + 1) : testItem(test.id, q.id));
  const top = scaleTop(test.scale);
  return (
    <>
      <Card class="exm-result" padding="l">
        <h1 class="exm-result__title" ref={title} tabIndex={-1}>{test.title}: {outOf(g.points, g.max)}</h1>
        {note && <p role="note">{note}</p>}
        {run.auto && <p>Время вышло, и тест сдался сам. Засчитаны ответы, которые были к этому моменту.</p>}
        <dl class="exm-facts">
          {g.scaled != null && <div><dt>Примерный балл</dt><dd>{decimal(g.scaled)} из {top}</dd></div>}
          <div><dt>Верно</dt><dd>{g.ok} из {g.total}</dd></div>
          <div><dt>Без ответа</dt><dd>{g.total - g.answered}</dd></div>
          <div><dt>Время</dt><dd>{minutes} мин{run.free ? ', без лимита' : ` из ${test.minutes}`}</dd></div>
        </dl>
        {g.scaled != null && <p class="muted">Балл пересчитан приблизительно. На настоящем экзамене шкала может отличаться.</p>}
        {hasPrep(exam) && !isWhole(allQuestions(test.sections).map((q) => [isAnswered(q.item, run.answers[q.id]) ? 1 : -1, run.time?.[q.id] ?? 0])) && <p>Вариант решён не до конца или слишком быстро, поэтому полным он не считается. Ответы, на которые ушло хотя бы {QUICK} секунд, учтутся в прогнозе как тренировка, с меньшим весом, а ошибки в них останутся в повторении.</p>}
        {overSure > 0 && <p>Уверенных, но неверных ответов: {overSure}. Разбери их первыми.</p>}
        <div class="exm-buttons">
          {hasPrep(exam) ? <Button href={href(`/exams/${exam.id}/map`)}>Прогноз и карта</Button> : <Button href={href(`/exams/${exam.id}`)}>К экзамену</Button>}
          {hasPrep(exam) && <Button variant="secondary" href={href(`/exams/${exam.id}/tries`)}>Сравнить варианты</Button>}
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
          ? <ReviewList questions={shown} answers={run.answers} marks={g.marks} source={`${exam.id}/${test.id}`} more={moreOf(exam, (q) => topicOf(q.topic), idOf)} />
          : <p class="muted">Таких ответов нет.</p>}
      </section>
    </>
  );
}

// ---------------------------------------------------------------- page
const oneSeed = () => Math.random().toString(36).slice(2, 10);
/** A random variant with as few familiar tasks as twelve tries can find. */
function newSeed(exam, topics) {
  if (!hasPrep(exam) || !topics) return oneSeed();
  const seen = new Set(events(exam.id).map((e) => `${e.topic}:${e.id}`)), old = (seed) => allQuestions(randomTest(exam, topics, seed).sections).filter((q) => seen.has(q.id)).length;
  let best = oneSeed(), least = seen.size ? old(best) : 0;
  for (let i = 0; i < 11 && least > 0; i++) { const s = oneSeed(), n = old(s); if (n < least) { best = s; least = n; } }
  return best;
}

/** The attempt and every answer of it go to the log of the preparation (prep/log.js). */
function keepAttempt(exam, test, run, g, { doneAt, minutes, auto, fixed }) {
  const mode = run.free ? 'f' : fixed ? 't' : 'r', known = new Set(events(exam.id).filter((e) => e.kind === 'answer').map((e) => `${e.topic}|${e.id}`));
  const rows = [], saved = [], before = attemptList(exam.id).some((a) => a.test === test.id && (a.seed ?? null) === (run.seed ?? null));
  let seen = 0;
  for (const q of allQuestions(test.sections)) {
    const id = fixed ? testItem(test.id, q.id) : q.id.slice(q.topic.length + 1), value = run.answers[q.id], blank = !isAnswered(q.item, value), right = Boolean(g.marks[q.id]);
    if (before || known.has(`${q.topic}|${id}`)) seen++;
    rows.push(rowOf({ q, topic: q.topic, id, value, right, blank, confidence: blank ? 0 : run.sure?.[q.id] ?? 0, seconds: run.time?.[q.id] ?? 0, mode, at: doneAt }));
    saved.push([q.id, q.topic, blank ? -1 : right ? 1 : 0, blank ? null : typeof value === 'string' ? value.slice(0, 60) : value, Math.round(run.time?.[q.id] ?? 0), run.sure?.[q.id] ?? 0, q.item.sk?.[0] ?? '', q.item.level ?? '']);
  }
  // Given up: its real answers count as training, blind clicks and empty places only as tasks whose key was seen.
  const whole = isWhole(saved.map((r) => [r[2], r[4]]));
  record(exam.id, whole ? rows : rows.map((r, i) => unfinishedRow(r, saved[i][2] < 0 || (saved[i][4] > 0 && saved[i][4] < QUICK))));
  recordAttempt(exam.id, { test: test.id, title: test.title, seed: run.seed ?? null, ids: fixed ? null : idsOf(test.sections), at: doneAt, minutes, allowed: run.free ? null : test.minutes, points: g.points, max: g.max, scaled: g.scaled, strict: !run.free, auto, tasks: g.tasks.map((t) => ({ title: t.title, topic: t.topic, ok: t.ok, total: t.total, points: t.points, max: t.max })), rows: saved, seen });
}

/** An attempt from the history: a random variant from the ids of its tasks, an older one from its seed, if the bank is still the same. */
function PastTry({ exam, fixed, topics, attempt: a }) {
  const { test, missing } = useMemo(() => (!fixed && Array.isArray(a.ids) ? testFromIds(exam, topics, a.ids) : { test: fixed ?? randomTest(exam, topics, a.seed), missing: 0 }), [exam, fixed, topics, a]);
  const ids = new Set(allQuestions(test.sections).map((q) => q.id)), byIds = !fixed && Array.isArray(a.ids);
  if (!a.rows?.length || !ids.size || (!byIds && a.rows.some((r) => !ids.has(r[0])))) return <Card class="exm-rules" padding="l"><h1 class="exm-rules__title">Разбор больше не собрать</h1><p>С тех пор база заданий изменилась, и этот вариант уже другой. Результат сохранён: {scoreText(a)}.</p><div class="exm-buttons"><Button href={href(`/exams/${exam.id}/tries`)}>К истории</Button></div></Card>;
  const pick = (i, empty) => Object.fromEntries(a.rows.filter((r) => r[i] !== empty && r[i] != null).map((r) => [r[0], r[i]]));
  const note = missing > 0 && `Заданий, которых больше нет в базе: ${missing}. В разборе их не видно, поэтому баллы ниже посчитаны без них. Тогда вышло: ${scoreText(a)}.`;
  return <Result exam={exam} test={test} note={note} run={{ answers: pick(3, null), sure: pick(5, 0), time: pick(4, 0), startedAt: a.at - a.minutes * 60_000, doneAt: a.at, minutes: a.minutes, auto: a.auto, free: !a.strict }} />;
}

/** `test`: the file of a fixed test; `topics`: files of the topics a random variant is made of. */
function TestPage({ exam, test: fixed, topics, view, tryId, back }) {
  const id = fixed?.id ?? RANDOM.id;
  const key = runKey(exam.id, id);
  const path = `/exams/${exam.id}/test/${id}`;
  const [run, setRun] = useState(() => readRun(key));
  const [seed] = useState(oneSeed); // for the page before the start
  // The bank may change while a variant is being solved, so its tasks come from the run. Older runs have only the seed.
  const testOf = (r) => fixed ?? { ...randomTest(exam, topics, r?.seed ?? seed), ...(r?.sections ? { sections: r.sections } : {}) };
  const test = useMemo(() => testOf(run), [fixed, topics, run?.sections, run?.seed, seed]);
  const [kept, setKept] = useState(true);
  // Time that ran out while the page was closed is a question to the learner; in an open test it submits.
  const [stale, setStale] = useState(() => runState(run) === 'expired');
  const latest = useRef(run); // two changes between two renders must not lose the first one
  const show = (next) => { latest.current = next; setRun(next); };
  const save = (next) => { show(next); setKept(writeRun(key, next)); };

  // The same test in another tab: keep one version of the answers.
  useEffect(() => {
    const sync = (e) => {
      if (e.key !== key) return;
      const next = readRun(key);
      show(next);
      setStale((s) => s && runState(next) === 'expired'); // «Начать заново» there ends the question here
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key]);

  const submit = (auto) => {
    const cur = readRun(key) ?? latest.current;
    // Time cannot run out in a test that still has some: another tab has started it anew.
    if (!cur || cur.doneAt || (auto && runState(cur) === 'active')) { show(cur); setStale(false); return; }
    const test = testOf(cur);
    const at = Date.now(), doneAt = cur.free ? at : Math.min(at, cur.endsAt), late = doneAt < at;
    const g = gradeTest(test, cur.answers);
    save({ ...cur, doneAt, auto });
    setStale(false);
    // An empty test says nothing about the learner: it stays out of the history.
    if (g.answered) {
      const minutes = Math.max(1, Math.round((cur.free ? spentOf(cur) : doneAt - cur.startedAt) / 60_000));
      if (hasPrep(exam)) keepAttempt(exam, test, cur, g, { doneAt, minutes, auto, fixed: Boolean(fixed) });
      updateTheory((t) => saveTest(t, exam.id, test.id, { points: g.points, max: g.max, scaled: g.scaled, minutes }, doneAt));
      recordActivity(Math.min(cur.free ? spentOf(cur) : doneAt - cur.startedAt, g.answered * 3 * 60_000), { goal: g.answered >= 5, kind: g.answered >= 5 ? 'exam' : null, skill: 'exam', amount: g.answered });
      // Mistakes go to «Мои ошибки» of each topic. Questions of a random variant live in the topics themselves.
      for (const q of allQuestions(test.sections)) {
        if (!isAnswered(q.item, cur.answers[q.id]) || !exam.topics.some((t) => t.id === q.topic)) continue;
        const id = fixed ? testItem(test.id, q.id) : q.id.slice(q.topic.length + 1);
        updateTheory((t) => saveAnswer(t, exam.id, q.topic, id, g.marks[q.id], doneAt, late));
      }
    }
    navigate(`${path}?view=result`, { replace: true });
  };
  const start = (free = false) => {
    const s = fixed ? null : newSeed(exam, topics);
    save({ ...newRun(test.minutes, Date.now(), { free: free === true }), ...(fixed ? {} : { seed: s, sections: randomTest(exam, topics, s).sections }) });
    setStale(false);
    if (view) navigate(path, { replace: true });
  };
  const drop = () => { clearRun(key); show(null); navigate(`/exams/${exam.id}`); };

  const old = tryId && attemptList(exam.id).find((a) => a.id === tryId && a.test === id);
  // The review of a fixed test has the keys of the running one; every random variant has tasks of its own.
  if (run && !run.doneAt && !stale && !(old && !fixed)) {
    return (
      <div class="page page--wide exm-page exm-page--run">
        <Runner exam={exam} test={test} run={run} kept={kept} note={old && 'Разбор прошлой попытки откроется, когда сдашь этот вариант.'} onChange={(patch) => save({ ...latest.current, ...patch(latest.current) })} onSubmit={submit} onDrop={drop} />
      </div>
    );
  }
  if (old) return <div class="page exm-page">{back}<PastTry exam={exam} fixed={fixed} topics={topics} attempt={old} /></div>;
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
  return state ?? <TestPage key={runKey(examId, testId)} exam={idx.exam} test={random ? null : file.data} topics={random ? file.data : null} view={query.view} tryId={query.try} back={back} />;
}
