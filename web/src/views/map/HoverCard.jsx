// Hover card of the map: the word under the cursor with its Russian translation. Lives in its own
// signal, so a hover re-renders only this component, never the map view.
import { signal } from '@preact/signals';
import { useRef, useLayoutEffect, useState } from 'preact/hooks';
import { LevelChip } from '../../components/index.js';
import { headwordOf, levelCode } from './graph-data.js';

/** { i, x, y, r } (x, y: node position inside the stage in CSS px) or null. Set by the renderer's onHover. */
export const hoverInfo = signal(null);

const GAP = 12;

/** Pure: where the card goes — right of the node, flipped left / below at the stage edges. */
export function placeCard(pos, size, stage) {
  let x = pos.x + (pos.r || 3) + GAP;
  let y = pos.y - size.h / 2;
  if (x + size.w > stage.w - 8) x = pos.x - (pos.r || 3) - GAP - size.w;
  x = Math.max(8, Math.min(stage.w - size.w - 8, x));
  y = Math.max(8, Math.min(stage.h - size.h - 8, y));
  return { x, y };
}

export function HoverCard({ g, levels, statusLabelOf, stageRef }) {
  const info = hoverInfo.value;
  const ref = useRef(null);
  const [at, setAt] = useState({ x: -999, y: -999 });
  useLayoutEffect(() => {
    if (!info || !ref.current || !stageRef.current) return;
    const stage = stageRef.current.getBoundingClientRect();
    setAt(placeCard(info, { w: ref.current.offsetWidth, h: ref.current.offsetHeight }, { w: stage.width, h: stage.height }));
  }, [info?.i, info?.x, info?.y]);
  if (!info || !g || info.i == null || info.i < 0) return null;
  const i = info.i;
  const kind = g.kind?.[i];
  const entry = g.entryOf?.get(i);
  const en = g.labels?.[i] ?? headwordOf(g.ids[i]);
  const ru = entry ? entry.ru : g.meta?.ru?.[i];
  const level = entry ? entry.level : levelCode(g.level[i], levels);
  const fine = g.meta && g.meta.fine[i] !== 255 ? g.meta.fineList[g.meta.fine[i]] : null;
  const cluster = g.cluster[i] >= 0 ? g.clusters[g.cluster[i]] : null;
  const status = statusLabelOf?.(i);
  return (
    <div ref={ref} class="map-hover" style={{ transform: `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)` }} role="presentation">
      <p class="map-hover__word word" lang="en">{en}</p>
      {ru ? <p class="map-hover__ru">{ru}</p> : null}
      <div class="map-hover__meta">
        {level && level !== 'X' && kind !== 0 && kind !== 1 ? <LevelChip level={level} fine={fine} size="s" /> : null}
        {status ? <span class="map-hover__status">{status}</span> : null}
        {cluster && kind == null ? <span class="map-hover__topic">{cluster}</span> : null}
      </div>
    </div>
  );
}
