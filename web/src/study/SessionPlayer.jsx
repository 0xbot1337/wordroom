// Session runner (DESIGN.md §5 session mode): thin top bar (close, progress, counter), one card
// at a time, answers persisted as they happen, summary at the end.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CalendarCheck } from 'lucide-preact';
import { useHotkeys } from '../lib/hotkeys.js';
import { back } from '../lib/router.js';
import { registerCloseRequest } from '../lib/ui.js';
import { progress, settings, getItem, addReview } from '../lib/store.js';
import { canHear, hasEnglishDeviceVoice, neuralVoiceOn, stop as stopSpeech } from '../lib/speech.js';
import { getAudio } from '../lib/data.js';
import { current, isFinished, wordProgress, progressOf } from '../lib/session.js';
import { dayKey } from '../lib/date.js';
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
import { Activities } from '../views/path/Practice.jsx';
import Report from '../components/Report.jsx';
import { SessionSummary } from './SessionSummary.jsx';
import { WordSheet } from './WordSheet.jsx';

const DETAILS_WAIT = 800;
const SENTENCE_STEPS = new Set(['listen-sentence', 'listen-gap']);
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
 *   exercise — practice kind: 'cards' | 'quiz' | 'spelling' | 'sentences' | 'listening' | 'dictation' |
 *     'listen-sentence' | 'listen-gap' | 'mixed'
 *   direction — card/choice direction for this run (default: settings.direction)
 *   autoplay — listening cards play on open (default true)
 *   homeLabel — label of the summary's and the empty state's main button (default «К плану на сегодня»)
 *   emptyTitle, emptyText — empty-state copy when the queue has nothing to show
 *   goal — finishing counts as the daily goal (default: daily and learn modes)
 *   onExit(stats) — leave the session (default: back to '/')
 *   onMore?(stats) — «Ещё 10 слов»: return a new queue (or a promise of one) to continue here;
 *     receives this run's sessionStats (mistakeKeys …)
 *   rng?, now? — tests
 */
