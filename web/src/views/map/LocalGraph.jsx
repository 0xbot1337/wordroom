// Neighbourhood graph of one word for the word page (contract: default export LocalGraph({ id })).
// A light SVG (no WebGL): the word in the centre, its connections around it, optionally a
// second step. Clicking a word opens its page. graph.json (~0.5 MB gz, ARCHITECTURE §9: «loaded
// only on the Map page») is loaded only when the learner asks for it («Показать связи»), unless
// it is already in memory from the map. Below the picture: the same connections as a grouped list of links —
// the accessible way through the graph.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Waypoints } from 'lucide-preact';
import { Button, ErrorState, Segmented, Spinner } from '../../components/index.js';
import { navigate, href } from '../../lib/router.js';
import { LEVELS, countLabel } from '../../lib/labels.js';
import { levelCode, headwordOf, EDGE_TYPE_LABELS } from './graph-data.js';
import { cachedGraph, loadParsedGraph } from './graph-store.js';
import { layoutLocal, VIEW } from './local-layout.js';
import { ConnectionGroups } from './WordPanel.jsx';
import './map.css';

const LINK_FORMS = ['связь', 'связи', 'связей'];
const DEPTHS = [
  { value: 1, label: 'Соседи' },
  { value: 2, label: 'Два шага' },
];

export const wordPath = (id) => `/word/${encodeURIComponent(id)}`;

/** The parsed graph: at once when already loaded (or `auto`), otherwise after load() is called. */
function useGraphOnDemand(auto) {
  const [state, setState] = useState(() => ({ g: cachedGraph() ?? null, error: null, requested: Boolean(auto || cachedGraph()) }));
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (state.g || !state.requested) return undefined;
    let alive = true;
    loadParsedGraph().then(
      (g) => { if (alive) setState({ g, error: null, requested: true }); },
      (error) => { if (alive) setState({ g: null, error, requested: true }); },
    );
    return () => { alive = false; };
  }, [nonce, state.requested]);
  return {
    ...state,
    load: () => setState((s) => ({ ...s, requested: true })),
    retry: () => { setState({ g: null, error: null, requested: true }); setNonce((n) => n + 1); },
  };
}

/** Width of an element, tracked with ResizeObserver (0 until measured). */
function useWidth(ref) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => setW(Math.round(el.clientWidth || 0));
    read();
    if (typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return w;
}

/** SVG box in CSS pixels: labels keep a readable size on phones instead of shrinking. */
export function viewBox(width) {
  const w = Math.max(300, Math.min(800, Math.round((width || VIEW.w) / 20) * 20));
  const h = w < 520 ? Math.round(w * 0.95) : Math.round(Math.min(420, Math.max(340, w * 0.58)));
  return { w, h };
}

