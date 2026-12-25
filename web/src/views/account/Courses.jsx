// «Грамматика и экзамены»: lessons read and exam sets done. Used in the profile and in the statistics.
import { Card, ProgressBar } from '../../components/index.js';
import { getExamsIndex, getLessonsIndex } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { formatNumber, plural } from '../../lib/labels.js';
import { theory } from '../../lib/store.js';
import { examSummary } from '../exams/progress.js';
import { overallProgress } from '../grammar/model.js';
import './cabinet.css';

function CourseRow({ label, done, total, unit, href, note }) {
  return (
    <li class="cab-course">
      <div class="cab-card__head">
        <a href={href}>{label}</a>
        <span class="muted tabular">{formatNumber(done)} из {formatNumber(total)} {plural(total, unit)}</span>
      </div>
      <ProgressBar value={done} max={total} label={label} valueText={`${done} из ${total}`} />
      {note && <p class="muted">{note}</p>}
    </li>
  );
}

/** `started`: only what the learner has begun (nothing at all when nothing is). */
export function Courses({ started = false }) {
  const index = useAsync(() => Promise.all([getLessonsIndex().catch(() => null), getExamsIndex().catch(() => null)]), []);
  const [lessons, exams] = index.data ?? [];
  const th = theory.value;
  let grammar = lessons?.grammar?.length ? overallProgress(th, lessons.grammar) : null;
  let rows = (exams?.exams ?? []).map((exam) => ({ exam, sum: examSummary(th, exam) })).filter((r) => r.sum.sets > 0);
  if (started) {
    if (!grammar?.read) grammar = null;
    rows = rows.filter((r) => r.sum.done || r.sum.best);
  }
  if (!grammar && !rows.length) return null;
  return (
    <Card padding="l" class="cab-card">
      <h2 class="cab-card__title">Грамматика и экзамены</h2>
      <ul class="cab-courses">
        {grammar && <CourseRow label="Грамматика" href="#/grammar" done={grammar.read} total={grammar.lessons} unit={['урока', 'уроков', 'уроков']} />}
        {rows.map(({ exam, sum }) => (
          <CourseRow key={exam.id} label={exam.title} href={`#/exams/${exam.id}`} done={sum.done} total={sum.sets} unit={['набора', 'наборов', 'наборов']}
            note={sum.best && `Лучший пробный тест: ${sum.best.points} из ${sum.best.max}`} />
        ))}
      </ul>
    </Card>
  );
}
