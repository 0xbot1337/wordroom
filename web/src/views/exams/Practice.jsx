// Practice of one exam topic: choice of a set, all sets mixed or only the mistakes, and the run itself.
// The answer and the explanation come right after every question.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ArrowRight, Check, GraduationCap, Lightbulb, ListChecks, Play, RotateCcw, Shuffle, Target } from 'lucide-preact';
import { Button, Card, Chip, ConfirmDialog, EmptyState, ProgressBar, SessionBar } from '../../components/index.js';
import Report from '../../components/Report.jsx';
import { useHotkeys } from '../../lib/hotkeys.js';
import { countLabel } from '../../lib/labels.js';
import { href, navigate, useSessionMode } from '../../lib/router.js';
import { theory, updateTheory, user } from '../../lib/store.js';
import { recordActivity } from '../../lib/study.js';
import { registerCloseRequest } from '../../lib/ui.js';
import { LEVELS, bankPlace, examSets, isAnswered, isOpen, isRight, MIX_SIZE, mistakeQuestions, mixQuestions, mixSize, needsSubmit, ownSets, questionsOf } from './model.js';
import { mistakes, percent, rechecks, saveAnswer, saveSet, setResult } from './progress.js';
import { AddressToggle, Beside, Feedback, Question, ReviewList, Txt } from './parts.jsx';
import { Confidence, ConfidenceToggle, asksConfidence } from './prep/Confidence.jsx';
import { Explain, SelfMark } from './prep/Explain.jsx';
import { recordAnswer } from './prep/state.js';

export const QUESTIONS = ['вопрос', 'вопроса', 'вопросов'];
const TASKS = ['задание', 'задания', 'заданий'];
export const MISTAKES = ['ошибка', 'ошибки', 'ошибок'];

export const practicePath = (exam, topic, run = '') => {
  const q = run.startsWith('set:') ? `&set=${encodeURIComponent(run.slice(4))}` : run ? `&run=${run}` : '';
  return `/exams/${exam}/${topic}?view=practice${q}`;
};

const RUNS = { mix: 'Вперемешку', exam: 'Как на экзамене, случайные задания', mistakes: 'Мои ошибки', again: 'Проверка исправленного' };

/** Which run the address asks for: 'mix' | 'exam' (mix in the exam format) | 'mistakes' | 'again' (corrected days ago) | 'set:<id>' | null (the list of sets). */
export function runOf(query) {
  if (RUNS[query.run]) return query.run;
  return query.set ? `set:${query.set}` : null;
}

// A look at a word page or the theory must not throw away an unfinished set. Only the last one is kept, in
// this tab, never in the synced record.
let draft = null;
const draftKey = (exam, topic, run) => JSON.stringify([user.value?.id ?? 'guest', exam, topic, run]);

const runTitle = (topic, run) => RUNS[run] ?? topic.sets.find((s) => `set:${s.id}` === run)?.title ?? 'Набор';

// ---------------------------------------------------------------- list of sets
/** Sets of the topic and, when there are mistakes from full tests, their sections (ExamTopic.jsx loads them). */
const allSets = (topic) => [...topic.sets, ...(topic.tested ?? [])];
const count = (sets) => sets.reduce((n, s) => n + s.items.length, 0);

