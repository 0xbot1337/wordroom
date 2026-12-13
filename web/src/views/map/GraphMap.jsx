// The WebGL maps: «Все слова» (every word as a star, coordinates precomputed by the pipeline in
// graph.json) and «Фразовые глаголы» (verbs ↔ particles from phrasal.json, layout computed here).
// Both share the renderer, search, filters, legend and the card (side panel ≥ 1024 px, bottom sheet below).
// Heavy work stays out of Preact: the camera, hover and topic labels are handled by MapRenderer.
import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import { SlidersHorizontal, Network, X } from 'lucide-preact';
import { Button, EmptyState, ErrorState, IconButton, ProgressBar, Segmented, Sheet, Spinner } from '../../components/index.js';
import { progress } from '../../lib/store.js';
import { getSearch } from '../../lib/data.js';
import { route, navigate, buildPath, useSessionMode } from '../../lib/router.js';
import { useMediaQuery } from '../../lib/hooks.js';
import { LEVELS, countLabel, WORD_FORMS } from '../../lib/labels.js';
import { SessionPlayer } from '../../study/index.js';
import {
  STATUS_KEYS, STATUS_GROUPS, statusGroup, makeVisibility, countVisible, filtersActive, defaultFilters, headwordOf,
  attachMeta, clusterAnchors, scheduleIdle,
} from './graph-data.js';
import { loadParsedGraph, loadPhrasalGraph } from './graph-store.js';
import { initialLight, saveLight } from './map-mode.js';
import { webglAvailable } from './webgl.js';
import { readPalette } from './palette.js';
import { WordPanel } from './WordPanel.jsx';
import { PhrasalPanel } from './PhrasalPanel.jsx';
import { MapSearch } from './MapSearch.jsx';
import { HoverCard, hoverInfo } from './HoverCard.jsx';
import { MapFilters, MapLegend, ZoomControls } from './MapControls.jsx';
import { searchPhrasal, PHRASAL_KINDS } from './phrasal-data.js';

const LINK_FORMS = ['связь', 'связи', 'связей'];
const PHRASAL_FORMS = ['фразовый глагол', 'фразовых глагола', 'фразовых глаголов'];

const MODES = {
  words: [
    { value: 'status', label: 'Статус' },
    { value: 'level', label: 'Уровень' },
    { value: 'cluster', label: 'Тема' },
  ],
  phrasal: [
    { value: 'cluster', label: 'Частица' },
    { value: 'level', label: 'Уровень' },
    { value: 'status', label: 'Статус' },
  ],
};
const LABEL_MODES = [
  { value: 'en', label: 'English' },
  { value: 'ru', label: 'English + русский' },
];

// Kept between visits within the session (the view remounts on every path change).
const prefs = {
  words: { mode: 'status', filters: defaultFilters(), labelRu: false },
  phrasal: { mode: 'cluster', filters: defaultFilters(), labelRu: false },
};

const mark = (name) => { try { performance.mark(name); } catch { /* no performance API */ } };
const measure = (name, from, to) => {
  try {
    const m = performance.measure(name, from, to);
    if (import.meta.env?.DEV) console.debug(`[map] ${name}: ${Math.round(m.duration)} ms`);
  } catch { /* marks missing */ }
};

/** Pure: status group index (into STATUS_KEYS) of every node from the progress map. `prefix`: progress key prefix of the collection. */
export function computeStatuses(g, items, prefix = 'words') {
  const out = new Uint8Array(g.n);
  const none = STATUS_KEYS.indexOf('none');
  for (let i = 0; i < g.n; i++) {
    const it = items.get(`${prefix}:${g.ids[i]}`);
    out[i] = it ? STATUS_KEYS.indexOf(statusGroup(it)) : none;
  }
  return out;
}

function countsBy(arr, size) {
  const out = new Array(size).fill(0);
  for (let i = 0; i < arr.length; i++) if (arr[i] >= 0 && arr[i] < size) out[arr[i]]++;
  return out;
}

