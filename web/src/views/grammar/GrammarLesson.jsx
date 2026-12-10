// «/grammar/:id» — lesson reader: contents (sticky on wide screens), every block type, prev/next,
// «Отметить как прочитанное» and «К практике».
import { useEffect, useState } from 'preact/hooks';
import { ChevronLeft, ChevronRight, CircleCheck, Circle, Dumbbell, BookText, ListTree } from 'lucide-preact';
import { Button, Chip, EmptyState, ErrorState, Skeleton, cx } from '../../components/index.js';
import { theory, updateTheory } from '../../lib/store.js';
import { getLessonsIndex, getLessonFile } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { href } from '../../lib/router.js';
import { pageTitle } from '../../lib/ui.js';
import { toastSuccess } from '../../lib/toast.js';
import { Blocks, Md } from './blocks.jsx';
import { lessonProgress, neighbours, sectionDomId, setRead, stripMarkup } from './model.js';
import './grammar.css';

/** Section list; highlights the one in view. */
export function Toc({ sections, active, onPick, class: className }) {
  return (
    <nav class={cx('gl-toc', className)} aria-label="Содержание урока">
      <p class="gl-toc__title"><ListTree aria-hidden="true" /> Содержание</p>
      <ol class="gl-toc__list">
        {sections.map((s, i) => (
          <li key={i}>
            <button type="button" class={cx('gl-toc__link', active === i && 'is-active')} aria-current={active === i ? 'location' : undefined} onClick={() => onPick(i)}>
              {stripMarkup(s.title)}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Scroll-spy over the sections: index of the section nearest the top. */
export function useActiveSection(count, deps = []) {
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (!count || typeof IntersectionObserver === 'undefined') return undefined;
    const seen = new Map();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.boundingClientRect.top : null);
      let best = null;
      for (let i = 0; i < count; i++) {
        const top = seen.get(sectionDomId(i));
        if (top != null && (best == null || top < best.top)) best = { i, top };
      }
      if (best) setActive(best.i);
    }, { rootMargin: '-72px 0px -65% 0px' });
    for (let i = 0; i < count; i++) {
      const el = document.getElementById(sectionDomId(i));
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [count, ...deps]);
  return [active, setActive];
}

export function scrollToSection(i) {
  const el = document.getElementById(sectionDomId(i));
  if (!el) return;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  el.focus?.({ preventScroll: true });
}

function ReadButton({ id, size }) {
  const read = Boolean(lessonProgress(theory.value, id).read);
  const toggle = () => {
    updateTheory((t) => setRead(t, id, !read));
    if (!read) toastSuccess('Тема отмечена как прочитанная');
  };
  return (
    <Button variant={read ? 'soft' : 'secondary'} size={size} icon={read ? CircleCheck : Circle} onClick={toggle} aria-pressed={read}>
      {read ? 'Прочитано' : 'Отметить как прочитанное'}
    </Button>
  );
}

function Neighbour({ lesson, dir }) {
  if (!lesson) return <span />;
  const Icon = dir === 'prev' ? ChevronLeft : ChevronRight;
  return (
    <a class={cx('gl-nb', `gl-nb--${dir}`)} href={href(`/grammar/${lesson.id}`)}>
      {dir === 'prev' && <Icon aria-hidden="true" />}
      <span class="gl-nb__text">
        <span class="gl-nb__dir">{dir === 'prev' ? 'Предыдущая тема' : 'Следующая тема'}</span>
        <span class="gl-nb__title">{lesson.title}</span>
      </span>
      {dir === 'next' && <Icon aria-hidden="true" />}
    </a>
  );
}

export default function GrammarLesson({ params = {} }) {
  const id = params.id;
  const idx = useAsync(() => getLessonsIndex(), []);
  const entry = idx.data?.grammar?.find((l) => l.id === id) ?? null;
  const lesson = useAsync(() => (entry ? getLessonFile(entry.file) : null), [entry?.file]);
  const data = lesson.data;
  const sections = data?.sections ?? [];
  const [active, setActive] = useActiveSection(sections.length, [data]);

  useEffect(() => {
    if (!entry) return undefined;
    pageTitle.value = entry.title;
    return () => { if (pageTitle.peek() === entry.title) pageTitle.value = null; };
  }, [entry?.title]);
  useEffect(() => { window.scrollTo?.(0, 0); }, [id]);

  const pick = (i) => { setActive(i); scrollToSection(i); };

  const back = (
    <a class="gl-back" href={href('/grammar')}><ChevronLeft aria-hidden="true" /> Все темы</a>
  );

  if (idx.error) return <div class="page">{back}<ErrorState error={idx.error} onRetry={idx.reload} /></div>;
  if (idx.loading) return <div class="page" aria-busy="true">{back}<Skeleton lines={6} /></div>;
  if (!idx.data?.grammar?.length) {
    return <div class="page">{back}<EmptyState icon={BookText} title="Уроки ещё не загружены" text="Грамматические уроки появятся здесь, как только обновится словарь. Загляни позже." /></div>;
  }
  if (!entry) {
    return <div class="page">{back}<EmptyState icon={BookText} title="Такой темы нет" text="Возможно, ссылка устарела. Выбери тему из списка." action={<Button href={href('/grammar')}>К списку тем</Button>} /></div>;
  }
  if (lesson.error) return <div class="page">{back}<ErrorState error={lesson.error} onRetry={lesson.reload} /></div>;

  const { prev, next } = neighbours(idx.data.grammar, id);
  const practiceCount = entry.practice ? entry.exercises ?? 0 : 0;

  return (
    <div class="page page--wide gl-page">
      {back}
      <div class="gl-layout">
        <article class="gl-main">
          <header class="gl-head">
            <p class="gl-head__eyebrow">Тема {entry.n}{entry.group ? ` · ${entry.group}` : ''}</p>
            <h1 class="gl-head__title">{entry.title}</h1>
            {entry.subtitle && <p class="gl-head__sub">{entry.subtitle}</p>}
            <div class="gl-head__meta">{entry.levels && <Chip>{entry.levels}</Chip>}</div>
            {data?.summary && <Md as="p" class="gl-head__summary" text={data.summary} />}
            <div class="gl-head__actions">
              {practiceCount > 0 && <Button href={href(`/grammar/${id}/practice`)} icon={Dumbbell}>К практике ({practiceCount})</Button>}
              <ReadButton id={id} />
            </div>
          </header>

          {lesson.loading && <div aria-busy="true"><Skeleton lines={8} /></div>}

          {sections.length > 1 && (
            <details class="gl-toc-m">
              <summary>Содержание</summary>
              <Toc sections={sections} active={active} onPick={pick} />
            </details>
          )}

          {sections.map((s, i) => (
            <section class="gl-section" id={sectionDomId(i)} key={i} tabIndex={-1} aria-labelledby={`${sectionDomId(i)}-h`}>
              <h2 id={`${sectionDomId(i)}-h`} class="gl-section__title"><Md text={s.title} /></h2>
              <Blocks blocks={s.blocks} />
            </section>
          ))}

          {data && (
            <footer class="gl-foot">
              <div class="gl-foot__actions">
                {practiceCount > 0 && <Button href={href(`/grammar/${id}/practice`)} icon={Dumbbell} size="l">К практике ({practiceCount})</Button>}
                <ReadButton id={id} size="l" />
              </div>
              <div class="gl-foot__nb">
                <Neighbour lesson={prev} dir="prev" />
                <Neighbour lesson={next} dir="next" />
              </div>
            </footer>
          )}
        </article>

        {sections.length > 1 && (
          <aside class="gl-aside">
            <Toc sections={sections} active={active} onPick={pick} />
          </aside>
        )}
      </div>
    </div>
  );
}
