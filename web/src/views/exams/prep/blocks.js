// Words and addresses of the blocks of a day: for the plan, the calendar and «Сегодня».
import { countLabel } from '../../../lib/labels.js';
import { RANDOM, hasVariant } from '../model.js';
import { skillTitle } from './skills.js';

const TASKS = ['задание', 'задания', 'заданий'];
/** The variant to take next: one never taken, then a random one. */
export const nextVariant = (exam, tries) => (exam.tests ?? []).find((t) => !tries.some((a) => a.test === t.id)) ?? (hasVariant(exam) ? RANDOM : exam.tests?.[0]);

export function blockView(exam, b, tries = []) {
  const topic = exam.topics.find((t) => t.id === b.topic), train = (q) => `/exams/${exam.id}/train?${q}`, n = countLabel(b.n, TASKS);
  return {
    due: () => ({ title: 'Повторить ошибки', text: `${n} на те же правила`, to: train(`mode=due&n=${b.n}`) }),
    weak: () => ({ title: 'Слабые темы', text: `${b.skills.map(skillTitle).join(', ')}: ${n}`, to: train(`mode=weak&skills=${b.skills.join()}&n=${b.n}`) }),
    topic: () => ({ title: `Задания ${topic?.tasks}`, text: `${topic?.title}: ${n}`, to: train(`mode=topic&topic=${b.topic}&n=${b.n}`) }),
    words: () => ({ title: 'Слова экзамена', text: 'Учить и повторять в карточках', to: `/exams/${exam.id}/words` }),
    diag: () => ({ title: 'Диагностика', text: `${n}: план станет точнее`, to: train('mode=diag&kind=quick') }),
    test: () => { const t = nextVariant(exam, tries); return { title: 'Полный вариант', text: `${t?.title ?? ''}, как на экзамене`, to: `/exams/${exam.id}/test/${t?.id}` }; },
  }[b.kind]();
}
export const SHORT = { due: 'Ошибки', weak: 'Слабые темы', topic: 'Задания', words: 'Слова', diag: 'Диагностика', test: 'Полный вариант' };
