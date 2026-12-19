// The WebGL maps: «Все слова» (every word as a star, coordinates precomputed by the pipeline in
// graph.json) and «Фразовые глаголы» (verbs ↔ particles from phrasal.json, layout computed here).
// Both share the renderer, search, filters, legend and the card (side panel ≥ 1024 px, bottom sheet below).
// Heavy work stays out of Preact: the camera, hover and topic labels are handled by MapRenderer.
import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import { SlidersHorizontal, Network } from 'lucide-preact';
import { Button, EmptyState, ErrorState, IconButton, ProgressBar, Segmented, SearchField, Sheet, Spinner } from '../../components/index.js';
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
import { MapFilters, MapLegend, MapViewSwitch, startWithList, ZoomControls } from './MapControls.jsx';
import { MapList } from './MapList.jsx';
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
  const [phase, setPhase] = useState('loading'); // loading | building | ready | list | error | nowebgl | empty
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
  const [list, setList] = useState(startWithList);
  const [queryText, setQueryText] = useState('');
  const [metaError, setMetaError] = useState(false);
  const opener = useRef(null);
  const searchRef = useRef(null);
  const listRef = useRef(null);
  const [lost, setLost] = useState(false);
  const wide = useMediaQuery('(min-width: 1024px)');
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
    let dataReady = false;
    (async () => {
      try {
        setError(null);
        setPhase('loading');
        mark('map:start');
        // No WebGL probe or full renderer download on low-memory devices.
        const canvas = typeof CanvasRenderingContext2D !== 'undefined';
        const webgl = !list && !useLight && webglAvailable();
        if (!list && !webgl && !useLight && canvas) { setFallback(true); return; }
        const rendererModule = list ? null : webgl ? import('./map-renderer.js') : canvas ? import('./lite-renderer.js') : null;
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
        dataReady = true;
        setG(parsed);
        if (list) { setPhase('list'); return; }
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
          onClickNode: (i) => selectRef.current(i),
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
        if (selected >= 0) renderer.focusNode(selected);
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
        if (dataReady && !useLight && typeof CanvasRenderingContext2D !== 'undefined') {
          setFallback(true);
          return;
        }
        if (dataReady) { setPhase('nowebgl'); return; }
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
  }, [nonce, learning > 0, kind, useLight, list]);

  // ---- Russian glosses, parts of speech and fine levels come from search.json: loaded when the map is idle
  useEffect(() => {
    if (!['ready', 'nowebgl', 'list'].includes(phase)) return undefined;
    if (!g || phrasalMap || g.meta) return undefined;
    let cancelled = false;
    setMetaError(false);
    const loadMeta = () => {
      if (cancelled) return;
      getSearch().then((s) => {
        if (cancelled || !attachMeta(g, s)) return;
        setMetaTick((t) => t + 1);
      }, () => { if (!cancelled) setMetaError(true); });
    };
    if (phase === 'ready') scheduleIdle(loadMeta);
    else loadMeta();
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

  // ---- selection (+ URL sync on /map so the state is deep-linkable without remounting)
  const select = (i) => {
    if (i >= 0) {
      if (selected < 0 || !document.activeElement?.closest('.map-panel, .map-sheet')) {
        opener.current = document.activeElement;
      }
      if (!vis.nodeVisible(i)) { setFilters(defaultFilters()); fitRequest.current = false; }
      rendRef.current?.focusNode(i);
    }
    setSelected(i);
    if (route.value.path === '/map' && g) {
      const q = (id) => ({ mode: phrasalMap ? 'phrasal' : undefined, w: id });
      const want = buildPath('/map', {}, q(i >= 0 ? g.ids[i] : null));
      const cur = buildPath('/map', {}, q(route.value.query?.w || null));
      if (want !== cur) navigate(want, { replace: true });
    }
  };
  const selectRef = useRef(select);
  selectRef.current = select;

  // A new selection replaces the current card. Keep keyboard focus on the new
  // content even when the previous connection button has just been removed.
  const previous = useRef(-1);
  useEffect(() => {
    const before = previous.current;
    previous.current = selected;
    if (learning || (before < 0 && (!wide || selected < 0))) return;
    const title = document.getElementById(panelTitleId);
    if (selected >= 0) {
      const panel = title?.closest('.map-panel--aside, .sheet__body');
      if (panel) panel.scrollTop = 0;
      title?.focus();
    } else {
      const back = opener.current;
      if (back?.isConnected && back !== document.body && !back.closest('[hidden]')) back.focus();
      else searchRef.current?.querySelector('input')?.focus();
    }
  }, [selected, wide, learning]);

  // Focus the word from the URL once the graph is there.
  const focusedOnce = useRef(false);
  useEffect(() => {
    if (focusedOnce.current || !g || !initialId) return;
    if (!['list', 'ready', 'nowebgl'].includes(phase)) return;
    focusedOnce.current = true;
    const i = g.index.get(initialId);
    if (i == null) return;
    setSelected(i);
    if (!vis.nodeVisible(i)) setFilters(defaultFilters());
    if (phase === 'ready') rendRef.current?.focusNode(i, { ratio: 0.1 });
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
    if (!r || e.ctrlKey || e.metaKey || e.altKey) return;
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
    titleId: panelTitleId,
    onLearn: () => setLearning((n) => n + 1),
    desc: phrasalMap && selKind != null ? groups[selKind === PHRASAL_KINDS.particle ? 'particles' : 'verbs']?.[g.ids[selected]]?.[1] ?? '' : '',
  } : null;
  const Panel = phrasalMap ? PhrasalPanel : WordPanel;
  const ready = !list && phase === 'ready' && !lost;
  const noGraphics = phase === 'nowebgl' || lost;
  const showList = list || noGraphics;
  const chooseList = (next) => {
    if (next === showList) return;
    if (!next && noGraphics) { setLost(false); setNonce((n) => n + 1); }
    setList(next);
  };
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
  const statusLabelOf = (i) => STATUS_GROUPS[statuses[i]]?.label;
  const lead = counts
    ? phrasalMap
      ? `${countLabel(counts.entries ?? 0, PHRASAL_FORMS)}${active ? ' по фильтрам' : ''}`
      : `${countLabel(counts.nodes, WORD_FORMS)} и ${countLabel(counts.edges, LINK_FORMS)}${active ? ' по фильтрам' : ''}`
    : phrasalMap
      ? 'Глаголы и частицы: из чего собран каждый фразовый глагол.'
      : 'Синонимы, антонимы и однокоренные слова — рядом друг с другом.';
  const aria = phrasalMap
    ? 'Карта фразовых глаголов. Стрелки двигают карту, плюс и минус меняют масштаб, ноль показывает всю карту. Чтобы открыть фразовый глагол, выбери его в списке или найди через поиск.'
    : 'Карта слов. Стрелки двигают карту, плюс и минус меняют масштаб, ноль показывает всю карту. Чтобы открыть слово, выбери его в списке или найди через поиск.';

  return (
    <>
      <div class="map-head">
        <p class="map-head__lead tabular" role="status">{lead}</p>
        <div class="map-head__tools">
          <MapViewSwitch list={showList} onChange={chooseList} />
          {!showList && <>
            <Button variant={useLight ? 'primary' : 'secondary'} aria-pressed={useLight}
              title="Упрощённая графика без WebGL. Чтобы увидеть связи, выбери слово."
              onClick={() => {
                setFallback(false);
                saveLight(!useLight);
                setLight(!useLight);
              }}>Лёгкая карта</Button>
            <Segmented label="Цвет точек" options={MODES[kind]} value={mode} onChange={setMode} size="s" />
            <Segmented label="Подписи" options={LABEL_MODES} value={labelRu ? 'ru' : 'en'} onChange={(v) => setLabelRu(v === 'ru')} size="s" />
          </>}
        </div>
      </div>

      {useLight && ready && <p class="map-light-note">{fallback ? 'WebGL недоступен. ' : ''}Приблизь карту, чтобы увидеть больше точек. Выбери слово для показа связей.</p>}
      {noGraphics && (
        <p role="status">Карта не открылась. Графика WebGL или Canvas недоступна. Слова и связи доступны в списке.</p>
      )}
      {metaError && <p role="status">Не удалось загрузить переводы. Проверь соединение и открой карту снова.</p>}
      {g && (
        <div class="map-top" ref={searchRef}>
          {showList ? (
            <SearchField class="map-search" value={queryText} onInput={setQueryText}
              label={phrasalMap ? 'Поиск по списку фразовых глаголов' : 'Поиск по списку слов'}
              onSubmit={() => listRef.current?.querySelector('button')?.focus()}
              placeholder="Поиск по списку" />
          ) : (
            <MapSearch inGraph={inGraph} onPick={pickId} find={findPhrasal}
              label={phrasalMap ? 'Найти фразовый глагол на карте' : undefined}
              placeholder={phrasalMap ? 'Найти: give up или бросить' : undefined} />
          )}
          <IconButton icon={SlidersHorizontal} label={active ? 'Фильтры (включены)' : 'Фильтры'}
            variant="secondary" badge={active} aria-expanded={filtersOpen} aria-haspopup="dialog"
            onClick={() => setFiltersOpen(true)} />
          {ready && (
            <ZoomControls onIn={() => rendRef.current?.zoomIn()} onOut={() => rendRef.current?.zoomOut()}
              onReset={() => { select(-1); rendRef.current?.reset(); }} />
          )}
        </div>
      )}
      <div class={panelProps && wide ? 'map-workspace has-panel' : 'map-workspace'}>
        <div class="map-main">
          {g && showList && (
            <MapList listRef={listRef} g={g} vis={vis} filters={filters} query={queryText} selected={selected} statusLabelOf={statusLabelOf}
              onSelect={select} onReset={() => {
                setQueryText('');
                setFilters(defaultFilters());
                searchRef.current?.querySelector('input')?.focus();
              }} />
          )}
          <div ref={stageRef} class="map-stage" data-theme="dark" hidden={Boolean(g && showList)}>
            <div
              ref={canvasRef}
              class="map-canvas"
              tabIndex={ready ? 0 : -1}
              role="group"
              aria-roledescription={phrasalMap ? 'карта фразовых глаголов' : 'карта слов'}
              aria-label={aria}
              onKeyDown={onCanvasKey}
            />
            <div ref={topicsRef} class="map-topics" aria-hidden="true" />
            {ready && g && <HoverCard g={g} levels={LEVELS} statusLabelOf={statusLabelOf} stageRef={stageRef} />}
            <div class="map-state" aria-live="polite" hidden={ready}>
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
            </div>
          </div>
          {ready && palette && (
            <MapLegend key={mode} mode={mode} palette={palette} statusCounts={statusCounts}
              levelCounts={levelCounts} clusters={g.clusters} clusterCounts={clusterCounts}
              defaultOpen={legendRoomy} onPick={pickCluster}
              activeKey={filters.cluster >= 0 ? String(filters.cluster) : null} phrasal={phrasalMap} />
          )}
        </div>
        {panelProps && wide && <Panel key={selected} {...panelProps} variant="aside" />}
      </div>

      {panelProps && !wide && (
        <Sheet open onClose={() => select(-1)} title={phrasalMap ? g.labels[selected] : headwordOf(g.ids[selected])}
          side="bottom" class="map-sheet" initialFocus="[data-modal-close]">
          <Panel key={selected} {...panelProps} variant="sheet" />
        </Sheet>
      )}
      {filtersOpen && g && (
        <Sheet open onClose={() => setFiltersOpen(false)} title="Фильтры" closeLabel="Закрыть фильтры">
          {filterForm}
        </Sheet>
      )}
    </>
  );
}
