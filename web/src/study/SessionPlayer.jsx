// Session runner (DESIGN.md §5 session mode): thin top bar (close, progress, counter), one card
// at a time, answers persisted as they happen, summary at the end.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CalendarCheck } from 'lucide-preact';
import { useHotkeys } from '../lib/hotkeys.js';
import { back } from '../lib/router.js';
import { progress, settings, getItem } from '../lib/store.js';
import { speechAvailable, stop as stopSpeech } from '../lib/speech.js';
import { current, isFinished, progressOf } from '../lib/session.js';
import { dayKey } from '../lib/date.js';
import { countLabel } from '../lib/labels.js';
import { SessionBar, ConfirmDialog, EmptyState, ErrorState, Button, Skeleton } from '../components/index.js';
import { resolveItems, loadCollection, mergeCollections } from './adapters.js';
import { loadDetails, prefetchDetails, useDetails } from './details.js';
import { toSession, advance, stepView, sessionStats, nextDueCounts, queueKeys, ACTIVE_MS_CAP } from './engine.js';
import { persistEvents, persistTime } from './persist.js';
import { hasSentence } from './cloze.js';
import { IntroCard } from './IntroCard.jsx';
import { FlashCard } from './FlashCard.jsx';
import { ChoiceExercise } from './ChoiceExercise.jsx';
import { TypeExercise } from './TypeExercise.jsx';
import { ListenExercise } from './ListenExercise.jsx';
import { SentenceExercise } from './SentenceExercise.jsx';
import { SessionSummary } from './SessionSummary.jsx';
import { WordSheet } from './WordSheet.jsx';

const DETAILS_WAIT = 800;
const MIN_POOL = 24;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Loads the distractor pools of the collections a session uses (best effort). */
async function poolFor(items, collection) {
  const have = collection?.items?.length ?? 0;
  if (have >= MIN_POOL) return collection.items;
  const extra = [];
  const levels = new Set();
  const cols = new Set();
  for (const it of items.values()) {
    if (it.collection === 'words' && it.level) levels.add(it.level);
    else if (it.collection !== 'words') cols.add(it.collection);
  }
  const jobs = [];
  if (levels.size) jobs.push(loadCollection('words', { levels: [...levels] }));
  for (const c of cols) jobs.push(loadCollection(c));
  const loaded = await Promise.allSettled(jobs);
  for (const r of loaded) if (r.status === 'fulfilled') extra.push(r.value);
  return mergeCollections(...(collection ? [collection] : []), ...extra, { items: [...items.values()] }).items;
}

/**
 * Props:
 *   queue — one of:
 *     · buildDailyQueue() output { reviews, fresh } (lib/session.js) — daily / learn / review sessions
 *     · an array of keys ('words:A1:you') or StudyItems — practice run (one card per item)
 *     · a session from createSession() / createPracticeSession()
 *   collection — makeCollection()/loadCollection() result: resolves items and gives the distractor
 *     pool (optional; missing items and pools are loaded from the data files)
 *   title — heading for screen readers and the summary («Новые слова», «Повторение»…)
 *   mode — 'daily' | 'learn' | 'review' | 'practice' (practice: see engine.practiceWrites)
 *   exercise — practice kind: 'cards' | 'quiz' | 'spelling' | 'sentences' | 'listening' | 'dictation' | 'mixed'
 *   goal — finishing counts as the daily goal (default: daily and learn modes)
 *   onExit(stats) — leave the session (default: back to '/')
 *   onMore?() — «Ещё 10 слов»: return a new queue (or a promise of one) to continue here
 *   rng?, now? — tests
 */
