// «Разговор»: speaking topics grid (title, levels, done mark).
import Scenario from './Scenario.jsx';
import { useMemo, useState } from 'preact/hooks';
import { MessagesSquare, CircleCheck } from 'lucide-preact';
import { Button, Card, Chip, EmptyState, ErrorState, ProgressBar, Skeleton, cx } from '../../components/index.js';
import { theory } from '../../lib/store.js';
import { getLessonsIndex } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { href } from '../../lib/router.js';
import { byNumber, levelMatches, presentLevels } from '../grammar/model.js';
import '../grammar/grammar.css';
import '../../study/kit/kit.css';
import './speaking.css';

export default function Speaking() {
  const { data, loading, error, reload } = useAsync(() => getLessonsIndex(), []);
  const [level, setLevel] = useState('');
  const th = theory.value;
  const topics = useMemo(() => byNumber(data?.speaking), [data]);
  const levels = useMemo(() => presentLevels(topics.map((t) => t.levels)), [topics]);
  const shown = level ? topics.filter((t) => levelMatches(t.levels, level)) : topics;
  const done = topics.filter((t) => th?.speaking?.[t.id]?.done).length;

  return (
    <div class="page sp-page">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Разговор</h1>
          <p class="page-head__lead">Темы для живой речи: вопросы, слова, диалоги и ролевые задания. Говори вслух, не про себя.</p>
        </div>
      </header>

      <Scenario />
      <div class="kit-grid sp-ways">
        <Card href={href('/dialogs')}><strong>Свободный диалог</strong><br /><span class="muted">Собеседование, аэропорт, звонок: отвечай своими словами и сразу видь ошибки</span></Card>
        <Card href={href('/shadow')}><strong>Повтор за диктором</strong><br /><span class="muted">Говори вместе с образцом, запиши себя и сравни</span></Card>
      </div>

      {loading && <div aria-busy="true"><Skeleton height={96} /><Skeleton lines={4} /></div>}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!loading && !error && !topics.length && (
        <EmptyState icon={MessagesSquare} title="Темы ещё не загружены" text="Разговорные темы появятся здесь, как только обновится словарь. Загляни позже." />
      )}

      {topics.length > 0 && (
        <>
          <Card padding="l" class="sp-overview">
            <p class="gr-overview__big">{done} <span class="muted">из {topics.length} тем пройдено</span></p>
            <ProgressBar value={done} max={topics.length} label="Пройдено тем" valueText={`${done} из ${topics.length}`} tone="good" />
          </Card>
          {levels.length > 1 && (
            <div class="gr-filter" role="group" aria-label="Уровень">
              <Chip selected={!level} onClick={() => setLevel('')}>Все уровни</Chip>
              {levels.map((l) => <Chip key={l} selected={level === l} onClick={() => setLevel(level === l ? '' : l)}>{l}</Chip>)}
            </div>
          )}
          {!shown.length && <EmptyState icon={MessagesSquare} size="s" title="На этом уровне тем нет" action={<Button variant="secondary" onClick={() => setLevel('')}>Все уровни</Button>} />}
          <div class="gr-grid">
            {shown.map((t) => {
              const isDone = Boolean(th?.speaking?.[t.id]?.done);
              return (
                <Card key={t.id} href={href(`/speaking/${t.id}`)} class={cx('gr-card', isDone && 'is-read')} padding="m">
                  <span class="gr-card__n" aria-hidden="true">{String(t.n).padStart(2, '0')}</span>
                  <span class="gr-card__body">
                    <span class="gr-card__title">{t.title}</span>
                    {t.subtitle && <span class="gr-card__sub">{t.subtitle}</span>}
                    <span class="gr-card__meta">
                      {t.levels && <Chip size="s">{t.levels}</Chip>}
                      {isDone && <Chip size="s" tone="good" icon={CircleCheck}>Пройдена</Chip>}
                    </span>
                  </span>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
