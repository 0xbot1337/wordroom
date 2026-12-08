// Word map ("/map", "/map/:id", "/map?w=<id>"): every word as a star on the night canvas,
// coordinates precomputed by the pipeline (graph.json), rendered with sigma (WebGL 2).
// Search, filters, colour modes, legend, zoom; the selected word opens a side panel
// (≥ 1024 px) or a bottom sheet with its connections — the accessible way through the graph.
import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import { SlidersHorizontal, Network, X } from 'lucide-preact';
import { Button, EmptyState, ErrorState, IconButton, ProgressBar, Segmented, Sheet, Spinner } from '../../components/index.js';
import { progress } from '../../lib/store.js';
import { route, navigate, buildPath, useSessionMode } from '../../lib/router.js';
import { useMediaQuery } from '../../lib/hooks.js';
import { LEVELS, countLabel, WORD_FORMS } from '../../lib/labels.js';
import { SessionPlayer } from '../../study/index.js';
import {
  STATUS_KEYS, statusGroup, makeVisibility, countVisible, filtersActive, defaultFilters, headwordOf,
} from './graph-data.js';
import { loadParsedGraph } from './graph-store.js';
import { webglAvailable } from './webgl.js';
import { readPalette } from './palette.js';
import { WordPanel } from './WordPanel.jsx';
import { MapSearch } from './MapSearch.jsx';
import { MapFilters, MapLegend, ZoomControls } from './MapControls.jsx';
import './map.css';

const LINK_FORMS = ['связь', 'связи', 'связей'];
const MODES = [
  { value: 'status', label: 'Статус' },
  { value: 'level', label: 'Уровень' },
  { value: 'cluster', label: 'Тема' },
];

// Kept between visits within the session (the view remounts on every path change).
const prefs = { mode: 'status', filters: defaultFilters() };

/** Pure: status group index (into STATUS_KEYS) of every node from the progress map. */
export function computeStatuses(g, items) {
  const out = new Uint8Array(g.n);
  const none = STATUS_KEYS.indexOf('none');
  for (let i = 0; i < g.n; i++) {
    const it = items.get(`words:${g.ids[i]}`);
    out[i] = it ? STATUS_KEYS.indexOf(statusGroup(it)) : none;
  }
  return out;
}

function countsBy(arr, size) {
  const out = new Array(size).fill(0);
  for (let i = 0; i < arr.length; i++) if (arr[i] >= 0 && arr[i] < size) out[arr[i]]++;
  return out;
}