export function SessionPlayer({ queue, collection = null, title = 'Занятие', mode = 'daily', exercise = null, goal, onExit, onMore, moreLabel, rng = Math.random, now: nowProp }) {
  const [source, setSource] = useState(queue);
  const [run, setRun] = useState({ phase: 'loading', session: null, items: null, pool: [], error: null });
  const [sheet, setSheet] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const pending = useRef(null); // { uid, result } answered but not advanced
  const activeMs = useRef(0);
  const timeSaved = useRef(false);
  const sessionRef = useRef(null);
  sessionRef.current = run.session;
  const countsAsGoal = goal ?? (mode === 'daily' || mode === 'learn');
  const nowFn = () => (nowProp ? new Date(nowProp) : new Date());

  // ------------------------------------------------------------ load
  useEffect(() => {
    let alive = true;
    pending.current = null;
    activeMs.current = 0;
    timeSaved.current = false;
    setRun({ phase: 'loading', session: null, items: null, pool: [], error: null });
    (async () => {
      const keys = queueKeys(source);
      const items = keys.length ? await resolveItems(keys, collection) : new Map();
      const hasAudio = speechAvailable();
      const session = toSession(source, {
        exercise,
        rng,
        keep: (k) => items.has(k),
        cardOf: (c, id) => getItem(c, id)?.card ?? null,
        info: (c, id) => {
          const it = items.get(`${c}:${id}`);
          return { hasSentence: it ? hasSentence(it, { notes: getItem(c, id)?.notes }) : false, hasAudio };
        },
      });
      const first = current(session);
      const [pool] = await Promise.all([
        poolFor(items, collection).catch(() => [...items.values()]),
        first ? Promise.race([loadDetails(items.get(first.key)), wait(DETAILS_WAIT)]) : null,
      ]);
      if (!alive) return;
      setRun({ phase: isFinished(session) ? 'empty' : 'ready', session, items, pool, error: null });
    })().catch((error) => {
      if (alive) setRun({ phase: 'error', session: null, items: null, pool: [], error });
    });
    return () => { alive = false; };
  }, [source, attempt]);

  useEffect(() => () => stopSpeech(), []);

  const { session, items, phase } = run;
  const entry = phase === 'ready' ? current(session) : null;
  const item = entry ? items.get(entry.key) : null;

  // Prefetch the next cards' details while this one is answered.
  useEffect(() => {
    if (!session || phase !== 'ready') return;
    prefetchDetails(session.queue.slice(1, 4).map((e) => items.get(e.key)));
  }, [entry?.uid]);

  // Persist time (and the daily goal) once the session is finished.
  useEffect(() => {
    if (phase !== 'done' || timeSaved.current) return;
    timeSaved.current = true;
    persistTime(activeMs.current, { goal: countsAsGoal });
  }, [phase]);

  // ------------------------------------------------------------ answering
  const view = useMemo(
    () => (entry ? stepView(entry, { direction: settings.peek().direction, hasAudio: speechAvailable(), rng, allowHint: exercise !== 'spelling' }) : null),
    [entry?.uid],
  );

  const onAnswer = (result) => {
    if (!entry) return;
    pending.current = { uid: entry.uid, result, log: view?.log };
  };

  const commit = () => {
    const p = pending.current;
    const s = sessionRef.current;
    const e = s ? current(s) : null;
    if (!p || !e || p.uid !== e.uid) return null;
    pending.current = null;
    const { session: next, events } = advance(s, p.result, { rng });
    const at = nowFn();
    persistEvents(events.map((ev) => (ev.mode && p.log ? { ...ev, mode: p.log } : ev)), { mode, now: at });
    activeMs.current += Math.min(ACTIVE_MS_CAP, Math.max(0, Number(p.result?.ms) || 0));
    sessionRef.current = next;
    return next;
  };

  const onNext = () => {
    const next = commit();
    if (!next) return;
    stopSpeech();
    setRun((r) => ({ ...r, session: next, phase: isFinished(next) ? 'done' : 'ready' }));
  };

  // ------------------------------------------------------------ leaving
  const exit = () => {
    commit();
    stopSpeech();
    if (!timeSaved.current) {
      timeSaved.current = true;
      persistTime(activeMs.current, { goal: false });
    }
    const stats = sessionRef.current ? sessionStats(sessionRef.current, { activeMs: activeMs.current }) : null;
    setConfirm(false);
    if (onExit) onExit(stats);
    else back('/');
  };

  const requestClose = () => {
    if (phase === 'ready' && session && (session.done > 0 || pending.current)) setConfirm(true);
    else exit();
  };

  useHotkeys({ Escape: { handler: () => { if (!sheet && !confirm) requestClose(); }, allowInInput: true } });

  const more = onMore
    ? async () => {
        setMoreBusy(true);
        try {
          const q = await onMore();
          if (q) setSource(q);
        } finally {
          setMoreBusy(false);
        }
      }
    : null;

  // ------------------------------------------------------------ render
  const prog = session ? progressOf(session) : { done: 0, total: 0 };
  const left = session ? session.queue.length : 0;
  return (
    <div class="session study-session">
      <SessionBar done={prog.done} total={prog.total} onClose={requestClose} closeLabel={phase === 'done' ? 'Закрыть' : 'Закончить занятие'} />
      <div class="study-stage">
        <h1 class="visually-hidden">{title}</h1>
        {phase === 'loading' && (
          <div class="study-stage__wait" aria-busy="true">
            <Skeleton variant="card" height={320} label="Готовим занятие…" />
          </div>
        )}
        {phase === 'error' && <ErrorState error={run.error} onRetry={() => setAttempt((a) => a + 1)} />}
        {phase === 'empty' && (
          <EmptyState
            icon={CalendarCheck}
            title="Здесь пока нечего повторять"
            text="Слов для этого занятия нет. Выбери другой уровень или подборку, или возвращайся завтра."
            action={<Button onClick={exit}>К плану на сегодня</Button>}
          />
        )}
        {phase === 'ready' && item && (
          <Step
            key={entry.uid}
            entry={entry}
            item={item}
            view={view}
            pool={run.pool}
            progressItem={progress.value.get(entry.key)}
            onAnswer={onAnswer}
            onNext={onNext}
            onDetails={() => setSheet(item)}
            rng={rng}
            now={nowFn()}
          />
        )}
        {phase === 'done' && (
          <SessionSummary
            title={`${title}: готово`}
            stats={sessionStats(session, { activeMs: activeMs.current })}
            nextDue={nextDueCounts(progress.value, nowFn())}
            mistakes={sessionStats(session).mistakeKeys.map((k) => items.get(k)).filter(Boolean)}
            onDetails={(it) => setSheet(it)}
            onHome={exit}
            onMore={more}
            moreLabel={moreLabel}
            busy={moreBusy}
          />
        )}
      </div>
      <WordSheet open={Boolean(sheet)} item={sheet} onClose={() => setSheet(null)} pageLink={false} />
      <ConfirmDialog
        open={confirm}
        title="Закончить занятие?"
        text={`Ответы уже сохранены. ${left > 0 ? `Оставшиеся задания (${left}) не пропадут: слова вернутся в следующем занятии.` : ''}`.trim()}
        confirmLabel="Закончить"
        cancelLabel="Продолжить"
        onConfirm={exit}
        onClose={() => setConfirm(false)}
      />
    </div>
  );
}

