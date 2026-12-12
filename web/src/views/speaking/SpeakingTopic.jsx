// «/speaking/:id» — one topic: questions with timer, vocabulary, phrases, dialogues, tasks.
import { useEffect } from 'preact/hooks';
import { ChevronLeft, CircleCheck, Circle, MessagesSquare } from 'lucide-preact';
import { Button, Chip, EmptyState, ErrorState, Skeleton } from '../../components/index.js';
import { theory, updateTheory } from '../../lib/store.js';
import { getLessonsIndex, getLessonFile } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { href } from '../../lib/router.js';
import Recorder from './Recorder.jsx';
import { pageTitle } from '../../lib/ui.js';
import { toastSuccess } from '../../lib/toast.js';
import { Blocks, Md } from '../grammar/blocks.jsx';
import { Toc, useActiveSection, scrollToSection } from '../grammar/toc.jsx';
import { sectionDomId, setSpeakingDone } from '../grammar/model.js';
import { SPEAKING_BLOCKS, closeSpeakTimers } from './SpeakBlocks.jsx';
import '../grammar/grammar.css';
import './speaking.css';

function DoneButton({ id, size }) {
  const done = Boolean(theory.value?.speaking?.[id]?.done);
  const toggle = () => {
    updateTheory((t) => setSpeakingDone(t, id, !done));
    if (!done) toastSuccess('Тема пройдена');
  };
  return (
    <Button variant={done ? 'soft' : 'secondary'} size={size} icon={done ? CircleCheck : Circle} onClick={toggle} aria-pressed={done}>
      {done ? 'Тема пройдена' : 'Отметить: тема пройдена'}
    </Button>
  );
}

/** Topic body: `sections` (like grammar) or a flat `blocks` list. */
export const topicSections = (data) => (data?.sections?.length ? data.sections : data?.blocks?.length ? [{ title: data.title, blocks: data.blocks }] : []);

export default function SpeakingTopic({ params = {} }) {
  const id = params.id;
  const idx = useAsync(() => getLessonsIndex(), []);
  const entry = idx.data?.speaking?.find((l) => l.id === id) ?? null;
  const lesson = useAsync(() => (entry ? getLessonFile(entry.file) : null), [entry?.file]);
  const data = lesson.data;
  const sections = topicSections(data);
  const [active, setActive] = useActiveSection(sections.length, [data]);

  useEffect(() => {
    if (!entry) return undefined;
    pageTitle.value = entry.title;
    return () => { if (pageTitle.peek() === entry.title) pageTitle.value = null; };
  }, [entry?.title]);
  useEffect(() => { window.scrollTo?.(0, 0); return closeSpeakTimers; }, [id]);

  const back = <a class="gl-back" href={href('/speaking')}><ChevronLeft aria-hidden="true" /> Все темы</a>;

  if (idx.error) return <div class="page">{back}<ErrorState error={idx.error} onRetry={idx.reload} /></div>;
  if (idx.loading) return <div class="page" aria-busy="true">{back}<Skeleton lines={6} /></div>;
  if (!idx.data?.speaking?.length) {
    return <div class="page">{back}<EmptyState icon={MessagesSquare} title="Темы ещё не загружены" text="Разговорные темы появятся здесь, как только обновится словарь. Загляни позже." /></div>;
  }
  if (!entry) {
    return <div class="page">{back}<EmptyState icon={MessagesSquare} title="Такой темы нет" text="Возможно, ссылка устарела. Выбери тему из списка." action={<Button href={href('/speaking')}>К списку тем</Button>} /></div>;
  }
  if (lesson.error) return <div class="page">{back}<ErrorState error={lesson.error} onRetry={lesson.reload} /></div>;

  const pick = (i) => { setActive(i); scrollToSection(i); };
  const list = idx.data.speaking;
  const next = list[list.findIndex((t) => t.id === id) + 1] ?? null;

  return (
    <div class="page page--wide gl-page">
      {back}
      <div class="gl-layout">
        <article class="gl-main">
          <header class="gl-head">
            <p class="gl-head__eyebrow">Тема {entry.n}</p>
            <h1 class="gl-head__title">{entry.title}</h1>
            {entry.subtitle && <p class="gl-head__sub">{entry.subtitle}</p>}
            <div class="gl-head__meta">{entry.levels && <Chip>{entry.levels}</Chip>}</div>
            {data?.summary && <Md as="p" class="gl-head__summary" text={data.summary} />}
            <div class="gl-head__actions"><DoneButton id={id} /></div>
          </header>
          <div class="gl-section"><Recorder key={entry.id} prompt={'Выбери вопрос из темы «'+entry.title+'». Ответь на него и приведи пример из жизни.'} /></div>

          {lesson.loading && <div aria-busy="true"><Skeleton lines={8} /></div>}

          {sections.length > 1 && (
            <details class="gl-toc-m">
              <summary>Содержание</summary>
              <Toc sections={sections} active={active} onPick={pick} />
            </details>
          )}

          {sections.map((s, i) => (
            <section class="gl-section" id={sectionDomId(i)} key={i} tabIndex={-1} aria-labelledby={`${sectionDomId(i)}-h`}>
              {sections.length > 1 && <h2 id={`${sectionDomId(i)}-h`} class="gl-section__title"><Md text={s.title} /></h2>}
              <Blocks blocks={s.blocks} extra={SPEAKING_BLOCKS} />
            </section>
          ))}

          {data && (
            <footer class="gl-foot">
              <div class="gl-foot__actions"><DoneButton id={id} size="l" /></div>
              {next && (
                <div class="gl-foot__nb">
                  <span />
                  <a class="gl-nb gl-nb--next" href={href(`/speaking/${next.id}`)}>
                    <span class="gl-nb__text"><span class="gl-nb__dir">Следующая тема</span><span class="gl-nb__title">{next.title}</span></span>
                  </a>
                </div>
              )}
            </footer>
          )}
        </article>
        {sections.length > 1 && <aside class="gl-aside"><Toc sections={sections} active={active} onPick={pick} /></aside>}
      </div>
    </div>
  );
}