export default function WordMap({ params = {}, query = {} }) {
  const initialId = params.id || query.w || null;
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const rendRef = useRef(null);
  const [phase, setPhase] = useState('loading'); // loading | building | ready | error | nowebgl
  const [buildProgress, setBuildProgress] = useState(0);
  const [error, setError] = useState(null);
  const [g, setG] = useState(null);
  const [palette, setPalette] = useState(null);
  const [nonce, setNonce] = useState(0);
  const [mode, setModeState] = useState(prefs.mode);
  const [filters, setFiltersState] = useState(prefs.filters);
  const [selected, setSelected] = useState(-1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [learning, setLearning] = useState(0);
  const [lost, setLost] = useState(false);
  const wide = useMediaQuery('(min-width: 1024px)');
  const roomy = useMediaQuery('(min-width: 768px)');
  const legendRoomy = useMediaQuery('(min-width: 1280px)'); // the legend starts open only where it does not cover the map
  const panelTitleId = `map-word-${useId()}`;
  useSessionMode(learning > 0);

  const setMode = (m) => { prefs.mode = m; setModeState(m); };
  const setFilters = (f) => { prefs.filters = f; setFiltersState(f); };

  // ---- load graph.json, build the graphology graph in idle chunks, start sigma
  useEffect(() => {
    if (learning) return undefined;
    const ctrl = new AbortController();
    let renderer = null;
    (async () => {
      try {
        setError(null);
        setPhase('loading');
        // sigma + graphology are a separate chunk, fetched in parallel with graph.json.
        const rendererModule = webglAvailable() ? import('./map-renderer.js') : null;
        rendererModule?.catch(() => {});
        const parsed = await loadParsedGraph();
        if (ctrl.signal.aborted) return;
        setG(parsed);
        const pal = readPalette(stageRef.current, parsed.clusters.length);
        setPalette(pal);
        if (!rendererModule) { setPhase('nowebgl'); return; }
        const { MapRenderer, buildGraphology } = await rendererModule;
        if (ctrl.signal.aborted) return;
        setPhase('building');
        const graph = await buildGraphology(parsed, { signal: ctrl.signal, onProgress: setBuildProgress });
        if (ctrl.signal.aborted || !canvasRef.current) return;
        const font = getComputedStyle(stageRef.current).getPropertyValue('--font-ui').trim() || 'sans-serif';
        renderer = new MapRenderer(canvasRef.current, graph, parsed, pal, {
          font,
          levels: LEVELS,
          onClickNode: (i) => selectRef.current(i, { move: false }),
          onClickStage: () => selectRef.current(-1),
          onContextLost: () => setLost(true),
          onContextRestored: () => setLost(false),
        });
        rendRef.current = renderer;
        setLost(false);
        setPhase('ready');
      } catch (err) {
        if (err?.aborted) return;
        if (/webgl/i.test(String(err?.message))) { setPhase('nowebgl'); return; }
        setError(err);
        setPhase('error');
      }
    })();
    return () => {
      ctrl.abort();
      renderer?.kill();
      rendRef.current = null;
    };
  }, [nonce, learning > 0]);

  // ---- learner statuses (re-read whenever progress changes)
  const items = progress.value;
  const statuses = useMemo(() => (g ? computeStatuses(g, items) : null), [g, items]);
  const statusOf = useMemo(() => (statuses ? (i) => STATUS_KEYS[statuses[i]] : () => 'none'), [statuses]);
  const vis = useMemo(() => (g ? makeVisibility(g, filters, statusOf, LEVELS) : null), [g, filters, statusOf]);
  const counts = useMemo(() => (g && vis ? countVisible(g, vis) : null), [g, vis]);
  const statusCounts = useMemo(() => {
    if (!statuses) return null;
    const arr = countsBy(statuses, STATUS_KEYS.length);
    return Object.fromEntries(STATUS_KEYS.map((k, i) => [k, arr[i]]));
  }, [statuses]);
  const levelCounts = useMemo(() => (g ? countsBy(Array.from(g.level, (l) => (l < 6 ? l : 6)), 7) : null), [g]);
  const clusterCounts = useMemo(() => (g ? countsBy(g.cluster, g.clusters.length) : []), [g]);

  useEffect(() => { if (phase === 'ready') rendRef.current?.setStatusResolver(statusOf); }, [phase, statusOf]);
  useEffect(() => { if (phase === 'ready') rendRef.current?.setColorMode(mode); }, [phase, mode]);
  useEffect(() => { if (phase === 'ready' && vis) rendRef.current?.setVisibility(vis, filters.edgeTypes); }, [phase, vis]);
  useEffect(() => { if (phase === 'ready') rendRef.current?.select(selected); }, [phase, selected]);

  // Half the side panel (≥ 1024 px): the selected word is centred in the part left of it.
  const panelOffset = () => {
    if (!wide) return 0;
    const stage = document.querySelector('.map-stage');
    const w = stage ? parseFloat(getComputedStyle(stage).getPropertyValue('--map-panel-w')) || 360 : 360;
    return (w + 24) / 2;
  };

  // ---- selection (+ URL sync on /map so the state is deep-linkable without remounting)
  const select = (i, { move = true } = {}) => {
    setSelected(i);
    if (i >= 0 && move) rendRef.current?.focusNode(i, { offsetX: panelOffset() });
    if (route.value.path === '/map' && g) {
      const want = i >= 0 ? buildPath('/map', {}, { w: g.ids[i] }) : '/map';
      const cur = buildPath('/map', {}, route.value.query?.w ? { w: route.value.query.w } : null);
      if (want !== cur) navigate(want, { replace: true });
    }
  };
  const selectRef = useRef(select);
  selectRef.current = select;

  // Focus the word from the URL once the graph is there.
  const focusedOnce = useRef(false);
  useEffect(() => {
    if (focusedOnce.current || !g || !initialId) return;
    if (phase !== 'ready' && phase !== 'nowebgl') return;
    focusedOnce.current = true;
    const i = g.index.get(initialId);
    if (i == null) return;
    setSelected(i);
    if (phase === 'ready') setTimeout(() => rendRef.current?.focusNode(i, { ratio: 0.1, offsetX: panelOffset() }), 50);
  }, [g, phase, initialId]);

  const inGraph = useMemo(() => (g ? (id) => g.index.has(id) : () => false), [g]);
  const pickId = (id) => {
    const i = g?.index.get(id);
    if (i != null) select(i);
  };

  // ---- keyboard on the canvas
  const onCanvasKey = (e) => {
    const r = rendRef.current;
    if (!r) return;
    const map = {
      '+': () => r.zoomIn(), '=': () => r.zoomIn(), '-': () => r.zoomOut(), _: () => r.zoomOut(), 0: () => r.reset(),
      ArrowLeft: () => r.pan(-1, 0), ArrowRight: () => r.pan(1, 0), ArrowUp: () => r.pan(0, -1), ArrowDown: () => r.pan(0, 1),
      Escape: () => (selected >= 0 ? select(-1) : false),
    };
    const fn = map[e.key];
    if (fn && fn() !== false) e.preventDefault();
  };

  if (learning > 0 && selected >= 0 && g) {
    return (
      <SessionPlayer
        key={learning}
        queue={{ reviews: [], fresh: [{ c: 'words', id: g.ids[selected] }] }}
        title="Новое слово"
        mode="learn"
        goal={false}
        onExit={() => setLearning(0)}
      />
    );
  }

  const selItem = g && selected >= 0 ? items.get(`words:${g.ids[selected]}`) ?? null : null;
  const panelProps = g && selected >= 0 ? {
    g,
    i: selected,
    item: selItem,
    statusKey: statusOf(selected),
    levels: LEVELS,
    onSelect: (j) => select(j),
    onClose: () => select(-1),
    onLearn: () => setLearning((n) => n + 1),
  } : null;
  const ready = phase === 'ready';
  const active = filtersActive(filters);
  const filterForm = g && <MapFilters filters={filters} onChange={setFilters} clusters={g.clusters} edgeTypes={g.edgeTypes} />;

  return (
    <div class="page map-page">
      <header class="map-head">
        <div class="map-head__text">
          <h1>Карта слов</h1>
          <p class="map-head__lead">
            {counts
              ? <span class="tabular">{countLabel(counts.nodes, WORD_FORMS)} и {countLabel(counts.edges, LINK_FORMS)}{active ? ' по фильтрам' : ''}</span>
              : 'Синонимы, антонимы и однокоренные слова — рядом друг с другом.'}
          </p>
        </div>
        <Segmented label="Цвет точек" options={MODES} value={mode} onChange={setMode} size="s" />
      </header>

      <div ref={stageRef} class={panelProps && wide ? 'map-stage has-panel' : 'map-stage'} data-theme="dark">
        <div
          ref={canvasRef}
          class="map-canvas"
          tabIndex={ready ? 0 : -1}
          role="application"
          aria-roledescription="карта слов"
          aria-label="Карта слов. Стрелки двигают карту, плюс и минус меняют масштаб, ноль показывает всю карту. Чтобы открыть слово, найди его в поиске."
          aria-describedby={ready ? undefined : `${panelTitleId}-state`}
          onKeyDown={onCanvasKey}
        />

        <div class="map-top">
          {g && <MapSearch inGraph={inGraph} onPick={pickId} />}
          <div class="map-top__tools">
            <IconButton
              icon={SlidersHorizontal}
              label={active ? 'Фильтры (включены)' : 'Фильтры'}
              variant="secondary"
              badge={active}
              aria-expanded={filtersOpen}
              disabled={!g}
              onClick={() => setFiltersOpen((o) => !o)}
            />
          </div>
        </div>

        {filtersOpen && roomy && g && (
          <div class="map-float map-float--filters" role="region" aria-label="Фильтры карты" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setFiltersOpen(false); } }}>
            <div class="map-float__head">
              <h2 class="map-float__title">Фильтры</h2>
              <IconButton icon={X} label="Закрыть фильтры" size="s" onClick={() => setFiltersOpen(false)} />
            </div>
            {filterForm}
          </div>
        )}

        {g && palette && (
          <div class="map-bottom">
            <MapLegend
              key={mode}
              mode={mode}
              palette={palette}
              statusCounts={statusCounts}
              levelCounts={levelCounts}
              clusters={g.clusters}
              clusterCounts={clusterCounts}
              defaultOpen={legendRoomy}
            />
          </div>
        )}

        {ready && (
          <ZoomControls onIn={() => rendRef.current?.zoomIn()} onOut={() => rendRef.current?.zoomOut()} onReset={() => rendRef.current?.reset()} />
        )}

        {panelProps && wide && <WordPanel {...panelProps} variant="aside" titleId={panelTitleId} />}

        <div id={`${panelTitleId}-state`} class="map-state" aria-live="polite" hidden={ready && !lost}>
          {phase === 'loading' && (
            <div class="map-state__box">
              <Spinner size={28} />
              <p>Загружаем карту слов…</p>
            </div>
          )}
          {phase === 'building' && (
            <div class="map-state__box">
              <p>Строим карту: {Math.round(buildProgress * 100)}%</p>
              <ProgressBar value={Math.round(buildProgress * 100)} max={100} label="Построение карты" valueText={`${Math.round(buildProgress * 100)}%`} />
            </div>
          )}
          {phase === 'error' && <ErrorState error={error} onRetry={() => setNonce((n) => n + 1)} />}
          {phase === 'nowebgl' && (
            <EmptyState
              icon={Network}
              title="Карта не открылась на этом устройстве"
              text="Браузеру нужен WebGL 2. Обнови браузер или включи аппаратное ускорение в его настройках. Пока можно найти слово в поиске выше — его связи откроются списком."
              action={<Button variant="secondary" onClick={() => setNonce((n) => n + 1)}>Попробовать ещё раз</Button>}
            />
          )}
          {ready && lost && (
            <EmptyState
              icon={Network}
              title="Видеокарта сбросила карту"
              text="Так бывает, когда устройству не хватает памяти. Обычно карта возвращается сама через пару секунд."
              action={<Button variant="secondary" onClick={() => setNonce((n) => n + 1)}>Перезагрузить карту</Button>}
            />
          )}
        </div>
      </div>

      {panelProps && !wide && (
        <Sheet open onClose={() => select(-1)} title={headwordOf(g.ids[selected])} side="bottom" class="map-sheet">
          <WordPanel {...panelProps} variant="sheet" />
        </Sheet>
      )}
      {filtersOpen && !roomy && g && (
        <Sheet open onClose={() => setFiltersOpen(false)} title="Фильтры" side="bottom">
          {filterForm}
        </Sheet>
      )}
    </div>
  );
}
