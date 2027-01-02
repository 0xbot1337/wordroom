// «Мой экзамен»: which exam the learner prepares for, its date, the pace and the next step.
import { ArrowRight, CalendarDays } from 'lucide-preact';
import { Button, Card } from '../../components/index.js';
import { countLabel, plural } from '../../lib/labels.js';
import { dayKey } from '../../lib/date.js';
import { href } from '../../lib/router.js';
import { settings, theory, updateSettings } from '../../lib/store.js';
import { RANDOM, hasVariant } from './model.js';
import { examStep, pace, testResult } from './progress.js';
import { Txt } from './parts.jsx';

const DAYS = ['день', 'дня', 'дней'];
const SETS = ['набор', 'набора', 'наборов'];
const FIXED = ['ошибку', 'ошибки', 'ошибок'];
const LEFT = ['Остался', 'Осталось', 'Осталось'];

/** The full test to take next: the first one without a result, then a random variant, then the first again. */
export const nextTest = (exam) => (exam.tests ?? []).find((t) => !testResult(theory.value, exam.id, t.id).best)
  ?? (hasVariant(exam) ? RANDOM : exam.tests?.[0]);

/** Wording and address of the next step (progress.js examStep). */
export function stepView(exam, step) {
  if (step.kind === 'test' && !nextTest(exam)) {
    const topic = exam.topics.find(t => t.sets?.length);
    return {
      title: 'Повторение по темам',
      text: 'Все наборы пройдены. Вернись к первой теме и проверь, что запомнилось.',
      to: topic ? `/exams/${exam.id}/${topic.id}?view=practice` : `/exams/${exam.id}`,
      action: 'Повторить',
    };
  }
  const practice = (run = '') => `/exams/${exam.id}/${step.topic?.id}?view=practice${run}`;
  const name = step.topic ? `${step.topic.tasks}: ${step.topic.title}` : '';
  return {
    mistakes: () => ({ title: name, text: `Разбери ошибки: ${step.n}`, to: practice('&run=mistakes'), action: 'Разобрать' }),
    again: () => ({ title: name, text: `Проверь себя ещё раз: ${countLabel(step.n, FIXED)} ты уже исправляешь верно`, to: practice('&run=again'), action: 'Проверить' }),
    topic: () => ({ title: name, text: 'Новое задание: теория, потом практика', to: `/exams/${exam.id}/${step.topic.id}`, action: 'Открыть' }),
    weak: () => ({ title: name, text: `Пока верно ${step.average}%. Реши ещё один набор`, to: practice(), action: 'Решать' }),
    practice: () => ({ title: name, text: `Наборов пройдено: ${step.done} из ${step.sets}`, to: practice(), action: 'Решать' }),
    test: () => ({ title: 'Пробный тест', text: 'Проверь, как всё складывается вместе и по времени', to: nextTest(exam) ? `/exams/${exam.id}/test/${nextTest(exam).id}` : `/exams/${exam.id}`, action: 'Открыть тест' }),
  }[step.kind]();
}

export function ExamPlan({ exam }) {
  const mine = settings.value.exam?.id === exam.id ? settings.value.exam : null;
  if (!mine) {
    return (
      <Card class="exm-plan" padding="l">
        <div>
          <h2 class="exm-plan__title"><CalendarDays aria-hidden="true" /> Готовишься к этому экзамену?</h2>
          <p class="muted">Подскажем следующий шаг здесь и на странице «Сегодня», а по дате посчитаем темп.</p>
        </div>
        <Button variant="secondary" onClick={() => updateSettings({ exam: { id: exam.id, date: null } })}>Да, это мой экзамен</Button>
      </Card>
    );
  }
  const today = dayKey();
  const p = pace(theory.value, exam, mine.date, today);
  const step = stepView(exam, examStep(theory.value, exam));
  const setDate = (e) => updateSettings({ exam: { id: exam.id, date: e.currentTarget.value || null } });
  return (
    <Card class="exm-plan exm-plan--on" padding="l">
      <div class="exm-plan__next">
        <h2 class="exm-plan__title">Следующий шаг</h2>
        <Txt as="p" text={step.title} gloss={false} />
        <p class="muted">{step.text}.</p>
      </div>
      <Button size="l" iconRight={ArrowRight} href={href(step.to)}>{step.action}</Button>
      <div class="exm-plan__date">
        <label class="field">
          <span class="field__label">Дата экзамена</span>
          <input class="input" type="date" min={today} value={mine.date ?? ''} onChange={setDate} />
        </label>
        <p class="muted" role="status">
          {p.days == null ? 'Укажи дату, и мы посчитаем темп.'
            : p.days < 0 ? 'Эта дата уже прошла. Поставь новую, если сдаёшь ещё раз.'
              : p.days === 0 ? 'Экзамен сегодня. Удачи!'
                : `До экзамена ${countLabel(p.days, DAYS)}. ${p.left ? `${plural(p.left, LEFT)} ${countLabel(p.left, SETS)}: решай примерно по ${p.perWeek} в неделю.` : 'Все наборы пройдены: решай пробные тесты.'}`}
        </p>
        <button type="button" class="link-btn" onClick={() => updateSettings({ exam: null })}>Больше не готовлюсь</button>
      </div>
    </Card>
  );
}