export default function LocalGraph({ id, depth: depthProp, onNavigate, auto = false }) {
  const rootRef = useRef(null);
  const { g, error, retry, requested, load } = useGraphOnDemand(auto);
  const [depth, setDepth] = useState(depthProp ?? 1);
  const [hover, setHover] = useState(-1);
  const width = useWidth(rootRef);
  const box = viewBox(width);
  const i = g ? g.index.get(id) : undefined;
  const layout = useMemo(() => (g && i != null ? layoutLocal(g, i, { depth, ...box }) : null), [g, i, depth, box.w, box.h]);
  const go = (wid) => (onNavigate ? onNavigate(wid) : navigate(wordPath(wid)));
  const en = headwordOf(id);

  let body;
  if (error) {
    body = <ErrorState error={error} title="Связи не загрузились" onRetry={retry} />;
  } else if (!g && !requested) {
    body = (
      <div class="local-graph__wait">
        <Button variant="secondary" icon={Waypoints} onClick={load}>Показать связи</Button>
        <p class="muted">Загрузим карту слов (около 500 КБ) и покажем соседей «{en}».</p>
      </div>
    );
  } else if (!g) {
    body = (
      <div class="local-graph__wait">
        <Spinner size={20} label="Загружаем связи слова" />
      </div>
    );
  } else if (i == null || !layout || layout.nodes.length <= 1) {
    body = <p class="muted local-graph__none">У слова «{en}» пока нет связей на карте.</p>;
  } else {
    const hovered = hover >= 0 ? hover : -1;
    const near = new Set();
    if (hovered >= 0) {
      near.add(hovered);
      for (const e of layout.edges) {
        if (e.a === hovered) near.add(e.b);
        if (e.b === hovered) near.add(e.a);
      }
    }
    const shown = layout.nodes.length - 1;
    const label = `Связи слова ${en}: ${countLabel(layout.ring1Total, LINK_FORMS)}. Список связей ниже.`;
    body = (
      <>
        <div class="local-graph__stage" data-theme="dark">
          <svg
            class="local-graph__svg"
            viewBox={`0 0 ${layout.w} ${layout.h}`}
            role="img"
            aria-label={label}
            onMouseLeave={() => setHover(-1)}
          >
            <g class="local-graph__edges">
              {layout.edges.map((e) => {
                const on = hovered >= 0 && (e.a === hovered || e.b === hovered);
                const dim = hovered >= 0 && !on;
                return (
                  <line
                    key={`${e.a}-${e.b}`}
                    class={`local-graph__edge local-graph__edge--${e.type}${on ? ' is-on' : ''}${dim ? ' is-dim' : ''}`}
                    x1={e.x1}
                    y1={e.y1}
                    x2={e.x2}
                    y2={e.y2}
                  />
                );
              })}
            </g>
            <g class="local-graph__nodes">
              {layout.nodes.map((n) => {
                const lv = levelCode(g.level[n.i], LEVELS);
                const dim = hovered >= 0 && !near.has(n.i);
                const cls = `local-graph__node local-graph__node--r${n.ring}${dim ? ' is-dim' : ''}${n.i === hovered ? ' is-on' : ''}`;
                return (
                  <g
                    key={n.id}
                    class={cls}
                    style={{ '--node-color': `var(--level-${lv === 'X' ? 'x' : lv.toLowerCase()})` }}
                    onMouseEnter={() => setHover(n.i)}
                    onClick={n.ring === 0 ? undefined : () => go(n.id)}
                  >
                    <title>{n.ring === 0 ? n.en : `${n.en}: открыть слово`}</title>
                    <circle class="local-graph__hit" cx={n.x} cy={n.y} r={Math.max(16, n.r + 10)} />
                    <circle class="local-graph__dot" cx={n.x} cy={n.y} r={n.r} />
                    <text class="local-graph__label" x={n.lx} y={n.ly} text-anchor={n.anchor} lang="en">{n.en}</text>
                  </g>
                );
              })}
            </g>
          </svg>
          <ul class="local-graph__key" aria-hidden="true">
            {[...new Set(layout.edges.map((e) => e.type))].map((t) => (
              <li key={t}><span class={`map-conn__swatch map-conn__swatch--${t}`} />{EDGE_TYPE_LABELS[t]?.group ?? t}</li>
            ))}
          </ul>
        </div>
        {(layout.ring1Total > shown && depth === 1) && (
          <p class="local-graph__note muted">На схеме {countLabel(shown, ['слово', 'слова', 'слов'])} из {layout.ring1Total}, все связи — в списке.</p>
        )}
        <div class="local-graph__list">
          <ConnectionGroups g={g} i={i} linkFor={(it) => href(wordPath(it.id))} headingLevel={3} limit={16} />
        </div>
      </>
    );
  }

  const hasLinks = Boolean(layout && layout.nodes.length > 1);
  return (
    <section ref={rootRef} class="local-graph" aria-label={`Связи слова ${en}`}>
      <div class="local-graph__head">
        <h2 class="local-graph__title">
          Связи
          {hasLinks && <span class="muted tabular local-graph__count">{countLabel(layout.ring1Total, LINK_FORMS)}</span>}
        </h2>
        <div class="local-graph__tools">
          {hasLinks && <Segmented label="Сколько шагов показать" options={DEPTHS} value={depth} onChange={setDepth} size="s" />}
          <Button variant="ghost" icon={Waypoints} href={href(`/map/${encodeURIComponent(id)}`)}>На карте</Button>
        </div>
      </div>
      {body}
    </section>
  );
}
