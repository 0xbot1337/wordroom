// «Смысловая карта»: the semantic neighbourhood of one word (an ego network) from rel.json —
// typed, coloured edges (общее → частное, части, ассоциации, синонимы, антонимы, коллокации,
// однокоренные). Click a word to centre the map on it; the path is kept as a breadcrumb.
// Without rel.json the same picture is built from graph.json edges and the word details.
// A light SVG (≤ ~60 nodes) with a short force layout: no WebGL needed.
import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import { ChevronRight, BookOpen, Network } from 'lucide-preact';
import { AudioButton, Button, Chip, EmptyState, ErrorState, LevelChip, Segmented, Spinner } from '../../components/index.js';
import { initialLight } from './map-mode.js';
import { getRelations, getSearch, getDetails } from '../../lib/data.js';
import { normalize } from '../../lib/normalize.js';
import { href } from '../../lib/router.js';
import { useMediaQuery } from '../../lib/hooks.js';
import { levelCode, headwordOf } from './graph-data.js';
import { loadParsedGraph } from './graph-store.js';
import { MapSearch } from './MapSearch.jsx';
import { Intensity } from '../../study/Intensity.jsx';
import { ZoomControls } from './MapControls.jsx';
import { buildEgo, fallbackEdges, relEdgesOf, layoutEgo, kindsIn, SEM_KINDS, SEM_KIND_KEYS, kindOfType } from './semantic.js';

const SUGGEST = ['door', 'happy', 'water', 'eat', 'house', 'work'];
const DEPTHS = [{ value: '1', label: '1 шаг' }, { value: '2', label: '2 шага' }];
const R_NODE = [24, 17, 12];

/** Pure: breadcrumb after moving to `id` (cuts the forward part; no immediate duplicates; ≤ 20). */
export function pushTrail(trail, at, id) {
  if (trail[at] === id) return { trail, at };
  const next = [...trail.slice(0, at + 1), id].slice(-20);
  return { trail: next, at: next.length - 1 };
}

const firstRu = (s) => String(s ?? '').split(/[;,]/)[0].trim();

