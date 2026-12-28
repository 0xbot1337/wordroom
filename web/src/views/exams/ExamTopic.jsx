// «/exams/:exam/:topic»: one task of an exam. Two modes: the theory (contents by kind, links to the grammar
// lessons) and the practice (?view=practice, with &set=<id>, &run=mix or &run=mistakes for a run).
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { BookText, ChevronRight, Dumbbell, ListTree } from 'lucide-preact';
import { Button, Skeleton, TabPanel, Tabs, cx } from '../../components/index.js';
import { getLessonFile, getLessonsIndex } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { href } from '../../lib/router.js';
import { theory } from '../../lib/store.js';
import { pageTitle } from '../../lib/ui.js';
import { Blocks } from '../grammar/blocks.jsx';
import { sectionDomId, stripMarkup } from '../grammar/model.js';
import { scrollToSection, useActiveSection } from '../grammar/toc.jsx';
import { groupTheory, taskName, testSets } from './model.js';
import { mistakes, rechecks, testOf } from './progress.js';
import { Back, Txt, pageState, useExam } from './parts.jsx';
import { PracticeHome, PracticeRun, practicePath, runOf } from './Practice.jsx';

/** Contents grouped by kind; same look as the contents of a grammar lesson. */
function Contents({ groups, active, onPick }) {
  const root = useRef(null);
  // A long list scrolls on its own: keep the current section in sight, without moving the page.
  useEffect(() => {
    const box = root.current?.closest('.gl-aside');
    const link = root.current?.querySelector('.is-active');
    if (!box || !link) return;
    const a = link.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (a.top < b.top || a.bottom > b.bottom) box.scrollTop += a.top - b.top - b.height / 3;
  }, [active]);
  return (
    <nav class="gl-toc" aria-label="Содержание" ref={root}>
      <p class="gl-toc__title"><ListTree aria-hidden="true" /> Содержание</p>
      {groups.map((g) => (
        <div class="exm-toc__group" key={g.id}>
          <p class="exm-toc__kind">{g.title}</p>
          <ol class="gl-toc__list">
            {g.items.map(({ n, section }) => (
              <li key={section.id}>
                <button type="button" class={cx('gl-toc__link', active === n && 'is-active')} aria-current={active === n ? 'location' : undefined} onClick={() => onPick(n)}>
                  {stripMarkup(section.title)}
                </button>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </nav>
  );
}

/** Links to the lessons of the grammar section that explain the rules of this task in full. */
function GrammarLinks({ ids }) {
  const { data, loading } = useAsync(() => getLessonsIndex().catch(() => null), []);
  if (!ids?.length || loading) return null;
  const lessons = ids
    .map((id) => data?.grammar?.find((l) => l.id === id) ?? (data ? null : { id, title: `Урок ${parseInt(id, 10) || id}` }))
    .filter(Boolean);
  if (!lessons.length) return null;
  return (
    <section class="exm-grammar" aria-labelledby="exm-grammar-h">
      <h2 id="exm-grammar-h" class="exm-grammar__title"><BookText aria-hidden="true" /> Правила подробно в «Грамматике»</h2>
      <ul class="exm-grammar__list">
        {lessons.map((l) => (
          <li key={l.id}>
            <a class="exm-grammar__link" href={href(`/grammar/${l.id}`)}>
              <span class="exm-grammar__name">{l.title}{l.subtitle && <span class="exm-grammar__sub">{l.subtitle}</span>}</span>
              <ChevronRight aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Theory({ exam, topic, section }) {
  const groups = useMemo(() => groupTheory(topic.theory), [topic]);
  const count = groups.reduce((n, g) => n + g.items.length, 0);
  const [active, setActive] = useActiveSection(count, [topic]);
  const go = (n) => { setActive(n); scrollToSection(n); };
  useEffect(() => {
    const hit = section && groups.flatMap((g) => g.items).find((x) => x.section.id === section);
    if (hit) go(hit.n);
  }, [groups, section]);
  const small = useRef(null);
  const pick = (n) => { if (small.current) small.current.open = false; go(n); };
  const contents = <Contents groups={groups} active={active} onPick={pick} />;
  return (
    <div class="gl-layout">
      <div class="gl-main">
        <GrammarLinks ids={topic.grammar} />
        {count > 1 && <details class="gl-toc-m" ref={small}><summary>Содержание</summary>{contents}</details>}
        {groups.map((g) => (
          <section class="exm-kind" key={g.id} aria-labelledby={`exm-kind-${g.id}`}>
            <h2 class="exm-kind__title" id={`exm-kind-${g.id}`}>{g.title}</h2>
            {g.items.map(({ n, section: s }) => (
              <section class="gl-section exm-section" id={sectionDomId(n)} key={s.id} tabIndex={-1} aria-labelledby={`${sectionDomId(n)}-h`}>
                <h3 class="exm-section__title" id={`${sectionDomId(n)}-h`}><Txt text={s.title} /></h3>
                <Blocks blocks={s.blocks} />
              </section>
            ))}
          </section>
        ))}
        <footer class="gl-foot">
          <div class="gl-foot__actions">
            <Button size="l" icon={Dumbbell} href={href(practicePath(exam.id, topic.id))}>К практике</Button>
          </div>
        </footer>
      </div>
      {count > 1 && <aside class="gl-aside">{contents}</aside>}
    </div>
  );
}

export default function ExamTopic({ params = {}, query = {} }) {
  const { exam: examId, topic: topicId } = params;
  const idx = useExam(examId);
  const entry = idx.exam?.topics?.find((t) => t.id === topicId) ?? null;
  const file = useAsync(() => (entry ? getLessonFile(entry.file) : null), [entry?.file]);
  // Full tests with mistakes on this topic: their questions join «Мои ошибки». Without them the page still works.
  // The list only grows while the topic is open: a corrected mistake must not reload the files in the middle of a run.
  const seen = useRef({ key: '', ids: new Set() });
  if (seen.current.key !== `${examId}/${topicId}`) seen.current = { key: `${examId}/${topicId}`, ids: new Set() };
  for (const id of [...mistakes(theory.value, examId, topicId), ...rechecks(theory.value, examId, topicId)]) seen.current.ids.add(testOf(id));
  const failed = [...seen.current.ids]
    .map((id) => idx.exam?.tests?.find((t) => t.id === id)).filter(Boolean);
  const tested = useAsync(
    () => Promise.allSettled(failed.map((t) => getLessonFile(t.file).then((f) => ({ ...f, id: t.id })))).then((r) => r.flatMap((x) => x.value ?? [])),
    [failed.map((t) => t.id).sort().join()],
  );
  const [round, setRound] = useState(0);
  const title = entry && `${idx.exam.short ?? idx.exam.title}: ${entry.tasks}`;

  useEffect(() => {
    if (!title) return undefined;
    pageTitle.value = title;
    return () => { if (pageTitle.peek() === title) pageTitle.value = null; };
  }, [title]);

  const back = <Back to={idx.exam ? `/exams/${examId}` : '/exams'}>{idx.exam?.title ?? 'Все экзамены'}</Back>;
  const state = pageState({
    back, idx, file, found: entry, title: 'Такого задания нет', text: 'Возможно, ссылка устарела. Выбери задание на странице экзамена.',
    to: idx.exam ? `/exams/${examId}` : '/exams', action: idx.exam ? 'К экзамену' : 'К списку экзаменов',
  });
  if (state) return state;

  const { exam } = idx;
  const topic = tested.data?.length ? { ...file.data, tested: testSets(tested.data, topicId) } : file.data;
  const practice = query.view === 'practice';
  const run = practice ? runOf(query) : null;
  if ((run === 'mistakes' || run === 'again') && failed.length && tested.loading) return <div class="page" aria-busy="true">{back}<Skeleton lines={6} /></div>;
  if (run) {
    return (
      <div class="page page--wide exm-page exm-page--run">
        <PracticeRun key={`${run} ${round}`} exam={exam} topic={topic} run={run} onRestart={() => setRound((n) => n + 1)} />
      </div>
    );
  }
  const tab = practice ? 'practice' : 'theory';
  return (
    <div class="page page--wide gl-page exm-page">
      {back}
      <header class="gl-head">
        <Txt as="p" class="gl-head__eyebrow" text={taskName(topic.tasks)} gloss={false} />
        <h1 class="gl-head__title"><Txt text={topic.title} gloss={false} /></h1>
        <Txt as="p" class="gl-head__summary" text={topic.summary} />
      </header>
      <Tabs
        id="exam"
        class="exm-tabs"
        label="Режим"
        value={tab}
        tabs={[
          { id: 'theory', label: 'Теория', href: href(`/exams/${exam.id}/${topic.id}`) },
          { id: 'practice', label: 'Практика', href: href(practicePath(exam.id, topic.id)) },
        ]}
      />
      <TabPanel tabsId="exam" id="theory" active={!practice}><Theory exam={exam} topic={topic} section={query.section} /></TabPanel>
      <TabPanel tabsId="exam" id="practice" active={practice}><PracticeHome exam={exam} topic={topic} /></TabPanel>
    </div>
  );
}
