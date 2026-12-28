// «Грамматика»: lessons by group with level tags and progress, plus «С чего начать» (teaching order).
import { useMemo, useState } from 'preact/hooks';
import { BookText, CircleCheck, ArrowRight, ListOrdered, Dumbbell } from 'lucide-preact';
import { Button, Card, Chip, EmptyState, ErrorState, ProgressBar, Skeleton, cx } from '../../components/index.js';
import { theory } from '../../lib/store.js';
import { getLessonsIndex } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { href } from '../../lib/router.js';
import {
  groupLessons, levelMatches, lessonProgress, nextToRead, overallProgress, presentLevels, teachingOrder,
} from './model.js';
import { RouteCard } from './RouteCard.jsx';
import './grammar.css';

/** «5 из 12» style plural-free summary of a lesson's practice. */
function practiceLabel(lesson, prog) {
  const total = lesson.exercises ?? 0;
  if (!lesson.practice || !total) return null;
  const scores = Object.values(prog.practice);
  if (!scores.length) return `${total} упражнений`;
  const ok = scores.reduce((n, s) => n + s.ok, 0);
  const items = scores.reduce((n, s) => n + s.total, 0);
  return `Практика: ${scores.length}/${total} · ${items ? Math.round((ok / items) * 100) : 0}%`;
}

export function LessonCard({ lesson, th, compact = false }) {
  const prog = lessonProgress(th, lesson.id);
  const pl = practiceLabel(lesson, prog);
  return (
    <Card href={href(`/grammar/${lesson.id}`)} class={cx('gr-card', prog.read && 'is-read')} padding="m">
      <span class="gr-card__n" aria-hidden="true">{String(lesson.n).padStart(2, '0')}</span>
      <span class="gr-card__body">
        <span class="gr-card__title">{lesson.title}</span>
        {lesson.subtitle && !compact && <span class="gr-card__sub">{lesson.subtitle}</span>}
        <span class="gr-card__meta">
          {lesson.levels && <Chip size="s">{lesson.levels}</Chip>}
          {prog.read && <Chip size="s" tone="good" icon={CircleCheck}>Прочитано</Chip>}
          {pl && <span class="gr-card__practice">{pl}</span>}
        </span>
      </span>
    </Card>
  );
}

import { Options, simple } from '../../say/Options.jsx';

function StartHere({ stages, th, next }) {
  return (
    <section class="gr-start" aria-labelledby="gr-start-title">
      <div class="gr-start__head">
        <h2 id="gr-start-title" class="section__title"><ListOrdered aria-hidden="true" /> С чего начать</h2>
        {next && (
          <Button href={href(`/grammar/${next.id}`)} iconRight={ArrowRight}>
            {Object.values(th?.grammar ?? {}).some((g) => g?.read) ? 'Дальше' : 'Начать'}: {next.title}
          </Button>
        )}
      </div>
      <Options title="Рекомендуемый порядок тем">
      {!simple && <p class="muted gr-start__lead">Порядок тем от основ к тонкостям. Это рекомендация, а не закон: можно идти и по своим трудностям.</p>}
      <div class="gr-stages">
        {stages.map((s, si) => (
          <details class="gr-stage" key={s.title} open={si === 0}>
            <summary class="gr-stage__sum">
              <span class="gr-stage__title">{s.title}</span>
              <span class="gr-stage__count">{s.items.filter((it) => lessonProgress(th, it.lesson.id).read).length}/{s.items.length}</span>
            </summary>
            {s.goal && <p class="gr-stage__goal">{s.goal}</p>}
            <ol class="gr-stage__list">
              {s.items.map((it) => {
                const read = Boolean(lessonProgress(th, it.lesson.id).read);
                return (
                  <li key={it.lesson.id} class={cx(read && 'is-read')}>
                    <a class="gr-stage__link" href={href(`/grammar/${it.lesson.id}`)}>
                      <span class="gr-stage__mark" aria-hidden="true">{read ? <CircleCheck /> : <span class="gr-stage__dot" />}</span>
                      <span class="gr-stage__name">{it.lesson.title}</span>
                      {it.count && <span class="gr-stage__lessons">{it.count} ур.</span>}
                      {read && <span class="visually-hidden">, прочитано</span>}
                    </a>
                    {it.comment && <p class="gr-stage__comment">{it.comment}</p>}
                  </li>
                );
              })}
            </ol>
          </details>
        ))}
      </div>
      </Options>
    </section>
  );
}

