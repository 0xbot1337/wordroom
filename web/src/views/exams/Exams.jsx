// «/exams»: exams to prepare for, with progress. Everything comes from the exams index of the data build.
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
  const { exams, loading, slow, error, reload } = useExam(null);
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
          <div class="exm-cards">{exams.map((e) => <ExamCard key={e.id} exam={e} />)}</div>
          <p class="muted exm-more">Позже здесь появятся и другие экзамены.</p>
        </>
      )}
    </div>
  );
}
