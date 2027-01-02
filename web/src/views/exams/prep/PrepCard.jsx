// The way into the preparation from the page of the exam: today's blocks and the pages.
import { useMemo } from 'preact/hooks';
import { ArrowRight } from 'lucide-preact';
import { Button, Card } from '../../../components/index.js';
import { dayKey, daysBetween } from '../../../lib/date.js';
import { DAY_FORMS, countLabel } from '../../../lib/labels.js';
import { href } from '../../../lib/router.js';
import { Blocks } from './Plan.jsx';
import { defaultPlan, todayPlan } from './plan.js';
import { PrepNav, trainHref } from './shared.jsx';
import { attemptList, events, examDate, savedPlan } from './state.js';
import { wordsToday } from './words.js';

export function PrepCard({ exam }) {
  const plan = savedPlan(exam.id), list = events(exam.id), date = examDate(exam.id), today = dayKey(), words = wordsToday(today), left = date ? daysBetween(today, date) : null;
  const day = useMemo(() => todayPlan(exam, plan ?? defaultPlan(), list, { date, today, words }), [exam, plan, list, date, today, words]);
  const fresh = !plan && !list.length;
  return (
    <>
      <PrepNav exam={exam} page={null} />
      <Card class="prep-card" padding="l">
        <h2>{fresh ? 'Начни с диагностики' : 'План на сегодня'}</h2>
        {fresh ? <p>Двадцать два задания покажут, с чего начать. По ответам соберутся план, карта навыков и список ошибок.</p>
          : left > 0 ? <p class="muted">До экзамена {countLabel(left, DAY_FORMS)}.</p> : null}
        {!fresh && (day && !day.rest ? <Blocks exam={exam} blocks={day.blocks} tries={attemptList(exam.id)} /> : <p>Сегодня выходной.</p>)}
        <div class="exm-buttons">{fresh && <Button size="l" href={trainHref(exam, { mode: 'diag', kind: 'quick' })}>Начать</Button>}<Button variant={fresh ? 'secondary' : 'ghost'} iconRight={ArrowRight} href={href(`/exams/${exam.id}/plan`)}>{fresh ? 'Сразу к плану' : 'Весь план'}</Button></div>
      </Card>
    </>
  );
}