export default function Grammar() {
  const { data: index, error, loading, slow, reload } = useAsync(() => getLessonsIndex(), []);
  const [level, setLevel] = useState('');
  const th = theory.value;
  const lessons = index?.grammar ?? [];

  const stages = useMemo(() => teachingOrder(index?.order, lessons), [index]);
  const levels = useMemo(() => presentLevels(lessons.map((l) => l.levels)), [index]);
  const groups = useMemo(() => groupLessons(lessons.filter((l) => levelMatches(l.levels, level))), [index, level]);
  const overall = overallProgress(th, lessons);
  const next = nextToRead(stages, th);

  return (
    <div class="page gr-page">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Грамматика</h1>
          <p class="page-head__lead">Короткие уроки с примерами и упражнениями. Читай тему, потом закрепляй её на практике.</p>
        </div>
      </header>

      {loading && slow && <div aria-busy="true"><Skeleton height={96} /><Skeleton lines={4} /></div>}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!loading && !error && !lessons.length && (
        <EmptyState icon={BookText} title="Уроки ещё не загружены" text="Грамматические уроки появятся здесь, как только обновится словарь. Загляни позже." />
      )}

      {lessons.length > 0 && (
        <>
          <RouteCard />
          <Options title="Мой прогресс по грамматике">
          <Card class="gr-overview" padding="l">
            <div class="gr-overview__row">
              <div>
                <p class="gr-overview__big">{overall.read} <span class="muted">из {overall.lessons} тем прочитано</span></p>
                <p class="muted">
                  <Dumbbell aria-hidden="true" class="gr-inline-icon" /> Упражнения: {overall.exercisesDone} из {overall.exercises}
                </p>
              </div>
              <div class="gr-overview__bars">
                <ProgressBar value={overall.read} max={overall.lessons} label="Прочитано тем" valueText={`${overall.read} из ${overall.lessons}`} tone="accent" />
                <ProgressBar value={overall.exercisesDone} max={Math.max(1, overall.exercises)} label="Выполнено упражнений" valueText={`${overall.exercisesDone} из ${overall.exercises}`} tone="good" />
              </div>
            </div>
          </Card>

          </Options>
          {stages.length > 0 && !level && <StartHere stages={stages} th={th} next={next} />}

          <div class="gr-filter" role="group" aria-label="Уровень">
            <Chip selected={!level} onClick={() => setLevel('')}>Все уровни</Chip>
            {levels.map((l) => <Chip key={l} selected={level === l} onClick={() => setLevel(level === l ? '' : l)}>{l}</Chip>)}
          </div>

          {!groups.length && <EmptyState icon={BookText} size="s" title="На этом уровне тем нет" text="Выбери другой уровень или сбрось фильтр." action={<Button variant="secondary" onClick={() => setLevel('')}>Все уровни</Button>} />}
          {groups.map((g) => (
            <Options key={g.title} title={g.title+' · '+g.items.length} group="grammar-topic" expanded={groups.length===1}>
            <section class="section gr-group" aria-label={g.title}>
              {!simple && <h2 id={`gr-g-${g.title}`} class="section__title">{g.title}</h2>}
              <div class="gr-grid">
                {g.items.map((l) => <LessonCard key={l.id} lesson={l} th={th} />)}
              </div>
            </section>
            </Options>
          ))}
        </>
      )}
    </div>
  );
}
