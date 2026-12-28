// «Сегодня»: everything besides the word lesson in one list — grammar, the exam, practice by goal.
import { BookOpenCheck, Check, GraduationCap, MessagesSquare } from 'lucide-preact';
import { Button, Card, Skeleton } from '../../components/index.js';
import { dayKey } from '../../lib/date.js';
import { getExamsIndex, getLessonsIndex } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { href } from '../../lib/router.js';
import { daily, settings, theory } from '../../lib/store.js';
import { dueSteps, levelTotals, nextStep } from '../grammar/route-model.js';
import { stripMarkup } from '../grammar/model.js';
import { examStep } from '../exams/progress.js';
import { stepView } from '../exams/ExamPlan.jsx';

/** Grammar row: the first step of the route, the next one, or a check of what was learned. */
export function grammarStep(index, route, today) {
  const steps = index?.route;
  if (!steps?.length) return null;
  if (!route?.level) return { title: 'Грамматика по шагам', text: 'Короткие шаги по 10 минут от A1 до C2. Маршрут сам найдёт, с чего начать', to: '/grammar/route', action: 'Начать маршрут' };
  const step = nextStep(steps, route);
  const due = dueSteps(steps, route, today).length;
  if (!step && !due) return null;
  const level = levelTotals(steps, route, today).find((l) => l.level === (step ?? steps.at(-1)).level);
  return {
    title: step ? step.title : 'Проверка пройденного',
    text: `Грамматика, уровень ${level.level}: ${level.done + level.assumed} из ${level.total}${due ? '. Сначала короткое повторение' : ''}`,
    to: '/grammar/route/go', action: 'Шаг на сегодня',
  };
}

function Row({ icon: Icon, title, text, to, action, done }) {
  return (
    <li class="today-next__row">
      <span class="today-next__icon" aria-hidden="true">{done ? <Check /> : <Icon />}</span>
      <div class="today-next__text">
        <p class="today-next__title">{title}</p>
        <p class="muted">{done ? 'Сегодня уже сделано. Можно продолжить.' : `${text}.`}</p>
      </div>
      <Button variant="secondary" href={href(to)}>{action}</Button>
    </li>
  );
}

/** `practice`: { text } of «Практика по цели», or null (switched off, or the first visit). */
export function NextSteps({ practice }) {
  const { data: lessons, loading } = useAsync(() => getLessonsIndex().catch(() => null), []);
  const mine = settings.value.exam;
  const { data: exams } = useAsync(() => (mine?.id ? getExamsIndex().catch(() => null) : null), [mine?.id]);
  const today = dayKey();
  const d = daily.value.date === today ? daily.value : {};
  const grammar = grammarStep(lessons, theory.value.route, today);
  const exam = exams?.exams?.find((e) => e.id === mine?.id);
  const step = exam && stepView(exam, examStep(theory.value, exam));
  if (loading) return <Card class="today-next" padding="l"><Skeleton lines={2} label="Загружаем шаги на сегодня…" /></Card>;
  if (!grammar && !step && !practice) return null;
  return (
    <Card class="today-next" padding="l" aria-labelledby="today-next-title">
      <h2 id="today-next-title">После слов</h2>
      <ul role="list">
        {grammar && <Row icon={BookOpenCheck} {...grammar} done={d.grammar > 0} />}
        {step && <Row icon={GraduationCap} {...step} title={stripMarkup(step.title)} text={`${exam.short ?? exam.title}. ${step.text}`} done={d.exam > 0} />}
        {practice && <Row icon={MessagesSquare} title="Практика по цели" text={practice.text} to="/path" action="Открыть" done={practice.done} />}
      </ul>
      <p class="muted">Ошибки, слабые слова и память: <a href="#/coach">раздел «Мои ошибки»</a>.</p>
    </Card>
  );
}