export default function SemanticMap({ params = {}, query = {} }) {
  const seed = params.id || query.w || null;
  const [load, setLoad] = useState({ state: 'loading' }); // loading | ready | error
  const [nonce, setNonce] = useState(0);
  const [trail, setTrail] = useState(() => (seed ? [seed] : []));
  const [at, setAt] = useState(0);
  const [depth, setDepth] = useState('1');
  const [kinds, setKinds] = useState(null); // Set of kinds | null = all
  const [details, setDetails] = useState(null);
  const [hover, setHover] = useState(null);
  const [labelRu, setLabelRu] = useState(true);
  const [light] = useState(initialLight);
  const roomy = useMediaQuery('(min-width: 768px)');
  const wide = useMediaQuery('(min-width: 1280px)');
  const wrapRef = useRef(null);
  const gRef = useRef(null);
  const view = useRef({ x: 0, y: 0, k: 1 });
  const [size, setSize] = useState({ w: 640, h: 480 });
  const markerId = `sem-${useId()}`;
  const center = trail[at] ?? null;

  // ---- data: rel.json (lazy, may be absent), search.json (names, translations), graph.json for the fallback
  useEffect(() => {
    let cancelled = false;
    setLoad({ state: 'loading' });
    (async () => {
      try {
        const [rel, search] = await Promise.all([getRelations().catch(() => null), getSearch()]);
        const g = rel ? null : await loadParsedGraph().catch(() => null);
        if (!cancelled) setLoad({ state: 'ready', rel, search, g });
      } catch (err) {
        if (!cancelled) setLoad({ state: 'error', error: err });
      }
    })();
    return () => { cancelled = true; };
  }, [nonce]);

  const rel = load.rel ?? null;
  const search = load.search ?? null;
  const gGraph = load.g ?? null;

  // details of the centre word feed the fallback (synonyms / family / collocations)
  useEffect(() => {
    setDetails(null);
    if (!center || rel || load.state !== 'ready') return undefined;
    let cancelled = false;
    getDetails(center).then((d) => { if (!cancelled) setDetails(d); }, () => {});
    return () => { cancelled = true; };
  }, [center, rel, load.state]);

  const rowOf = useMemo(() => {
    if (!search) return () => null;
    const { col, byId } = search;
    return (id) => {
      const r = byId.get(id);
      return r ? { id, en: r[col.en], ru: r[col.ru], level: r[col.level], lsrc: col.lsrc != null ? r[col.lsrc] : undefined, fine: col.fine != null ? r[col.fine] : null, pos: r[col.pos] } : null;
    };
  }, [search]);

  const lemmaToId = useMemo(() => {
    if (!search) return () => null;
    return (lemma) => search.byLemma.get(normalize(lemma))?.[search.col.id] ?? null;
  }, [search]);

  const getEdges = useMemo(() => {
    if (rel) return (id) => relEdgesOf(rel, id);
    return (id) => fallbackEdges(gGraph, id, id === center ? { details, lemmaToId } : { lemmaToId });
  }, [rel, gGraph, details, lemmaToId, center]);

  const ego = useMemo(() => {
    if (!center || load.state !== 'ready') return null;
    return buildEgo(center, getEdges, {
      depth: Number(depth),
      maxFirst: roomy ? 24 : 14,
      maxSecond: light ? 8 : roomy ? 24 : 10,
      kinds,
    });
  }, [center, getEdges, depth, kinds, roomy, light, load.state]);
  const pos = useMemo(() => (ego ? layoutEgo(ego, { iterations: light ? 64 : 160 }) : null), [ego, light]);
  const present = useMemo(() => (ego ? kindsIn(ego) : []), [ego]);

  // ---- size of the drawing area (the SVG is 1 : 1 with CSS pixels, so type stays readable)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(() => setSize({ w: Math.max(240, el.clientWidth), h: Math.max(240, el.clientHeight) }));
    ro.observe(el);
    setSize({ w: Math.max(240, el.clientWidth), h: Math.max(240, el.clientHeight) });
    return () => ro.disconnect();
  }, [load.state, Boolean(center)]);

  // ---- pan / zoom without re-rendering
  const applyView = () => {
    const v = view.current;
    gRef.current?.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.k})`);
  };
  useEffect(() => { view.current = { x: 0, y: 0, k: 1 }; applyView(); }, [center]);
  const zoomBy = (f, cx = size.w / 2, cy = size.h / 2) => {
    const v = view.current;
    const k = Math.min(4, Math.max(0.5, v.k * f));
    view.current = { k, x: cx - (cx - v.x) * (k / v.k), y: cy - (cy - v.y) * (k / v.k) };
    applyView();
  };
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [load.state, size.w, size.h, Boolean(center)]);
  const drag = useRef(null);
  const onPointerDown = (e) => {
    if (e.target.closest?.('.sem-node')) return;
    drag.current = { x: e.clientX, y: e.clientY, vx: view.current.x, vy: view.current.y };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    view.current = { ...view.current, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y };
    applyView();
  };
  const onPointerUp = () => { drag.current = null; };

  // ---- navigation
  const go = (id) => {
    if (!id || id === center) return;
    const next = pushTrail(trail, at, id);
    setTrail(next.trail);
    setAt(next.at);
    setHover(null);
    try {
      const h = `#/map?mode=semantic&w=${encodeURIComponent(id)}`;
      if (window.location.hash.startsWith('#/map')) window.history.replaceState(window.history.state, '', h);
    } catch { /* URL sync is optional */ }
  };
  const jump = (k) => { setAt(k); setHover(null); };
  const pickFromSearch = (id) => go(id);
  const toggleKind = (kind) => {
    const next = new Set(kinds || []);
    if (next.has(kind)) next.delete(kind); else next.add(kind);
    setKinds(next.size ? next : null);
  };

  // ---- rendering helpers
  const nodeInfo = (n) => {
    const row = rowOf(n.id);
    if (row) return { en: row.en, ru: firstRu(row.ru), level: row.level, lsrc: row.lsrc, fine: row.fine, word: true };
    if (n.phrase) return { en: n.phrase, ru: firstRu(n.ru), level: null, word: false };
    return { en: headwordOf(n.id), ru: '', level: gGraph?.index.has(n.id) ? levelCode(gGraph.level[gGraph.index.get(n.id)]) : null, word: Boolean(gGraph?.index.has(n.id)) };
  };
  const R = Math.max(0.65, ...Array.from(pos?.values() ?? [], p => Math.max(Math.abs(p.x), Math.abs(p.y)))) * 1.1;
  const usableW = Math.max(260, size.w - (wide ? 340 + 36 : 0)); // the side panel (340 px) covers the right part of the stage
  const cx0 = usableW / 2;
  const sx = (cx0 - (roomy ? 90 : 60)) / R;
  const sy = Math.max(35, size.h / 2 - 90) / R;
  const at2 = (id) => {
    const p = pos?.get(id);
    return p ? { x: cx0 + p.x * sx, y: size.h / 2 + p.y * sy } : { x: cx0, y: size.h / 2 };
  };
  // Don't stack translations on top of a neighbouring label. A hidden label
  // is restored on hover or keyboard focus; the side list always has all links.
  const labels = new Set(), boxes = [];
  for (const n of [...(ego?.nodes ?? [])].sort((a,b) => a.ring-b.ring)) {
    const {x,y} = at2(n.id);
    const info = nodeInfo(n);
    const half = Math.max(info.en.length, labelRu && n.ring < 2 ? info.ru?.length || 0 : 0) * 4.4 + 8;
    if (n.ring && boxes.some(b => Math.abs(x-b.x)<half+b.half && Math.abs(y-b.y)<(labelRu ? 65 : 48))) continue;
    labels.add(n.id);
    boxes.push({x,y,half});
  }
  const nodeById = useMemo(() => new Map((ego?.nodes ?? []).map((n) => [n.id, n])), [ego]);
  const near = useMemo(() => {
    if (!hover || !ego) return null;
    const s = new Set([hover]);
    for (const e of ego.edges) { if (e.a === hover) s.add(e.b); if (e.b === hover) s.add(e.a); }
    return s;
  }, [hover, ego]);

  const centerInfo = center && ego ? nodeInfo(nodeById.get(center) ?? { id: center }) : null;

  if (load.state === 'loading') {
    return <div class="map-stage map-stage--sem" data-theme="dark"><div class="map-state"><div class="map-state__box"><Spinner size={28} /><p>Загружаем связи слов…</p></div></div></div>;
  }
  if (load.state === 'error') {
    return <div class="map-stage map-stage--sem" data-theme="dark"><div class="map-state"><ErrorState error={load.error} onRetry={() => setNonce((n) => n + 1)} /></div></div>;
  }

  const searchBox = (
    <MapSearch
      inGraph={(id) => Boolean(rowOf(id))}
      onPick={pickFromSearch}
      label="Найти слово для смысловой карты"
      placeholder="Найти слово: door или дверь"
    />
  );

  if (!center) {
    return (
      <div class="map-sem-start">
        <p class="map-head__lead">Выбери слово — покажем, с чем оно связано по смыслу: общее и частное, части, ассоциации, синонимы, антонимы, коллокации.</p>
        <div class="map-sem-start__search">{searchBox}</div>
        <div class="map-filters__chips">
          {SUGGEST.map((w) => {
            const id = lemmaToId(w);
            return id ? <Chip key={w} onClick={() => go(id)}>{w}</Chip> : null;
          })}
        </div>
      </div>
    );
  }

  const groups = ego ? SEM_KINDS.map((k) => ({ ...k, items: ego.edges.filter((e) => e.kind === k.kind && (e.a === center || e.b === center)).map((e) => (e.a === center ? e.b : e.a)) })).filter((k) => k.items.length) : [];
  const sourceNote = rel ? null : 'Связи собраны из синонимов, антонимов, однокоренных слов и коллокаций — подробная карта смыслов появится позже.';

  const panel = (
    <aside class="map-panel map-panel--sem" aria-label="Связи слова">
      <div class="map-panel__word">
        <div class="map-panel__head">
          <h2 class="map-panel__headword word" lang="en">{centerInfo?.en}</h2>
          <AudioButton id={center} text={centerInfo?.en ?? ''} variant="soft" />
        </div>
        <div class="map-panel__chips">
          {centerInfo?.level ? <LevelChip level={centerInfo.level} lsrc={centerInfo.lsrc} fine={centerInfo.fine} size="s" /> : null}
        </div>
        {centerInfo?.ru ? <p class="map-panel__ru" lang="ru">{centerInfo.ru}</p> : null}
        <div class="map-panel__actions">
          <Button variant="secondary" icon={BookOpen} href={href(`/word/${encodeURIComponent(center)}`)}>Открыть</Button>
        </div>
      </div>
      <div class="map-panel__links">
        {centerInfo?.en && <Intensity word={centerInfo.en} compact/>}
        <h3 class="map-panel__subtitle">Связи</h3>
        {groups.length === 0 && <p class="muted map-panel__none">У этого слова пока нет смысловых связей.</p>}
        <div class="map-conn">
          {groups.map((grp) => (
            <section key={grp.kind} class="map-conn__group" aria-label={grp.label}>
              <h4 class="map-conn__title">
                <span class={`map-conn__swatch sem-swatch--${grp.kind}`} aria-hidden="true" />
                {grp.label}
                <span class="map-conn__count tabular">{grp.items.length}</span>
              </h4>
              <ul class="map-conn__list" role="list">
                {grp.items.map((id) => {
                  const info = nodeInfo(nodeById.get(id) ?? { id });
                  return (
                    <li key={id}>
                      {info.word
                        ? <button type="button" class="map-conn__word word" lang="en" onClick={() => go(id)} title={info.ru || undefined}>{info.en}</button>
                        : <span class="map-conn__word word" lang="en">{info.en}</span>}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </aside>
  );

  return (
    <div class="map-sem">
      <nav class="map-crumbs" aria-label="Путь по словам">
        <ol>
          {trail.map((id, k) => (
            <li key={`${id}-${k}`}>
              {k > 0 && <ChevronRight class="map-crumbs__sep" aria-hidden="true" />}
              <button type="button" class={k === at ? 'map-crumbs__item is-current' : 'map-crumbs__item'} aria-current={k === at ? 'step' : undefined} onClick={() => jump(k)}>
                {rowOf(id)?.en ?? headwordOf(id)}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <div class={wide ? 'map-stage map-stage--sem has-panel' : 'map-stage map-stage--sem'} data-theme="dark">
        <div
          ref={wrapRef}
          class="map-canvas map-canvas--sem"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {ego && (
            <svg class={near ? 'sem-svg has-hover' : 'sem-svg'} width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`} role="group" aria-label={`Смысловая карта слова «${centerInfo?.en}»`}>
              <defs>
                {SEM_KIND_KEYS.map((k) => (
                  <marker key={k} id={`${markerId}-${k}`} class={`sem-marker sem-marker--${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M0 1 L10 5 L0 9 z" />
                  </marker>
                ))}
              </defs>
              <g ref={gRef}>
                <g class="sem-edges">
                  {ego.edges.map((e) => {
                    const a = at2(e.a);
                    const b = at2(e.b);
                    const ra = R_NODE[nodeById.get(e.a)?.ring ?? 1] + 2;
                    const rb = R_NODE[nodeById.get(e.b)?.ring ?? 1] + 2;
                    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
                    const ux = (b.x - a.x) / len;
                    const uy = (b.y - a.y) / len;
                    const from = e.from === e.b ? 'b' : e.from === e.a ? 'a' : null;
                    const dim = near && !(near.has(e.a) && near.has(e.b) && (e.a === hover || e.b === hover));
                    return (
                      <line
                        key={`${e.a}|${e.b}|${e.type}`}
                        class={`sem-edge sem-edge--${e.kind}${dim ? ' is-dim' : ''}`}
                        x1={a.x + ux * ra}
                        y1={a.y + uy * ra}
                        x2={b.x - ux * rb}
                        y2={b.y - uy * rb}
                        stroke-width={1.2 + e.w * 1.4}
                        marker-end={from === 'a' ? `url(#${markerId}-${e.kind})` : undefined}
                        marker-start={from === 'b' ? `url(#${markerId}-${e.kind})` : undefined}
                      />
                    );
                  })}
                </g>
                <g class="sem-nodes">
                  {ego.nodes.map((n) => {
                    const p = at2(n.id);
                    const info = nodeInfo(n);
                    const lvl = info.level && /^[ABC][12]$/.test(info.level) ? info.level.toLowerCase() : 'x';
                    const isDim = near && !near.has(n.id);
                    const r = R_NODE[n.ring];
                    const clickable = info.word && n.ring !== 0;
                    const label = labelRu && info.ru && n.ring <= 1 ? `${info.en} · ${info.ru}` : info.en;
                    return (
                      <g
                        key={n.id}
                        class={`sem-node sem-node--r${n.ring}${isDim ? ' is-dim' : ''}${info.word ? '' : ' is-phrase'}`}
                        style={{ transform: `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)` }}
                        role={clickable ? 'button' : undefined}
                        tabIndex={clickable ? 0 : undefined}
                        aria-label={clickable ? `Перейти к слову «${info.en}»${info.ru ? `, ${info.ru}` : ''}` : undefined}
                        onClick={clickable ? () => go(n.id) : undefined}
                        onKeyDown={clickable ? (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(n.id); } } : undefined}
                        onPointerEnter={() => setHover(n.id)}
                        onPointerLeave={() => setHover(null)}
                        onFocus={() => setHover(n.id)}
                        onBlur={() => setHover(null)}
                      >
                        <circle r={r} class="sem-node__dot" style={{ fill: `var(--level-${lvl})` }} />
                        {n.ring === 0 && <circle r={r + 6} class="sem-node__halo" />}
                        <title>{label}</title>
                        {(labels.has(n.id) || hover === n.id) && <text class="sem-node__label word" lang="en" y={r + 17} text-anchor="middle">
                          {info.en}
                          {labelRu && info.ru && n.ring <= 1 && <tspan lang="ru" x="0" dy="1.25em" font-size="0.9em">{info.ru}</tspan>}
                        </text>}
                      </g>
                    );
                  })}
                </g>
              </g>
            </svg>
          )}
          {ego && ego.edges.length === 0 && (
            <div class="map-state map-state--soft">
              <EmptyState icon={Network} title="У этого слова нет связей" text="Попробуй другое слово или переключись на «Все слова»." />
            </div>
          )}
        </div>

        <div class="map-top">
          <div class="map-search-wrap">{searchBox}</div>
        </div>

        <div class="map-bottom map-bottom--sem">
          <section class="map-legend is-open" aria-label="Легенда смысловой карты">
            <div class="map-legend__body">
              <ul class="map-legend__list" role="list">
                {SEM_KINDS.filter((k) => present.some((p) => p.kind === k.kind) || kinds?.has(k.kind)).map((k) => {
                  const cnt = present.find((p) => p.kind === k.kind)?.count ?? 0;
                  const on = Boolean(kinds?.has(k.kind));
                  return (
                    <li key={k.kind} class="map-legend__row">
                      <button type="button" class={on ? 'map-legend__pick is-active' : 'map-legend__pick'} aria-pressed={on} title={`${k.hint}. Нажми, чтобы показать только эти связи`} onClick={() => toggleKind(k.kind)}>
                        <span class={`map-legend__line sem-swatch--${k.kind}`} aria-hidden="true" />
                        <span class="map-legend__label">{k.label}</span>
                        <span class="map-legend__count tabular">{cnt}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {sourceNote && <p class="map-legend__hint">{sourceNote}</p>}
            </div>
          </section>
        </div>

        <ZoomControls onIn={() => zoomBy(1.4)} onOut={() => zoomBy(1 / 1.4)} onReset={() => { view.current = { x: 0, y: 0, k: 1 }; applyView(); }} />
        {wide && panel}
      </div>

      <div class="map-sem-tools">
        <Segmented label="Глубина" options={DEPTHS} value={depth} onChange={setDepth} size="s" />
        <Segmented label="Подписи" options={[{ value: 'en', label: 'English' }, { value: 'ru', label: 'English + русский' }]} value={labelRu ? 'ru' : 'en'} onChange={(v) => setLabelRu(v === 'ru')} size="s" />
      </div>
      {!wide && panel}
    </div>
  );
}