function SetList({ id, title, exam, topic, sets }) {
  const th = theory.value;
  if (!sets.length) return null;
  return (
    <section class="exm-sets" aria-labelledby={id}>
      <h2 id={id} class="section__title">{title}</h2>
      <ul class="exm-sets__list">
        {sets.map((s) => {
          const r = setResult(th, exam.id, topic.id, s.id);
          return (
            <li key={s.id}>
              <Card href={href(practicePath(exam.id, topic.id, `set:${s.id}`))} class="exm-set" padding="s">
                <Txt as="span" class="exm-set__title" text={s.title} gloss={false} />
                <span class="exm-set__meta">
                  <span>{countLabel(s.items.length, QUESTIONS)}</span>
                  {r && <span>Последний раз {r.ok} из {r.total}</span>}
                </span>
                {r && <Chip size="s" class="exm-set__best" tone={r.best >= 80 ? 'good' : r.best >= 50 ? 'warn' : 'bad'}>Лучший {r.best}%</Chip>}
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The main way in: tasks that look exactly like the exam, the next set that is not done yet. */
function RealExam({ exam, topic, sets }) {
  if (!sets.length) return null;
  const done = sets.filter((s) => setResult(theory.value, exam.id, topic.id, s.id)).length;
  const next = sets.find((s) => !setResult(theory.value, exam.id, topic.id, s.id));
  const name = exam.short ?? 'экзамене';
  const all = (type) => sets[0].items.every((i) => i.type === type);
  const what = all('speak') ? 'Ответь вслух, потом сравни себя с образцами трёх уровней.'
    : all('essay') ? 'Напиши свой ответ, потом сравни его с образцами трёх уровней.'
      : `${all('choice') ? 'Все задания с вариантами ответа' : all('error') ? 'Предложения из пяти частей, ошибка в одной' : 'Ответ вписываешь сам, без вариантов'}, в том же виде, что в тесте.`;
  return (
    <Card class="exm-real" padding="l">
      <h2 class="exm-real__title"><GraduationCap aria-hidden="true" /> Как на настоящем {name}</h2>
      <p>{what} В базе {countLabel(count(sets), TASKS)}.</p>
      <ProgressBar value={done} max={sets.length} size="s" tone="good" label="Пройдено наборов в формате экзамена" valueText={`${done} из ${sets.length}`} />
      <p class="muted">Наборы: {done} из {sets.length}</p>
      <div class="exm-buttons">
        <Button size="l" icon={Play} href={href(practicePath(exam.id, topic.id, next ? `set:${next.id}` : 'exam'))}>{done && next ? 'Решать дальше' : `Решать как на ${name}`}</Button>
        {next && <Button size="l" variant="secondary" icon={Shuffle} href={href(practicePath(exam.id, topic.id, 'exam'))}>Случайные задания</Button>}
      </div>
    </Card>
  );
}

export function PracticeHome({ exam, topic }) {
  const th = theory.value;
  const wrong = mistakeQuestions(allSets(topic), mistakes(th, exam.id, topic.id)).length;
  const again = mistakeQuestions(allSets(topic), rechecks(th, exam.id, topic.id)).length;
  const real = examSets(topic.sets);
  const own = ownSets(topic.sets);
  const total = count(own);
  const open = draft && topic.sets.length && [...Object.keys(RUNS), ...topic.sets.map((s) => `set:${s.id}`)]
    .find((r) => draftKey(exam.id, topic.id, r) === draft.key);
  if (!topic.sets.length) {
    return <EmptyState icon={ListChecks} title="Набор заданий ещё готовится" text="Пока прочитай теорию и разборы: они уже на месте." action={<Button href={href(`/exams/${exam.id}/${topic.id}`)}>К теории</Button>} />;
  }
  return (
    <div class="exm-practice">
      {open && (
        <Card class="exm-resume" padding="m">
          <p><strong>{runTitle(topic, open)}</strong><br /><span class="muted">Набор не закончен: вопрос {draft.at + 1} из {draft.questions.length}.</span></p>
          <Button href={href(practicePath(exam.id, topic.id, open))} icon={Play}>Продолжить</Button>
        </Card>
      )}
      <AddressToggle texts={topic.sets.map((s) => s.instruction)} />
      {topic.sk && <ConfidenceToggle />}
      <RealExam exam={exam} topic={topic} sets={real} />

      <div class="exm-modes">
        {own.length > 0 && <Card class="exm-mode" padding="m">
          <h2 class="exm-mode__title"><Shuffle aria-hidden="true" /> Вперемешку</h2>
          <p class="muted">{total > mixSize(own) ? `Около ${mixSize(own)} случайных вопросов ${real.length ? 'из упражнений и тренировок' : 'из всех наборов'}. Каждый раз новые.` : `Все вопросы темы в случайном порядке: ${total}.`}</p>
          <Button variant="secondary" href={href(practicePath(exam.id, topic.id, 'mix'))} icon={Play}>Начать</Button>
        </Card>}
        <Card class="exm-mode" padding="m">
          <h2 class="exm-mode__title"><Target aria-hidden="true" /> Мои ошибки</h2>
          <p class="muted">{wrong ? `${countLabel(wrong, QUESTIONS)} с неверным ответом. Ответь верно, и вопрос уйдёт из списка.` : 'Ошибок пока нет. Сюда попадут вопросы, на которые ты ответишь неверно.'}</p>
          {wrong > 0 && <Button variant="secondary" href={href(practicePath(exam.id, topic.id, 'mistakes'))} icon={Play}>Разобрать</Button>}
          {again > 0 && <>
            <p class="muted">Исправлено больше трёх дней назад: {again}. Ответь ещё раз, чтобы убедиться, что запомнилось.</p>
            <Button variant="secondary" href={href(practicePath(exam.id, topic.id, 'again'))} icon={RotateCcw}>Проверить</Button>
          </>}
        </Card>
      </div>

      <SetList id="exm-sets-h" title={real.length ? 'Упражнения и тренировки' : 'Наборы'} exam={exam} topic={topic} sets={own} />
      <SetList id="exm-real-h" title={`Наборы «Как на ${exam.short ?? 'экзамене'}»`} exam={exam} topic={topic} sets={real} />
    </div>
  );
}

// ---------------------------------------------------------------- run
function buildQuestions(exam, topic, run) {
  if (run === 'mix' || run === 'exam') {
    const sets = run === 'exam' ? examSets(topic.sets) : ownSets(topic.sets);
    return mixQuestions(sets, { size: mixSize(sets) });
  }
  if (run === 'mistakes') return mistakeQuestions(allSets(topic), mistakes(theory.peek(), exam, topic.id));
  if (run === 'again') return mistakeQuestions(allSets(topic), rechecks(theory.peek(), exam, topic.id)).slice(0, MIX_SIZE);
  return questionsOf(topic.sets.find((s) => `set:${s.id}` === run));
}

/** Mode of the log (prep/log.js) for a run of one topic. */
const MODE = { mix: 'x', exam: 'x', mistakes: 'e', again: 'e' };
const keyOf = (q) => q.key ?? q.id;

/**
 * `run` as returned by runOf(). Remount it (key) to start again.
 * `drill`: a round put together from several topics (prep/Train.jsx): { questions, mode, title, home, Summary }; every
 * question then carries its own `topic`, and `topic` here is only { id: 'train' }.
 */
export function PracticeRun({ exam, topic, run, onRestart, drill = null }) {
  const key = draftKey(exam.id, topic.id, run);
  const [st, setSt] = useState(() => (draft?.key === key ? draft
    : { key, questions: drill?.questions ?? buildQuestions(exam.id, topic, run), at: 0, value: undefined, answers: {}, marks: {}, done: false }));
  const [hint, setHint] = useState(false);
  const [asking, setAsking] = useState(false); // «Насколько уверен?» before the key
  const shown = useRef(Date.now());
  const [leaving, setLeaving] = useState(false);
  const [textOpen, setTextOpen] = useState(true);
  const started = useRef(Date.now());
  const root = useRef(null);
  const input = useRef(null);
  const active = !st.done && st.questions.length > 0;
  useSessionMode(active);

  const { questions, at, answers, marks } = st;
  const q = questions[at];
  const answered = Object.keys(marks).length;
  const qk = q && keyOf(q), home_ = q?.topic ? exam.topics.find((t) => t.id === q.topic) : topic;
  const checked = Boolean(q) && qk in marks;
  const last = at === questions.length - 1;
  const home = drill?.home ?? practicePath(exam.id, topic.id);

  useLayoutEffect(() => { draft = active && answered ? st : draft?.key === key ? null : draft; }, [st, active]);

  const check = (value, confidence = 0) => {
    if (!q || checked) return;
    const right = isRight(q.item, value);
    setAsking(false);
    setSt((s) => ({ ...s, answers: { ...s.answers, [qk]: value }, marks: { ...s.marks, [qk]: right }, sure: { ...s.sure, [qk]: confidence } }));
    updateTheory((t) => saveAnswer(t, exam.id, home_.id, q.id, right));
    if (q.item.sk) recordAnswer(exam.id, { q, topic: home_.id, value, right, confidence, hint, seconds: (Date.now() - shown.current) / 1000, mode: drill?.mode ?? MODE[run] ?? 'p', bySkill: Boolean(drill?.bySkill) });
  };
  const asks = Boolean(q?.item.sk) && asksConfidence();
  const change = (value) => {
    if (needsSubmit(q.item)) { setAsking(false); setSt((s) => ({ ...s, value })); }
    else if (asks) { setAsking(true); setSt((s) => ({ ...s, value })); }
    else check(value);
  };
  const submit = () => {
    if (!isAnswered(q.item, st.value)) return;
    if (asks && !asking) { setAsking(true); document.activeElement?.blur?.(); } else check(st.value);
  };
  // The result of a set counts only when every question has been answered; one answer is not yet «сделано сегодня».
  const finish = () => {
    const whole = answered >= 5 || answered === questions.length;
    if (answered) recordActivity(Math.min(Date.now() - started.current, answered * 90_000), { goal: answered >= 5, kind: whole ? 'exam' : null, skill: 'exam', amount: answered });
    if (run.startsWith('set:') && answered === questions.length) {
      const ok = Object.values(marks).filter(Boolean).length;
      updateTheory((t) => saveSet(t, exam.id, topic.id, run.slice(4), ok, questions.length));
    }
    setSt((s) => ({ ...s, done: true }));
  };
  const next = () => {
    if (!checked) return;
    if (last) { finish(); return; }
    setHint(false);
    setAsking(false);
    setSt((s) => ({ ...s, at: s.at + 1, value: undefined }));
  };
  const close = () => { if (answered) setLeaving(true); else navigate(home, { replace: true }); };

  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => (active ? registerCloseRequest(() => closeRef.current()) : undefined), [active]);

  const keys = { Escape: close };
  if (checked) keys.Enter = { handler: next, allowInInput: true };
  else if (asking) {
    // The digits now mean confidence; Enter shows the key without it.
    for (let i = 1; i <= 5; i++) keys[String(i)] = () => check(st.value, i);
    keys.Enter = { handler: () => check(st.value), allowInInput: false };
  } else if (q && !needsSubmit(q.item)) {
    (q.item.options ?? q.item.parts).forEach((_, i) => { keys[String(i + 1)] = () => change(i); });
  }
  useHotkeys(keys, { enabled: active && !leaving });

  // A new question takes the focus (screen readers read it); after an answer «Дальше» does.
  useEffect(() => {
    if (!active) return;
    if (checked) {
      root.current?.querySelector('[data-next]')?.focus({ preventScroll: true });
      root.current?.querySelector('.exm-fb')?.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    shown.current = Date.now();
    window.scrollTo?.(0, 0);
    const typing = q.item.type === 'write' && window.matchMedia?.('(hover: hover)').matches;
    (typing ? input.current : root.current?.querySelector('[data-question]'))?.focus({ preventScroll: true });
  }, [at, checked, active]);

  if (!questions.length) {
    return (
      <EmptyState
        icon={Target}
        title={{ mistakes: 'Ошибок не осталось', again: 'Всё проверено' }[run] ?? 'Такого набора нет'}
        text={{
          mistakes: 'Все прошлые ошибки по этой теме исправлены.',
          again: 'Исправленные ошибки вернутся на проверку через несколько дней.',
        }[run] ?? 'Возможно, ссылка устарела. Выбери набор из списка.'}
        action={<Button href={href(home)}>К наборам</Button>}
      />
    );
  }

  if (st.done && drill) return <drill.Summary st={st} keyOf={keyOf} onRestart={onRestart} />;
  if (st.done) return <Summary exam={exam} topic={topic} run={run} st={st} onRestart={onRestart} />;

  return (
    <div class="session exm-run" ref={root}>
      <SessionBar done={answered} total={questions.length} onClose={close} closeLabel="Закончить набор" label="Прогресс набора" />
      <Beside q={q} gloss open={textOpen} onToggle={setTextOpen} reveal={questions.every((x) => x.passageKey !== q.passageKey || keyOf(x) in marks)}>
        <div class="exm-head" tabIndex={-1} data-question="">
          <h1 class="exm-head__title">Вопрос {at + 1}<span class="visually-hidden"> из {questions.length}</span></h1>
          {drill && <Chip size="s">{home_?.tasks}</Chip>}
          {LEVELS[q.item.level] && <Chip size="s"><span class="visually-hidden">Уровень: </span>{LEVELS[q.item.level]}</Chip>}
        </div>
        <Question
          key={qk}
          q={q}
          value={checked ? answers[qk] : st.value}
          onChange={change}
          onSubmit={submit}
          checked={checked}
          right={marks[qk]}
          inputRef={input}
        />
        {asking && !checked && <Confidence onPick={(i) => check(st.value, i)} />}
        <div aria-live="polite">
          {hint && !checked && <p class="exm-hint"><Lightbulb aria-hidden="true" /> <Txt text={q.item.hint} /></p>}
          {checked && <Feedback item={q.item} value={answers[qk]} right={marks[qk]} />}
        </div>
        {checked && q.item.sk && <>
          {marks[qk] && st.sure?.[qk] ? null : <SelfMark key={`m:${qk}`} exam={exam.id} topic={home_.id} id={q.id} right={marks[qk]} />}
          <Explain key={`e:${qk}`} exam={exam} topic={home_} q={q} value={answers[qk]} right={marks[qk]} train={false} />
        </>}
        {checked && (
          <div class="exm-links">
            <a href={href(`/exams/${exam.id}/${home_.id}`)}>Теория к заданию</a>
            <Report exam={{ exam: exam.id, ...bankPlace(home_.id, q.id), version: q.item.v }} target={`Экзамен · ${exam.id}/${home_.id} · ${q.id} · ${q.item.q || q.item.parts?.join(' ')}`} />
          </div>
        )}
      </Beside>
      <div class="session__actions exm-actions">
        {checked
          ? <Button size="l" data-next="" iconRight={ArrowRight} onClick={next}>{last ? 'Показать итог' : 'Дальше'}</Button>
          : (
            <>
              {(needsSubmit(q.item) || asking) && <Button size="l" icon={Check} disabled={!isAnswered(q.item, st.value)} onClick={() => (asking ? check(st.value) : submit())}>{asking ? 'Без оценки' : isOpen(q.item) ? 'Готово' : 'Проверить'}</Button>}
              {q.item.hint && !hint && <Button variant="secondary" size="l" icon={Lightbulb} onClick={() => setHint(true)}>Подсказка</Button>}
              {needsSubmit(q.item) && <Button variant="ghost" size="l" onClick={() => check('')}>{isOpen(q.item) ? 'Пропустить' : 'Не знаю'}</Button>}
            </>
          )}
      </div>
      <ConfirmDialog
        open={leaving}
        onClose={() => setLeaving(false)}
        onConfirm={() => { setLeaving(false); finish(); }}
        title="Закончить раньше?"
        text={`Отвечено ${answered} из ${questions.length}. Ошибки уже сохранены${run.startsWith('set:') ? ', а результат набора запишется, только если дойти до конца' : ''}.`}
        confirmLabel="Закончить"
        cancelLabel="Продолжить"
      />
    </div>
  );
}

/** What stands under every answer of a review: the learner's mark and the long explanation. */
export const moreOf = (exam, topicOf, idOf = (q) => q.id) => (q, value, right) => q.item.sk && <>
  {isAnswered(q.item, value) && <SelfMark exam={exam.id} topic={topicOf(q)?.id ?? q.topic} id={idOf(q)} right={right} />}
  <Explain exam={exam} topic={topicOf(q)} q={q} value={value} right={right} />
</>;

function Summary({ exam, topic, run, st, onRestart }) {
  const seen = useMemo(() => st.questions.filter((q) => q.id in st.marks), [st]);
  const wrong = seen.filter((q) => !st.marks[q.id]);
  const ok = seen.length - wrong.length;
  const left = mistakeQuestions(allSets(topic), mistakes(theory.value, exam.id, topic.id)).length;
  // These two runs empty their own list, so they can be repeated only while something is left in it.
  const more = { mistakes: left, again: mistakeQuestions(allSets(topic), rechecks(theory.value, exam.id, topic.id)).length }[run] ?? 1;
  const set = topic.sets.find((s) => `set:${s.id}` === run);
  const same = set ? (set.exam ? examSets : ownSets)(topic.sets) : [];
  const following = set ? same[same.indexOf(set) + 1] : null; // exam sets go on with exam sets
  const best = set ? setResult(theory.value, exam.id, topic.id, set.id)?.best : null;
  const title = useRef(null);
  useEffect(() => { window.scrollTo?.(0, 0); title.current?.focus({ preventScroll: true }); }, []);
  return (
    <div class="exm-summary">
      <Card padding="l">
        <h1 class="exm-summary__title" ref={title} tabIndex={-1}>Верно {ok} из {seen.length}</h1>
        <Txt as="p" class="muted" text={runTitle(topic, run)} gloss={false} />
        <ProgressBar value={ok} max={Math.max(1, seen.length)} tone="good" label="Верных ответов" valueText={`${ok} из ${seen.length}`} />
        {seen.length < st.questions.length && <p class="muted">Набор не закончен: отвечено {seen.length} из {st.questions.length}.</p>}
        {best != null && <p class="muted">Лучший результат набора: {best}%{seen.length === st.questions.length ? `, сейчас ${percent(ok, seen.length)}%` : ''}.</p>}
        <div class="exm-buttons">
          {following && <Button href={href(practicePath(exam.id, topic.id, `set:${following.id}`))} iconRight={ArrowRight}>Следующий набор</Button>}
          {left > 0 && run !== 'mistakes' && <Button variant={following ? 'secondary' : 'primary'} icon={Target} href={href(practicePath(exam.id, topic.id, 'mistakes'))}>Мои ошибки ({left})</Button>}
          {more > 0 && <Button variant="secondary" icon={RotateCcw} onClick={onRestart}>{run === 'mix' || run === 'exam' ? 'Ещё вопросы' : 'Ещё раз'}</Button>}
          <Button variant="ghost" href={href(practicePath(exam.id, topic.id))}>К наборам</Button>
        </div>
      </Card>
      {wrong.length > 0 && (
        <section class="section" aria-labelledby="exm-wrong-h">
          <h2 id="exm-wrong-h" class="section__title">{countLabel(wrong.length, MISTAKES)}</h2>
          <ReviewList questions={wrong} answers={st.answers} marks={st.marks} source={`${exam.id}/${topic.id}`} more={moreOf(exam, () => topic)} label={(q) => `Вопрос ${st.questions.indexOf(q) + 1}`} />
        </section>
      )}
    </div>
  );
}