export function SessionPlayer({ activities = [], queue, collection = null, title = 'Занятие', mode = 'daily', exercise = null, direction = null, autoplay = true, goal, onExit, onMore, moreLabel, homeLabel, emptyTitle, emptyText, rng = Math.random, now: nowProp }) {
  const [practiced,setPracticed]=useState(false);
  const [quiet, setQuiet] = useState(false);
  const [answered, setAnswered] = useState(null);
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
    setAnswered(null);
    activeMs.current = 0;
    timeSaved.current = false;
    setRun({ phase: 'loading', session: null, items: null, pool: [], error: null });
    (async () => {
      const keys = queueKeys(source);
      const items = keys.length ? await resolveItems(keys, collection) : new Map();
      // Without an English device voice, only words with a neural clip can be heard. audio.json is
      // loaded only then, and only for items whose rows carry no clip (phrasal, images).
      const needIndex = !hasEnglishDeviceVoice() && neuralVoiceOn() && [...items.values()].some((it) => !it.audio && it.collection !== 'custom' && it.collection !== 'words');
      const audioIndex = needIndex ? await getAudio().catch(() => null) : null;
      const hearable = new Set([...items].filter(([, it]) => canHear(it, audioIndex)).map(([k]) => k));
      const hasAudio = (key) => hearable.has(key);
      const session = toSession(source, {
        exercise,
        rng,
        keep: (k) => items.has(k),
        cardOf: (c, id) => getItem(c, id)?.card ?? null,
        info: (c, id) => {
          const it = items.get(`${c}:${id}`);
          return { hasSentence: it ? hasSentence(it, { notes: getItem(c, id)?.notes }) : false, hasAudio: hasAudio(`${c}:${id}`) };
        },
      });
      const first = current(session);
      const [pool] = await Promise.all([
        poolFor(items, collection).catch(() => [...items.values()]),
        first ? Promise.race([loadDetails(items.get(first.key)), wait(DETAILS_WAIT)]) : null,
      ]);
      if (!alive) return;
      setRun({ phase: isFinished(session) ? 'empty' : 'ready', session, items, pool, error: null, hearable });
    })().catch((error) => {
      if (alive) setRun({ phase: 'error', session: null, items: null, pool: [], error });
    });
    return () => { alive = false; };
  }, [source, attempt]);

  useEffect(() => () => stopSpeech(), []);

  const { session, items, phase } = run;
  // Sentences have no clips: they need a device voice. Words need a clip or a device voice.
  const audioFor = (e) => (SENTENCE_STEPS.has(e.step) ? hasEnglishDeviceVoice() : Boolean(run.hearable?.has(e.key)));
  const entry = phase === 'ready' ? current(session) : null;
  const item = entry ? items.get(entry.key) : null;

  // Prefetch the next cards' details while this one is answered.
  useEffect(() => {
    if (!session || phase !== 'ready') return;
    prefetchDetails(session.queue.slice(1, 4).map((e) => items.get(e.key)));
  }, [entry?.uid]);

  // Persist time (and the daily goal) before displaying the completed session.
  useLayoutEffect(() => {
    if (phase !== 'done' || timeSaved.current) return;
    timeSaved.current = true;
    persistTime(activeMs.current, { goal: countsAsGoal });
  }, [phase]);

  // ------------------------------------------------------------ answering
  const view = useMemo(
    () => (entry ? stepView(entry, { direction: direction ?? settings.peek().direction, hasAudio: !quiet && audioFor(entry), rng, allowHint: exercise !== 'spelling' }) : null),
    [entry?.uid, quiet],
  );

  const onAnswer = (result) => {
    if (!entry) return;
    setAnswered(entry.uid);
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
    // A missed acquisition step has no FSRS review until the word is learned.
    // Log the first miss too, otherwise it disappears from the error queue.
    if (e.kind === 'new' && events.some(ev=>ev.type==='step' && !ev.correct)) {
      addReview({ k:e.key, r:1, mode:p.log, t:new Date(at).getTime(), ms:p.result.ms });
    }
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

  // Telegram Back goes through the same confirmation as Esc and the close button.
  const closeRef = useRef(null);
  closeRef.current = () => { if (sheet) setSheet(null); else if (!confirm) requestClose(); };
  useEffect(() => registerCloseRequest(() => closeRef.current()), []);

  // Leaving by browser Back / a link: keep the last answer and the time spent.
  const commitRef = useRef(null);
  commitRef.current = commit;
  useEffect(() => () => {
    commitRef.current?.();
    if (!timeSaved.current) {
      timeSaved.current = true;
      persistTime(activeMs.current, { goal: false });
    }
  }, []);

  const more = onMore
    ? async () => {
        setMoreBusy(true);
        try {
          const q = await onMore(sessionRef.current ? sessionStats(sessionRef.current, { activeMs: activeMs.current }) : null);
          if (q) setSource(q);
        } finally {
          setMoreBusy(false);
        }
      }
    : null;

  // ------------------------------------------------------------ render
  const wordCount=mode==='daily'||mode==='learn';
  const prog = session ? (wordCount?wordProgress(session):progressOf(session)) : { done: 0, total: 0 };
  const pathTasks=activities.filter(k=>k!=='sound'||!quiet);
  const practice=phase==='done' && !practiced && pathTasks.length>0;
  const left = session ? Math.max(0, prog.total - prog.done) : 0;
  return (
    <div class="session study-session">
      <SessionBar label={wordCount?'Слова в занятии':'Прогресс занятия'} done={prog.done} total={prog.total} onClose={requestClose} closeLabel={phase === 'done' ? 'Закрыть' : 'Закончить занятие'} />
      <div class="study-stage">
        <h1 class="visually-hidden">{title}</h1>
        {phase === 'ready' && view?.kind === 'listen' && answered !== entry.uid && (
          <button type="button" class="ex-link" onClick={() => {
            if (pending.current) return;
            stopSpeech();
            setQuiet(true);
          }}>Без звука до конца занятия</button>
        )}
        {phase === 'loading' && (
          <div class="study-stage__wait" aria-busy="true">
            <Skeleton variant="card" height={320} label="Готовим занятие…" />
          </div>
        )}
        {phase === 'error' && <ErrorState error={run.error} onRetry={() => setAttempt((a) => a + 1)} />}
        {phase === 'empty' && (
          <EmptyState
            icon={CalendarCheck}
            title={emptyTitle ?? (mode === 'practice' ? 'В этой подборке нет слов для упражнения' : 'Здесь пока нечего повторять')}
            text={emptyText ?? (mode === 'practice'
              ? 'Выбери другой уровень, подборку или упражнение.'
              : 'Слов для этого занятия нет. Выбери другой уровень или подборку, или возвращайся завтра.')}
            action={<Button onClick={exit}>{homeLabel ?? 'К плану на сегодня'}</Button>}
          />
        )}
        {phase === 'ready' && item && (
          <Step
            key={entry.uid}
            entry={entry}
            item={item}
            view={view}
            pool={run.pool}
            allowSkip={mode === 'practice'}
            progressItem={progress.value.get(entry.key)}
            onAnswer={onAnswer}
            onNext={onNext}
            onDetails={() => setSheet(item)}
            rng={rng}
            autoplay={autoplay && !quiet}
            now={nowFn()}
          />
        )}
        {phase==='ready' && item && item.collection!=='custom' && <Report key={entry.uid} target={'Задание · '+entry.step+' · '+item.id+' · '+item.en}/>}
        {practice && <Activities tasks={pathTasks} quiet={quiet} onDone={()=>setPracticed(true)}/>}
        {phase === 'done' && !practice && (
          <SessionSummary
            title={`${title}: готово`}
            stats={sessionStats(session, { activeMs: activeMs.current })}
            nextDue={nextDueCounts(progress.value, nowFn())}
            mistakes={sessionStats(session).retryKeys.map((k) => items.get(k)).filter(Boolean)}
            onDetails={(it) => setSheet(it)}
            onHome={exit}
            onMore={more}
            moreLabel={moreLabel}
            homeLabel={homeLabel}
            busy={moreBusy}
          />
        )}
      </div>
      <WordSheet open={Boolean(sheet)} item={sheet} onClose={() => setSheet(null)} pageLink={false} />
      <ConfirmDialog
        open={confirm}
        title="Закончить занятие?"
        text={`Ответы уже сохранены. ${left > 0 ? `Осталось ${left}. Можно продолжить в следующем занятии.` : ''}`.trim()}
        confirmLabel="Закончить"
        cancelLabel="Продолжить"
        onConfirm={exit}
        onClose={() => setConfirm(false)}
      />
    </div>
  );
}

