// «Встречается на экзамене»: links from a grammar lesson to the exam tasks that need it.
import { getExamsIndex } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { href } from '../../lib/router.js';
import { taskLabel } from './model.js';
import './exam-links.css';

export function ExamLinks({ lesson }) {
  const { data } = useAsync(() => getExamsIndex().catch(() => null), []);
  const exams = (data?.exams ?? [])
    .map((e) => ({ ...e, topics: e.topics.filter((t) => t.grammar?.includes(lesson)) }))
    .filter((e) => e.topics.length);
  if (!exams.length) return null;
  return (
    <div class="exm-from">
      <p class="exm-from__title">Встречается на экзамене</p>
      {exams.map((e) => (
        <p key={e.id} class="exm-from__row">
          <span>{e.title}:</span>
          {e.topics.map((t) => <a key={t.id} href={href(`/exams/${e.id}/${t.id}`)} title={t.title}>{taskLabel(t)}</a>)}
        </p>
      ))}
    </div>
  );
}
