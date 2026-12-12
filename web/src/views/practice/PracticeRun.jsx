// A practice run (/practice/:mode?c=…&scope=…&list=…&n=…): builds the word set from the query
// (see deck.js and README.md) and runs study/SessionPlayer in practice mode. Answers are saved by
// the player with the practice policy (study/engine.js practiceWrites). After the summary,
// «Повторить ошибки» runs the words answered wrong again in the same exercise.
//
// A link without n/list (old #study/<c>/<view> redirects, «open the setup» links) opens the
// setup panel prefilled instead of starting straight away.
import { useEffect, useRef, useState } from 'preact/hooks';
import { CalendarCheck } from 'lucide-preact';
import { SessionPlayer } from '../../study/index.js';
import { Button, EmptyState, ErrorState, SessionBar, Skeleton } from '../../components/index.js';
import { progress, reviews, settings } from '../../lib/store.js';
import { back, navigate } from '../../lib/router.js';
import { useHotkeys } from '../../lib/hotkeys.js';
import {
  MODE_INFO, PRACTICE_MODES, buildDeck, emptyText, exerciseOf, loadPool, mistakeStats, mistakesSince,
  queryString, usesDirection,
} from './deck.js';
import { resolveOptions } from './prefs.js';
import './practice.css';

const leave = () => back('/practice');

export default function PracticeRun({ params = {}, query = {} }) {
  const mode = PRACTICE_MODES.includes(params.mode) ? params.mode : 'cards';
  const explicit = query.n != null || query.list != null;
  useEffect(() => {
    if (!explicit) navigate(`/practice?${queryString({ ...query, mode })}`, { replace: true });
  }, [explicit]);
  if (!explicit) return null;
  const opts = resolveOptions(query);
  return <Run key={`${mode}?${queryString(opts)}`} mode={mode} opts={opts} />;
}

/** Title of a run: «Трудные слова», «Тест: работа над ошибками»… */
export function runTitle(mode, opts, round = 0) {
  const base = opts.list === 'difficult' ? 'Трудные слова' : MODE_INFO[mode].title;
  return round > 0 ? base + (mode === 'cards' ? ' · повторение' : ': работа над ошибками') : base;
}

function Run({ mode, opts }) {
  const [state, setState] = useState({ phase: 'loading', deck: null, col: null, error: null });
  const [attempt, setAttempt] = useState(0);
  const [round, setRound] = useState(0);
  // what «Повторить ошибки» looks at: wrong answers logged since `since` among `keys`
  const track = useRef({ since: Date.now(), keys: new Set() });

  useEffect(() => {
    let alive = true;
    setState({ phase: 'loading', deck: null, col: null, error: null });
    (async () => {
      const ctx = { progress: progress.peek(), stats: mistakeStats(reviews.peek(), progress.peek()) };
      const col = await loadPool(opts, ctx);
      const { deck } = buildDeck(col.items, mode, opts, ctx);
      if (!alive) return;
      track.current = { since: Date.now(), keys: new Set(deck.map((it) => it.key)) };
      setState({ phase: deck.length ? 'ready' : 'empty', deck, col, error: null });
    })().catch((error) => {
      if (alive) setState({ phase: 'error', deck: null, col: null, error });
    });
    return () => { alive = false; };
  }, [attempt]);

  // Reading the log subscribes this view: the button appears once a mistake is saved.
  const log = reviews.value;
  const mistakes = state.phase === 'ready' ? mistakesSince(log, track.current.since, track.current.keys) : [];

  const title = runTitle(mode, opts, round);

  if (state.phase !== 'ready') {
    return (
      <RunFrame title={title}>
        {state.phase === 'loading' && (
          <div class="study-stage__wait" aria-busy="true">
            <Skeleton variant="card" height={320} label="Готовим упражнение…" />
          </div>
        )}
        {state.phase === 'error' && <ErrorState error={state.error} onRetry={() => setAttempt((a) => a + 1)} />}
        {state.phase === 'empty' && (
          <EmptyState
            icon={CalendarCheck}
            title="Здесь пока нечего тренировать"
            text={emptyText(opts)}
            action={<Button onClick={() => navigate(`/practice?mode=${mode}`, { replace: true })}>Изменить настройки</Button>}
          />
        )}
      </RunFrame>
    );
  }

  const repeatMistakes = mistakes.length
    ? (stats) => {
        // the player's own stats are preferred (they include mistakes on not-yet-scheduled words)
        const keys = stats?.retryKeys?.length ? stats.retryKeys : mistakes;
        track.current = { since: Date.now(), keys: new Set(keys) };
        setRound((r) => r + 1);
        return keys.map((k) => state.col.get(k) ?? k);
      }
    : undefined;

  return (
    <SessionPlayer
      queue={state.deck}
      collection={state.col}
      title={title}
      mode="practice"
      exercise={exerciseOf(mode, opts)}
      direction={usesDirection(mode, opts) ? opts.dir : null}
      homeLabel="К упражнениям"
      goal={false}
      onExit={leave}
      onMore={repeatMistakes}
      moreLabel={`${mode === 'cards' || mode === 'mix' ? 'Повторить слова' : 'Повторить ошибки'} (${mistakes.length})`}
    />
  );
}

/** Session-mode frame for loading / empty / error (the player draws its own when running). */
function RunFrame({ title, children }) {
  useHotkeys({ Escape: leave });
  return (
    <div class="session study-session">
      <SessionBar done={0} total={0} onClose={leave} closeLabel="Закрыть" />
      <div class="study-stage">
        <h1 class="visually-hidden">{title}</h1>
        {children}
      </div>
    </div>
  );
}
