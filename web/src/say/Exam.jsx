// The exam part of the day on the home page of «Wordroom 2.0»: the same blocks and steps as on «Сегодня» (today/RouteCard.jsx).
import { useMemo } from 'preact/hooks';
import { ArrowUpRight, Check } from 'lucide-preact';
import { getExamsIndex } from '../lib/data.js';
import { daysBetween } from '../lib/date.js';
import { useAsync } from '../lib/hooks.js';
import { DAY_FORMS, countLabel } from '../lib/labels.js';
import { href } from '../lib/router.js';
import { settings, theory } from '../lib/store.js';
import { stepView } from '../views/exams/ExamPlan.jsx';
import { blockView } from '../views/exams/prep/blocks.js';
import { todayPlan } from '../views/exams/prep/plan.js';
import { hasPrep } from '../views/exams/prep/shared.jsx';
import { attemptList, events, savedPlan } from '../views/exams/prep/state.js';
import { wordsToday } from '../views/exams/prep/words.js';
import { examStep } from '../views/exams/progress.js';
import { stripMarkup } from '../views/grammar/model.js';

export default function Exam({ today }) {
  const id = settings.value.exam?.id;
  const exams = useAsync(() => (id ? getExamsIndex().catch(() => null) : null), [id]);
  const exam = exams.data?.exams?.find(e => e.id === id);
  return exam ? <Day exam={exam} date={settings.value.exam.date} today={today}/> : null;
}

function Day({ exam, date, today }) {
  const plan = savedPlan(exam.id), answers = events(exam.id), words = wordsToday(today);
  const day = useMemo(() => plan && todayPlan(exam, plan, answers, { date, today, words }), [exam, plan, answers, date, today, words]);
  // The words of the exam are in the lesson of the day, above.
  const blocks = day?.blocks.filter(b => b.kind !== 'words') ?? [];
  const step = !plan && exam.topics.length > 0 ? stepView(exam, examStep(theory.value, exam)) : null;
  const rows = step ? [{ id: 'step', ...step, title: stripMarkup(step.title) }]
    : blocks.map(b => ({ id: b.id, ...blockView(exam, b, attemptList(exam.id)), state: b.state,
      left: b.state === 'done' ? 'готово' : b.state === 'part' ? `${b.done} из ${b.n}` : `${b.minutes} мин` }));
  const left = date ? daysBetween(today, date) : 0;
  const page = `/exams/${exam.id}${hasPrep(exam) ? '/plan' : ''}`;
  return <section class="sb-exam" aria-labelledby="sb-exam-title">
    <div class="sb-exam-head">
      <h2 id="sb-exam-title">{exam.short ?? exam.title}</h2>
      <small>{left > 0 ? `До экзамена ${countLabel(left, DAY_FORMS)}` : 'Подготовка на сегодня'}</small>
    </div>
    {rows.length > 0 ? <ul role="list">{rows.map(row => <li key={row.id}>
      <a href={href(row.to)} class={row.state === 'done' ? 'is-done' : undefined}>
        {row.state === 'done' && <Check size={17} aria-hidden="true"/>}
        <span><b>{row.title}</b><small>{row.text}</small></span>
        {row.left && <i>{row.left}</i>}
      </a>
    </li>)}</ul> : <p>{plan ? 'Сегодня по экзамену отдых' : 'Задания появятся позже'}</p>}
    <a class="sb-glass" href={href(page)}>{plan ? 'Весь план' : hasPrep(exam) ? 'Составить план' : 'К экзамену'}<ArrowUpRight aria-hidden="true"/></a>
  </section>;
}