/** One step: waits briefly for the item's details, then renders the right exercise. */
function Step({ entry, item, view, pool, progressItem, allowSkip, onAnswer, onNext, onDetails, rng, autoplay, now }) {
  const { details, ready } = useDetails(item, { timeout: DETAILS_WAIT });
  if (!ready) {
    return (
      <div class="study-stage__wait" aria-busy="true">
        <Skeleton variant="card" height={320} />
      </div>
    );
  }
  const common = { item, details, onAnswer, onNext, onDetails, autoplay };
  switch (view.kind) {
    case 'intro':
      return <IntroCard {...common} />;
    case 'card':
      return <FlashCard {...common} allowSkip={allowSkip} direction={view.direction} card={progressItem?.card ?? null} now={now} />;
    case 'choice':
      return <ChoiceExercise {...common} direction={view.direction} pool={pool} synonyms={progressItem?.lists?.synonyms ?? []} rng={rng} />;
    case 'listen':
      return <ListenExercise {...common} mode={view.listen} task={view.task ?? 'auto'} pool={pool} rng={rng} allowHint={view.allowHint !== false} autoplay={autoplay} />;
    case 'sentence':
      return <SentenceExercise {...common} notes={progressItem?.notes ?? null} rotate={entry.kind === 'review' ? dayKey(now) : null} allowHint={view.allowHint !== false} />;
    default:
      return <TypeExercise {...common} prompt={view.prompt ?? 'ru'} allowHint={view.allowHint !== false} />;
  }
}

export { queueLabel } from './text.js';