export default function GraphMap({ kind = 'words', params = {}, query = {} }) {
  const phrasalMap = kind === 'phrasal';
  const pref = prefs[kind];
  const prefix = phrasalMap ? 'phrasal' : 'words';
  const initialId = params.id || query.w || null;
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const topicsRef = useRef(null);
  const rendRef = useRef(null);
  const fitRequest = useRef(false);
  const [phase, setPhase] = useState('loading'); // loading | building | ready | error | nowebgl | empty
  const [buildProgress, setBuildProgress] = useState(0);
  const [error, setError] = useState(null);
  const [g, setG] = useState(null);
  const [groups, setGroups] = useState({});
  const [palette, setPalette] = useState(null);
  const [metaTick, setMetaTick] = useState(0);
  const [light, setLight] = useState(initialLight);
  const [fallback, setFallback] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [mode, setModeState] = useState(pref.mode);
  const [filters, setFiltersState] = useState(pref.filters);
  const [labelRu, setLabelRuState] = useState(pref.labelRu);
  const [selected, setSelected] = useState(-1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [learning, setLearning] = useState(0);
  const [lost, setLost] = useState(false);
  const wide = useMediaQuery('(min-width: 1024px)');
  const roomy = useMediaQuery('(min-width: 768px)');
  const legendRoomy = useMediaQuery('(min-width: 1280px)'); // the legend starts open only where it does not cover the map
  const panelTitleId = `map-word-${useId()}`;
  useSessionMode(learning > 0);

  const useLight = light || fallback;
  const setMode = (m) => { pref.mode = m; setModeState(m); };
  const setFilters = (f) => { pref.filters = f; fitRequest.current = true; setFiltersState(f); };
  const setLabelRu = (v) => { pref.labelRu = v; setLabelRuState(v); };

  // ---- load the data, build the graphology graph in idle chunks, start sigma
  useEffect(() => {
    if (learning) return undefined;
    const ctrl = new AbortController();
    let renderer = null;
    (async () => {
      try {
        setError(null);
        setPhase('loading');
        mark('map:start');
        // No WebGL probe or full renderer download on low-memory devices.
        const canvas = typeof CanvasRenderingContext2D !== 'undefined';
        const webgl = !useLight && webglAvailable();
        if (!webgl && !useLight && canvas) { setFallback(true); return; }
        const rendererModule = webgl ? import('./map-renderer.js') : canvas ? import('./lite-renderer.js') : null;
        rendererModule?.catch(() => {});
        let parsed;
        if (phrasalMap) {
          const p = await loadPhrasalGraph();
          parsed = p.g;
          if (!ctrl.signal.aborted) setGroups(p.groups);
        } else {
          parsed = await loadParsedGraph();
        }
        if (ctrl.signal.aborted) return;
        mark('map:data');
        if (!parsed || !parsed.n) { setPhase('empty'); return; }
        setG(parsed);
        const pal = readPalette(stageRef.current, parsed.clusters.length);
        setPalette(pal);
        if (!rendererModule) { setPhase('nowebgl'); return; }
        const { MapRenderer, buildGraphology } = await rendererModule;
        if (ctrl.signal.aborted) return;
        setPhase('building');
        // Big map: first paint with nodes only (edges are hidden until zoomed in anyway), edges join when idle.
        const deferEdges = !useLight && parsed.m > 8000;
        const graph = useLight ? null : await buildGraphology(parsed, { signal: ctrl.signal, onProgress: setBuildProgress, edges: !deferEdges });
        if (ctrl.signal.aborted || !canvasRef.current) return;
        mark('map:graph');
        const font = getComputedStyle(stageRef.current).getPropertyValue('--font-ui').trim() || 'sans-serif';
        renderer = new MapRenderer(canvasRef.current, graph, parsed, pal, {
          font,
          levels: LEVELS,
          labels: topicsRef.current,
          labelThreshold: phrasalMap ? 3.5 : 6.5,
          anchorsAlways: phrasalMap,
          onClickNode: (i) => selectRef.current(i, { move: false }),
          onClickStage: () => selectRef.current(-1),
          onHover: (i, pos) => { hoverInfo.value = i >= 0 && pos ? { i, ...pos } : null; },
          onContextLost: () => canvas ? setFallback(true) : setLost(true),
          onContextRestored: () => setLost(false),
        });
        rendRef.current = renderer;
        mark('map:sigma');
        // phrasal map: the particle hubs carry their own labels (no overlay, no doubled text)
        if (!useLight) renderer.setAnchors(
          phrasalMap ? [] : clusterAnchors(parsed),
          (k) => (renderer.mode === 'cluster' ? pal.clusters[k] ?? pal.ink2 : pal.ink2),
        );
        if (selected >= 0) renderer.focusNode(selected, { offsetX: panelOffset() });
        setLost(false);
        setPhase('ready');
        if (deferEdges) {
          const rend = renderer;
          setTimeout(() => {
            if (ctrl.signal.aborted) return;
            buildGraphology(parsed, { signal: ctrl.signal }).then((full) => {
              if (ctrl.signal.aborted || rendRef.current !== rend) return;
              rend.upgradeGraph(full);
              mark('map:edges');
              measure('map: edges joined', 'map:ready', 'map:edges');
            }, () => {});
          }, 700);
        }
        requestAnimationFrame(() => { mark('map:ready'); measure('map: data → first render', 'map:data', 'map:ready'); measure('map: total', 'map:start', 'map:ready'); measure('map: graphology', 'map:data', 'map:graph'); measure('map: sigma init', 'map:graph', 'map:sigma'); });
      } catch (err) {
        if (ctrl.signal.aborted || err?.aborted) return;
        if (!useLight && typeof CanvasRenderingContext2D !== 'undefined' && /webgl|context|sigma/i.test(String(err?.message))) {
          setFallback(true);
          return;
        }
        if (/webgl/i.test(String(err?.message))) { setPhase('nowebgl'); return; }
        setError(err);
        setPhase('error');
      }
    })();
    return () => {
      ctrl.abort();
      renderer?.kill();
      rendRef.current = null;
      hoverInfo.value = null;
    };
  }, [nonce, learning > 0, kind, useLight]);

  // ---- Russian glosses, parts of speech and fine levels come from search.json: loaded when the map is idle
  useEffect(() => {
    if (phase !== 'ready' && phase !== 'nowebgl') return undefined;
    if (!g || phrasalMap || g.meta) return undefined;
    let cancelled = false;
    scheduleIdle(() => {
      getSearch().then((s) => {
        if (cancelled || !attachMeta(g, s)) return;
        setMetaTick((t) => t + 1);
      }, () => {});
    });
    return () => { cancelled = true; };
  }, [phase, g, phrasalMap]);

  // ---- learner statuses (re-read whenever progress changes)
  const items = progress.value;
  const statuses = useMemo(() => (g ? computeStatuses(g, items, prefix) : null), [g, items, prefix]);
  const statusOf = useMemo(() => (statuses ? (i) => STATUS_KEYS[statuses[i]] : () => 'none'), [statuses]);
  const favOf = useMemo(() => (g ? (i) => Boolean(items.get(`${prefix}:${g.ids[i]}`)?.fav) : () => false), [g, items, prefix]);
  const vis = useMemo(() => (g ? makeVisibility(g, filters, statusOf, LEVELS, favOf) : null), [g, filters, statusOf, favOf, metaTick]);
  const counts = useMemo(() => {
    if (!g || !vis) return null;
    const c = countVisible(g, vis);
    if (phrasalMap) {
      let entries = 0;
      for (let i = 0; i < g.n; i++) if (g.kind[i] === PHRASAL_KINDS.entry && vis.nodeMask[i]) entries++;
      c.entries = entries;
    }
    return c;
  }, [g, vis, phrasalMap]);
  const statusCounts = useMemo(() => {
    if (!statuses) return null;
    const arr = countsBy(statuses, STATUS_KEYS.length);
    return Object.fromEntries(STATUS_KEYS.map((k, i) => [k, arr[i]]));
  }, [statuses]);
  const levelCounts = useMemo(() => (g ? countsBy(Array.from(g.level, (l) => (l < 6 ? l : 6)), 7) : null), [g]);
  const clusterCounts = useMemo(() => (g ? countsBy(g.cluster, g.clusters.length) : []), [g]);

  useEffect(() => { if (phase === 'ready') rendRef.current?.setStatusResolver(statusOf); }, [phase, statusOf]);
  useEffect(() => { if (phase === 'ready') rendRef.current?.setColorMode(mode); }, [phase, mode]);
  useEffect(() => { if (phase === 'ready') rendRef.current?.setLabelMode(labelRu); }, [phase, labelRu, metaTick]);
  useEffect(() => { if (phase === 'ready' && vis) rendRef.current?.setVisibility(vis, filters.edgeTypes); }, [phase, vis]);
  useEffect(() => { if (phase === 'ready') rendRef.current?.select(selected); }, [phase, selected]);

  // A filter the learner just changed flies the camera to what is left (or back to the whole map).
  useEffect(() => {
    if (phase !== 'ready' || !vis || !g || !fitRequest.current) return;
    fitRequest.current = false;
    const r = rendRef.current;
    if (!filtersActive(filters)) { r?.reset(); return; }
    const idx = [];
    for (let i = 0; i < g.n; i++) if (vis.nodeMask[i]) idx.push(i);
    if (idx.length && idx.length < g.n) r?.fitNodes(idx, { offsetX: 0 });
  }, [phase, vis]);

  // Half the side panel (≥ 1024 px): the selected word is centred in the part left of it.
  const panelOffset = () => {
    if (!wide) return 0;
    const stage = stageRef.current;
    const w = stage ? parseFloat(getComputedStyle(stage).getPropertyValue('--map-panel-w')) || 360 : 360;
    return (w + 24) / 2;
  };

  // ---- selection (+ URL sync on /map so the state is deep-linkable without remounting)
  const select = (i, { move = true } = {}) => {
    setSelected(i);
    if (i >= 0 && move) rendRef.current?.focusNode(i, { offsetX: panelOffset() });
    if (route.value.path === '/map' && g) {
      const q = (id) => ({ mode: phrasalMap ? 'phrasal' : undefined, w: id });
      const want = buildPath('/map', {}, q(i >= 0 ? g.ids[i] : null));
      const cur = buildPath('/map', {}, q(route.value.query?.w || null));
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
  const findPhrasal = useMemo(() => (g && phrasalMap ? (q) => searchPhrasal(g, q) : null), [g, phrasalMap]);

  // ---- keyboard on the canvas
  const onCanvasKey = (e) => {
    const r = rendRef.current;
    if (!r) return;
    const map = {
      '+': () => r.zoomIn(), '=': () => r.zoomIn(), '-': () => r.zoomOut(), _: () => r.zoomOut(), 0: () => { select(-1); r.reset(); },
      ArrowLeft: () => r.pan(-1, 0), ArrowRight: () => r.pan(1, 0), ArrowUp: () => r.pan(0, -1), ArrowDown: () => r.pan(0, 1),
      Escape: () => (selected >= 0 ? select(-1) : false),
    };
    const fn = map[e.key];
    if (fn && fn() !== false) e.preventDefault();
  };

  // Legend in «Тема» mode: a row shows only that topic and flies to it.
  const pickCluster = (key) => {
    const k = Number(key);
    setFilters({ ...filters, cluster: filters.cluster === k ? -1 : k });
  };

  if (learning > 0 && selected >= 0 && g) {
    return (
      <SessionPlayer
        key={learning}
        queue={{ reviews: [], fresh: [{ c: prefix, id: g.ids[selected] }] }}
        title={phrasalMap ? 'Новый фразовый глагол' : 'Новое слово'}
        mode="learn"
        goal={false}
        onExit={() => setLearning(0)}
      />
    );
  }

  const selItem = g && selected >= 0 ? items.get(`${prefix}:${g.ids[selected]}`) ?? null : null;
  const selKind = g && selected >= 0 ? g.kind?.[selected] : null;
  const panelProps = g && selected >= 0 ? {
    g,
    i: selected,
    item: selItem,
    statusKey: statusOf(selected),
    levels: LEVELS,
    onSelect: (j) => select(j),
    onClose: () => select(-1),
    onLearn: () => setLearning((n) => n + 1),
    desc: phrasalMap && selKind != null ? groups[selKind === PHRASAL_KINDS.particle ? 'particles' : 'verbs']?.[g.ids[selected]]?.[1] ?? '' : '',
  } : null;
  const Panel = phrasalMap ? PhrasalPanel : WordPanel;
  const ready = phase === 'ready';
  const active = filtersActive(filters);
  const filterForm = g && (
    <MapFilters
      filters={filters}
      onChange={setFilters}
      clusters={g.clusters}
      edgeTypes={g.edgeTypes}
      meta={g.meta}
      variant={kind}
    />
  );
  const statusLabelOf = statuses ? (i) => (STATUS_KEYS[statuses[i]] === 'none' ? '' : STATUS_GROUPS.find((s) => s.key === STATUS_KEYS[statuses[i]])?.label) : null;
  const lead = counts
    ? phrasalMap
      ? `${countLabel(counts.entries ?? 0, PHRASAL_FORMS)}${active ? ' по фильтрам' : ''}`
      : `${countLabel(counts.nodes, WORD_FORMS)} и ${countLabel(counts.edges, LINK_FORMS)}${active ? ' по фильтрам' : ''}`
    : phrasalMap
      ? 'Глаголы и частицы: из чего собран каждый фразовый глагол.'
      : 'Синонимы, антонимы и однокоренные слова — рядом друг с другом.';
  const aria = phrasalMap
    ? 'Карта фразовых глаголов. Стрелки двигают карту, плюс и минус меняют масштаб, ноль показывает всю карту. Чтобы открыть фразовый глагол, найди его в поиске.'
    : 'Карта слов. Стрелки двигают карту, плюс и минус меняют масштаб, ноль показывает всю карту. Чтобы открыть слово, найди его в поиске.';

  return (
    <>
      <div class="map-head">
        <p class="map-head__lead tabular">{lead}{useLight && ready && <small class="map-light-note">
          {fallback ? 'WebGL недоступен. ' : ''}Приблизь карту, чтобы увидеть больше точек. Выбери слово для показа связей.
        </small>}</p>
        <div class="map-head__tools">
          <Button variant={useLight ? 'primary' : 'secondary'} aria-pressed={useLight}
            title="Упрощённая графика без WebGL. Чтобы увидеть связи, выбери слово."
            onClick={() => {
              setFallback(false);
              saveLight(!useLight);
              setLight(!useLight);
            }}>Лёгкая карта</Button>
          <Segmented label="Цвет точек" options={MODES[kind]} value={mode} onChange={setMode} size="s" />
          <Segmented label="Подписи" options={LABEL_MODES} value={labelRu ? 'ru' : 'en'} onChange={(v) => setLabelRu(v === 'ru')} size="s" />
        </div>
      </div>

      <div ref={stageRef} class={panelProps && wide ? 'map-stage has-panel' : 'map-stage'} data-theme="dark">
        <div
          ref={canvasRef}
          class="map-canvas"
          tabIndex={ready ? 0 : -1}
          role="application"
          aria-roledescription={phrasalMap ? 'карта фразовых глаголов' : 'карта слов'}
          aria-label={aria}
          aria-describedby={ready ? undefined : `${panelTitleId}-state`}
          onKeyDown={onCanvasKey}
        />
        <div ref={topicsRef} class="map-topics" aria-hidden="true" />
        {ready && g && <HoverCard g={g} levels={LEVELS} statusLabelOf={statusLabelOf} stageRef={stageRef} />}

        <div class="map-top">
          {g && (
            <MapSearch
              inGraph={inGraph}
              onPick={pickId}
              find={findPhrasal}
              label={phrasalMap ? 'Найти фразовый глагол на карте' : undefined}
              placeholder={phrasalMap ? 'Найти: give up или бросить' : undefined}
            />
          )}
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
              onPick={ready ? pickCluster : null}
              activeKey={filters.cluster >= 0 ? String(filters.cluster) : null}
              phrasal={phrasalMap}
            />
          </div>
        )}

        {ready && (
          <ZoomControls onIn={() => rendRef.current?.zoomIn()} onOut={() => rendRef.current?.zoomOut()} onReset={() => { select(-1); rendRef.current?.reset(); }} />
        )}

        {panelProps && wide && <Panel {...panelProps} variant="aside" titleId={panelTitleId} />}

        <div id={`${panelTitleId}-state`} class="map-state" aria-live="polite" hidden={ready && !lost}>
          {phase === 'loading' && (
            <div class="map-state__box">
              <Spinner size={28} />
              <p>Загружаем карту…</p>
            </div>
          )}
          {phase === 'building' && (
            <div class="map-state__box">
              <p>Строим карту: {Math.round(buildProgress * 100)}%</p>
              <ProgressBar value={Math.round(buildProgress * 100)} max={100} label="Построение карты" valueText={`${Math.round(buildProgress * 100)}%`} />
            </div>
          )}
          {phase === 'error' && <ErrorState error={error} onRetry={() => setNonce((n) => n + 1)} />}
          {phase === 'empty' && (
            <EmptyState icon={Network} title="Здесь пока пусто" text={phrasalMap ? 'Список фразовых глаголов не загрузился или ещё не собран.' : 'Данные карты пока не собраны.'} />
          )}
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
        <Sheet open onClose={() => select(-1)} title={phrasalMap ? g.labels[selected] : headwordOf(g.ids[selected])} side="bottom" class="map-sheet">
          <Panel {...panelProps} variant="sheet" />
        </Sheet>
      )}
      {filtersOpen && !roomy && g && (
        <Sheet open onClose={() => setFiltersOpen(false)} title="Фильтры" side="bottom">
          {filterForm}
        </Sheet>
      )}
    </>
  );
}
