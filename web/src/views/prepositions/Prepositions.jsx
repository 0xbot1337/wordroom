// «Слова с предлогами»: married to / married with, good at / for / with. List, search and a trainer.
import { useMemo, useState } from 'preact/hooks';
import { Dumbbell, SearchX, Link2 } from 'lucide-preact';
import { Button, Chip, EmptyState, ErrorState, LevelChip, ProgressBar, SearchField, Skeleton } from '../../components/index.js';
import { getPrepositions } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { theory } from '../../lib/store.js';
import { LEVELS } from '../../lib/labels.js';
import { MoreButton } from '../phrasal/collection-ui.jsx';
import { filterWords, knownCount, questionPool, POS_LABELS } from './model.js';
import { PrepUses } from './PrepUses.jsx';
import { PrepTrainer } from './PrepTrainer.jsx';

const PAGE = 20;

export default function Prepositions({ query = {} }) {
  const { data, error, loading, reload } = useAsync(getPrepositions, []);
  const [q, setQ] = useState(query.q ?? '');
  const [level, setLevel] = useState(null);
  const [pos, setPos] = useState(null);
  const [shown, setShown] = useState(PAGE);
  const [training, setTraining] = useState(false);
  const words = data?.words ?? [];
  const list = useMemo(() => filterWords(words, { q, level, pos }), [words, q, level, pos]);
  const total = questionPool(words).length;
  const known = knownCount(words, theory.value.preps);
  const levels = LEVELS.filter((l) => words.some((w) => w.level === l));
  const reset = () => { setQ(''); setLevel(null); setPos(null); };

  return (
    <div class="page prep-page">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Слова с предлогами</h1>
          <p class="page-head__lead">Слово одно, предлог другой, и смысл меняется: good at, good for и good with говорят о разном.</p>
        </div>
      </header>
      {error && <ErrorState error={error} onRetry={reload} />}
      {loading && <Skeleton lines={6} />}
      {!loading && !error && !words.length && <EmptyState icon={Link2} title="Список ещё не загружен" text="Он появится, как только обновится словарь." />}
      {training && <PrepTrainer words={list.length ? list : words} onClose={() => setTraining(false)} />}
      {!training && words.length > 0 && (
        <>
          {total > 0 && (
            <section class="prep-start" aria-label="Тренировка">
              <div><p>Уверенно знаешь {known} из {total}</p><ProgressBar value={known} max={total} label="Уверенно знаешь" valueText={`${known} из ${total}`} tone="good" /></div>
              <Button size="l" icon={Dumbbell} disabled={!questionPool(list).length} onClick={() => { setTraining(true); window.scrollTo(0, 0); }}>Тренироваться</Button>
            </section>
          )}
          <div class="prep-filters">
            <SearchField value={q} onInput={(v) => { setQ(v); setShown(PAGE); }} label="Поиск по словам с предлогами" placeholder="Например, good или хорош" />
            <div class="prep-chips" role="group" aria-label="Уровень">
              <Chip selected={!level} onClick={() => setLevel(null)}>Все уровни</Chip>
              {levels.map((l) => <Chip key={l} selected={level === l} onClick={() => setLevel(level === l ? null : l)}>{l}</Chip>)}
            </div>
            <div class="prep-chips" role="group" aria-label="Часть речи">
              <Chip selected={!pos} onClick={() => setPos(null)}>Все слова</Chip>
              {Object.entries(POS_LABELS).map(([id, label]) => <Chip key={id} selected={pos === id} onClick={() => setPos(pos === id ? null : id)}>{label}</Chip>)}
            </div>
          </div>
          {!list.length && <EmptyState icon={SearchX} size="s" title="Ничего не нашли" text="Измени запрос или сбрось фильтры." action={<Button variant="secondary" onClick={reset}>Сбросить</Button>} />}
          <div class="prep-list">
            {list.slice(0, shown).map((w) => (
              <article key={`${w.en}-${w.pos}`} class="prep-word">
                <h2 class="prep-word__head"><span lang="en">{w.en}</span> <LevelChip level={w.level} /> <span class="muted prep-word__ru">{w.ru}</span></h2>
                <PrepUses word={w} />
              </article>
            ))}
          </div>
          {list.length > shown && <MoreButton shown={shown} total={list.length} onMore={() => setShown((n) => n + PAGE)} />}
        </>
      )}
    </div>
  );
}
