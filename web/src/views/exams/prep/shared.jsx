// Pieces shared by the pages of the preparation: navigation, the page frame, files of the topics, states of a skill.
import { useEffect, useMemo, useRef } from 'preact/hooks';
import { Check, CircleDashed, CircleHelp, TrendingDown, Waves } from 'lucide-preact';
import { cx } from '../../../components/index.js';
import { getLessonFile } from '../../../lib/data.js';
import { useAsync } from '../../../lib/hooks.js';
import { href } from '../../../lib/router.js';
import { pageTitle } from '../../../lib/ui.js';
import { Back, pageState, useExam } from '../parts.jsx';
import { STATES } from './mastery.js';
import { poolOf } from './pick.js';
import { inSkill } from './skills.js';
import '../../grammar/grammar.css';
import '../exams.css';
import './prep.css';

/** An exam whose tasks are marked with skills has the whole preparation; the others keep the old notebook. */
export const hasPrep = (exam) => Boolean(exam?.topics?.some((t) => t.sk));
const PAGES = [['plan', 'План'], ['map', 'Карта готовности'], ['errors', 'Мои ошибки'], ['train', 'Тренировка'], ['words', 'Слова'], ['tries', 'Мои варианты']];

export function PrepNav({ exam, page }) {
  const nav = useRef(null);
  // On a phone the row is wider than the screen: the open page must be seen in it.
  useEffect(() => { const a = nav.current?.querySelector('[aria-current]'); if (a) nav.current.scrollLeft = a.offsetLeft - nav.current.offsetLeft - 16; }, [page]);
  return (
    <nav ref={nav} class="prep-nav" aria-label="Подготовка к экзамену">
      {PAGES.map(([id, title]) => <a key={id} href={href(`/exams/${exam.id}/${id}`)} aria-current={id === page ? 'page' : undefined}>{title}</a>)}
    </nav>
  );
}

/** Frame of a page: loading, errors, title, navigation. children(exam) is drawn when the exam is known. */
export function PrepPage({ id, page, title, lead, children }) {
  const idx = useExam(id), { exam } = idx;
  useEffect(() => { pageTitle.value = title; return () => { if (pageTitle.peek() === title) pageTitle.value = null; }; }, [title]);
  const back = <Back to={`/exams/${id}`}>{exam?.title ?? 'К экзамену'}</Back>;
  const state = pageState({ back, idx, found: hasPrep(exam), title: 'Здесь пока нет подготовки', text: 'План и карта работают для экзаменов, где каждое задание размечено по навыкам.', to: exam ? `/exams/${id}` : '/exams', action: 'К экзамену' });
  if (state) return state;
  return (
    <div class="page page--wide exm-page">
      {back}
      <PrepNav exam={exam} page={page} />
      <header class="gl-head"><h1 class="gl-head__title">{title}</h1>{lead && <p class="gl-head__sub">{lead}</p>}</header>
      {children(exam)}
    </div>
  );
}

/** Training tasks of the topics: { pool, loading, error, reload }. */
export function usePool(exam, topics) {
  const files = exam.topics.filter((t) => topics.includes(t.id)).map((t) => t.file);
  const r = useAsync(() => Promise.all(files.map(getLessonFile)), [files.join()]);
  const pool = useMemo(() => (r.data ? poolOf(r.data) : null), [r.data]);
  return { ...r, pool };
}
/** Topics in which a skill is met, by the counts of the index. */
export const topicsWith = (exam, skills) => exam.topics.filter((t) => Object.keys(t.sk ?? {}).some((id) => skills.some((s) => inSkill(id, s)))).map((t) => t.id);

const ICON = { none: CircleDashed, unsure: CircleHelp, weak: TrendingDown, mid: Waves, strong: Check };
export function StateMark({ state }) {
  const Icon = ICON[state];
  return <span class={cx('prep-state', `is-${state}`)}><Icon aria-hidden="true" /> {STATES[state].title}</span>;
}
/** Range of what is likely with the middle; the words beside it say the same. */
export function Meter({ s }) {
  const known = s && s.state !== 'none';
  return <span class={cx('prep-cell__meter', `is-${s?.state ?? 'none'}`)} aria-hidden="true">{known && <><i style={{ left: `${s.lo * 100}%`, width: `${Math.max(3, (s.hi - s.lo) * 100)}%` }} /><b style={{ left: `calc(${s.mean * 100}% - 1px)` }} /></>}</span>;
}
export const pct = (x) => `${Math.round(x * 100)}%`;
/** «60–80%»: never a single number for a skill. */
export const rangeText = (s) => (!s || s.state === 'none' ? 'данных мало' : `${Math.round(s.lo * 20) * 5}–${Math.round(s.hi * 20) * 5}%`);
export const trainHref = (exam, params) => href(`/exams/${exam.id}/train?${new URLSearchParams(params)}`);
