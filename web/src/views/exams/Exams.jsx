// «/exams»: exams to prepare for, with progress. Everything comes from the exams index of the data build.
import { useState } from 'preact/hooks';
import { ClipboardCheck, GraduationCap } from 'lucide-preact';
import { Card, EmptyState, ErrorState, ProgressBar, Skeleton } from '../../components/index.js';
import { href } from '../../lib/router.js';
import { theory } from '../../lib/store.js';
import { scoreText } from './model.js';
import { examSummary } from './progress.js';
import { Txt, useExam } from './parts.jsx';

function ExamCard({ exam }) {
  const s = examSummary(theory.value, exam);
  return (
    <Card href={href(`/exams/${exam.id}`)} class="exm-card" padding="l">
      <h2 class="exm-card__title">{exam.title}</h2>
      {exam.subtitle && <Txt as="p" class="exm-card__sub" text={exam.subtitle} gloss={false} />}
      <Txt as="p" text={exam.summary} gloss={false} />
      {s.sets > 0 && (
        <div class="exm-card__progress">
          <ProgressBar value={s.done} max={s.sets} label={`${exam.title}: пройдено наборов`} valueText={`${s.done} из ${s.sets}`} />
          <p class="muted">Наборы: {s.done} из {s.sets}. Темы: {s.started ? `начато ${s.started} из ${s.topics}` : s.topics}.</p>
        </div>
      )}
      <p class="exm-card__test">
        <ClipboardCheck aria-hidden="true" />
        {s.best ? <span>Лучший тест: {scoreText(s.best)}</span> : exam.tests.length
          ? <span>Полных тестов: {exam.tests.length}</span>
          : <span>Тренировки по темам · Заданий: {exam.topics.reduce((n, t) => n + t.items, 0)}</span>}
      </p>
    </Card>
  );
}

export default function Exams() {
  const [filter, choose] = useState('');
  const { exams, loading, slow, error, reload } = useExam(null);
  const shown = (exams ?? []).filter(e=> !filter || (filter==='full' ? e.tests.length : !e.tests.length));
  return (
    <div class="page exm-page">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Экзамены</h1>
          <p class="page-head__lead">Разбор каждого задания, тренировка по темам и полные тесты на время.</p>
        </div>
      </header>
      {loading && slow && <div aria-busy="true"><Skeleton height={160} /></div>}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!loading && !error && !exams.length && (
        <EmptyState icon={GraduationCap} title="Экзамены ещё не загружены" text="Материалы появятся здесь, как только обновятся данные сайта. Загляни позже." />
      )}
      {exams.length > 0 && (
        <>
          <div class="row" role="group" aria-label="Формат подготовки">
            {[['','Все'],['full','С пробниками'],['topics','Только темы']].map(([value,label])=>
              <button type="button" class="exam-filter" key={value} aria-pressed={filter===value} onClick={()=>choose(value)}>{label}</button>)}
          </div>
          {filter && !shown.length && <p>Пока нет материалов этого формата.</p>}
          <div class="exm-cards">{shown.map((e) => <ExamCard key={e.id} exam={e} />)}</div>
          <p class="muted exm-more">Тематические задания помогают отработать отдельные навыки. Для тренировки на время выбери «С пробниками».</p>
        </>
      )}
    </div>
  );
}
