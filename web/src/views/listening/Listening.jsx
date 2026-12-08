// Listening mode (/listening): setup screen → run in session mode (no chrome) → summary inside
// the run → back to setup with the words to review.
import { useMemo, useRef, useState } from 'preact/hooks';
import { useSessionMode } from '../../lib/router.js';
import { progress, reviews, settings } from '../../lib/store.js';
import { dayKey } from '../../lib/date.js';
import { LEVELS } from '../../lib/labels.js';
import { DataError } from '../../lib/data.js';
import { sourceCounts, KINDS, SOURCES, COUNTS } from './sources.js';
import { buildRun, EmptyRunError } from './build.js';
import { Setup } from './Setup.jsx';
import { Run } from './Run.jsx';
import './listening.css';

const PREFS_KEY = 'wr-listening';

function readPrefs() {
  try {
    const p = JSON.parse(globalThis.localStorage?.getItem(PREFS_KEY) || 'null');
    return p && typeof p === 'object' ? p : {};
  } catch {
    return {};
  }
}

function savePrefs(config) {
  try {
    const { kind, source, level, count } = config;
    globalThis.localStorage?.setItem(PREFS_KEY, JSON.stringify({ kind, source, level, count }));
  } catch { /* private mode: keep in memory only */ }
}

/** Initial choices: last used (device-local), sanitised; the level defaults to the learner's. */
export function initialConfig(prefs = readPrefs(), level = settings.peek().level) {
  const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
  return {
    kind: pick(prefs.kind, KINDS.map((k) => k.value), 'choose'),
    source: pick(prefs.source, SOURCES.map((s) => s.value), 'level'),
    level: pick(prefs.level, LEVELS, LEVELS.includes(level) ? level : 'A1'),
    count: pick(prefs.count, COUNTS, 10),
  };
}

function errorText(err) {
  if (err instanceof EmptyRunError) return err.message;
  if (err instanceof DataError || err?.message) return err.message || 'Не получилось загрузить слова. Проверь соединение и попробуй ещё раз.';
  return 'Не получилось загрузить слова. Проверь соединение и попробуй ещё раз.';
}

export default function Listening() {
  const [config, setConfig] = useState(initialConfig);
  const [run, setRun] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [last, setLast] = useState(null);
  const seq = useRef(0);
  const clipsOnly = useRef(false);
  const seen = useRef(new Map()); // every item of the current run, «Ещё» batches included
  useSessionMode(Boolean(run));

  const counts = useMemo(
    () => sourceCounts({ items: progress.value, reviews: reviews.value, today: dayKey() }),
    [progress.value, reviews.value],
  );

  const change = (patch) => {
    setError(null);
    setConfig((c) => {
      const next = { ...c, ...patch };
      savePrefs(next);
      return next;
    });
  };

  const make = () => buildRun({ ...config, clipsOnly: clipsOnly.current }, { progress: progress.peek(), reviews: reviews.peek() });

  const start = async ({ clipsOnly: only = false } = {}) => {
    clipsOnly.current = only;
    setBusy(true);
    setError(null);
    try {
      const built = await make();
      seen.current = new Map(built.items.map((it) => [it.key, it]));
      setRun({ id: ++seq.current, items: built.items, collection: built.collection, config: { ...config, autoplay: settings.peek().autoplay !== false } });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const repeat = () => {
    if (!last?.items?.length) return;
    seen.current = new Map(last.items.map((it) => [it.key, it]));
    setRun({ id: ++seq.current, items: last.items, collection: last.collection, config: { ...config, count: last.items.length, autoplay: settings.peek().autoplay !== false } });
  };

  const more = async () => {
    try {
      const built = await make();
      for (const it of built.items) seen.current.set(it.key, it);
      return built.items;
    } catch (err) {
      setError(errorText(err));
      return null;
    }
  };

  const exit = (stats) => {
    if (run) {
      const wrong = (stats?.mistakeKeys ?? []).map((k) => seen.current.get(k) ?? run.collection?.get?.(k)).filter(Boolean);
      setLast(wrong.length ? { items: wrong, collection: run.collection } : null);
    }
    setRun(null);
  };

  if (run) return <Run run={run} config={run.config} onExit={exit} onMore={more} />;
  return (
    <Setup
      config={config}
      onChange={change}
      counts={counts}
      onStart={start}
      busy={busy}
      error={error}
      last={last}
      onRepeat={repeat}
    />
  );
}