/** One step: waits briefly for the item's details, then renders the right exercise. */
function Step({ entry, item, view, pool, progressItem, onAnswer, onNext, onDetails, rng, now }) {
  const { details, ready } = useDetails(item, { timeout: DETAILS_WAIT });
  if (!ready) {
    return (
      <div class="study-stage__wait" aria-busy="true">
        <Skeleton variant="card" height={320} />
      </div>
    );
  }
  const common = { item, details, onAnswer, onNext, onDetails };
  switch (view.kind) {
    case 'intro':
      return <IntroCard {...common} />;
    case 'card':
      return <FlashCard {...common} direction={view.direction} card={progressItem?.card ?? null} now={now} />;
    case 'choice':
      return <ChoiceExercise {...common} direction={view.direction} pool={pool} synonyms={progressItem?.lists?.synonyms ?? []} rng={rng} />;
    case 'listen':
      return <ListenExercise {...common} mode={view.listen} pool={pool} rng={rng} allowHint={view.allowHint !== false} />;
    case 'sentence':
      return <SentenceExercise {...common} notes={progressItem?.notes ?? null} rotate={entry.kind === 'review' ? dayKey(now) : null} allowHint={view.allowHint !== false} />;
    default:
      return <TypeExercise {...common} prompt={view.prompt ?? 'ru'} allowHint={view.allowHint !== false} />;
  }
}

/** «12 повторений и 10 новых слов» for a queue summary line (handy for views). */
export function queueLabel({ counts } = {}) {
  if (!counts) return '';
  const parts = [];
  if (counts.reviews) parts.push(countLabel(counts.reviews, ['повторение', 'повторения', 'повторений']));
  if (counts.fresh) parts.push(countLabel(counts.fresh, ['новое слово', 'новых слова', 'новых слов']));
  return parts.join(' и ');
}
