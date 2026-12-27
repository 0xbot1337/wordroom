// Diagrams of the exam tasks (content/exams/README.md, passages[].chart): lines, bars, stacked bars, pies, a process
// and a map. Drawn at the real width of the column, so labels keep their size on a phone. Numbers are also a table.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { cx } from '../../components/index.js';
import { formatTick, lastLabels, niceTicks, pieArc, placeOf, planLabels, wrapLabel } from './chart-math.js';
import { Txt } from './text.jsx';
import './exam-chart.css';

const useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;

function useWidth(fallback = 560) {
  const ref = useRef(null);
  const [width, setWidth] = useState(fallback);
  useIso(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => { const w = Math.round(el.clientWidth); if (w > 0) setWidth(w); };
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

const tone = (i) => ({ '--c': `var(--chart-${(i % 8) + 1})` });

function Legend({ names, line, gloss }) {
  if (names.length < 2) return null;
  return <ul class={cx('xch__legend', line && 'xch__legend--line')}>{names.map((n, i) => <li key={n}><i style={tone(i)} aria-hidden="true" /><Txt text={n} gloss={gloss} /></li>)}</ul>;
}

function Numbers({ head, rows, gloss }) {
  return (
    <details class="xch__numbers">
      <summary>Те же данные в таблице</summary>
      <div class="lx-table-wrap">
        <table class="lx-table exm-passage__table">
          <thead><tr>{head.map((h, i) => <th key={i} scope="col">{h ? <Txt text={h} gloss={gloss} /> : <span class="visually-hidden">Показатель</span>}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => (j ? <td key={j}>{c}</td> : <th key={j} scope="row"><Txt text={String(c)} gloss={gloss} /></th>))}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}

// ---------------------------------------------------------------- lines and columns
function Plot({ chart, gloss }) {
  const [ref, width] = useWidth();
  const [at, setAt] = useState(null);
  // After a tap the values stay until the next tap somewhere else.
  useEffect(() => {
    if (at == null) return undefined;
    const away = (e) => { if (!ref.current?.contains(e.target)) setAt(null); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [at == null]);
  const { kind, x, series, unit = '' } = chart;
  const stacked = kind === 'stacked';
  const line = kind === 'line';
  const totals = x.map((_, i) => series.reduce((n, s) => n + (Number(s.values[i]) || 0), 0));
  const top = stacked ? Math.max(...totals) : Math.max(...series.flatMap((s) => s.values.map(Number)));
  const ticks = niceTicks(top, chart.max);
  const max = ticks.at(-1);
  const ends = line && width >= 520 && series.length > 1 ? lastLabels(series.map((s) => s.values.at(-1)), max, 220) : null;
  const left = 14 + Math.max(...ticks.map((t) => formatTick(t).length)) * 7;
  const right = 12;
  const plotW = Math.max(120, width - left - right);
  const step = line ? plotW / Math.max(1, x.length - 1) : plotW / x.length;
  const every = Math.max(1, Math.ceil(((Math.max(...x.map((l) => String(l).length)) * 6.4) + 10) / (line ? step : step * 2.2)));
  const labels = x.map((l) => (line ? [String(l)] : wrapLabel(String(l), Math.max(4, Math.floor(step / 6.6)))));
  const bottom = 12 + 15 * Math.max(...labels.map((l) => l.length));
  const height = 236 + bottom;
  const y = (v) => 12 + (220 * (1 - v / max));
  const cx0 = (i) => (line ? left + i * step : left + (i + 0.5) * step);
  const band = Math.min(24, (step * 0.72) / (stacked ? 1 : series.length));
  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * width - left;
    setAt(Math.min(x.length - 1, Math.max(0, line ? Math.round(px / step) : Math.floor(px / step))));
  };
  return (
    <div class="xch__plot" ref={ref}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false" onPointerMove={pick} onPointerDown={pick} onPointerLeave={(e) => { if (e.pointerType !== 'touch') setAt(null); }}>
        {ticks.map((t) => <g key={t}><line class={t ? 'xch__grid' : 'xch__base'} x1={left} x2={width - right} y1={y(t)} y2={y(t)} /><text class="xch__tick" x={left - 7} y={y(t) + 4} text-anchor="end">{formatTick(t)}</text></g>)}
        {labels.map((l, i) => ((i % every === 0 || !line) && <text key={i} class="xch__tick" x={cx0(i)} y={y(0) + 17} text-anchor={line && i === 0 ? 'start' : line && i === x.length - 1 ? 'end' : 'middle'}>{l.map((row, k) => <tspan key={k} x={cx0(i)} dy={k ? 15 : 0}>{row}</tspan>)}</text>))}
        {at != null && line && <line class="xch__cross" x1={cx0(at)} x2={cx0(at)} y1={12} y2={y(0)} />}
        {at != null && !line && <rect class="xch__band" x={left + at * step} width={step} y={12} height={220} />}
        {line ? series.map((s, si) => (
          <g key={s.name} style={tone(si)}>
            <polyline class="xch__line" points={s.values.map((v, i) => `${cx0(i)},${y(v)}`).join(' ')} />
            {s.values.map((v, i) => ((x.length < 12 || i === at) && <circle key={i} class="xch__dot" cx={cx0(i)} cy={y(v)} r={i === at ? 5 : 4} />))}
            {ends?.[si] != null && <text class="xch__end" x={width - right - 6} y={ends[si] + 4} text-anchor="end">{s.name}</text>}
          </g>
        )) : x.map((_, i) => {
          let floor = 0;
          return series.map((s, si) => {
            const v = Number(s.values[i]) || 0;
            const x0 = stacked ? cx0(i) - band / 2 : cx0(i) - (band * series.length) / 2 + si * band;
            const y1 = y(floor + v);
            const h = Math.max(0, y(floor) - y1 - (stacked && si ? 2 : 0));
            if (stacked) floor += v;
            const r = Math.min(4, h, band / 2);
            const w = band - (stacked ? 0 : 2);
            const roof = !stacked || si === series.length - 1;
            return <path key={`${i}-${si}`} class="xch__bar" style={tone(si)} d={roof ? `M${x0},${y1 + h}V${y1 + r}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}V${y1 + h}Z` : `M${x0},${y1 + h}V${y1}h${w}V${y1 + h}Z`} />;
          });
        })}
      </svg>
      {at != null && (
        <div class="xch__tip" style={{ left: `${Math.min(Math.max(cx0(at), 90), width - 90)}px` }}>
          <strong>{x[at]}</strong>
          {series.map((s, i) => <span key={s.name}><i style={tone(i)} />{s.name}: {formatTick(s.values[at])}{unit === '%' ? '%' : ''}</span>)}
        </div>
      )}
      <Legend names={series.map((s) => s.name)} line={line} gloss={gloss} />
      <Numbers head={['', ...x.map(String)]} rows={series.map((s) => [s.name, ...s.values.map(formatTick)])} gloss={gloss} />
    </div>
  );
}

// ---------------------------------------------------------------- shares
function Pies({ chart, gloss }) {
  const names = [...new Set(chart.pies.flatMap((p) => p.slices.map((s) => s.name)))];
  return (
    <div>
      <div class="xch__pies">
        {chart.pies.map((p) => {
          const total = p.slices.reduce((n, s) => n + s.value, 0);
          let from = 0;
          return (
            <figure key={p.title} class="xch__pie">
              <svg viewBox="0 0 200 200" aria-hidden="true" focusable="false">
                {p.slices.map((s) => {
                  const a = from / total; from += s.value; const b = from / total; const mid = (a + b) * Math.PI - Math.PI / 2;
                  const share = s.value / total;
                  return (
                    <g key={s.name} style={tone(names.indexOf(s.name))}>
                      <path class="xch__slice" d={pieArc(100, 100, 94, a, b)}><title>{`${s.name}: ${s.value}${chart.unit === '%' ? '%' : ''}`}</title></path>
                      {share >= 0.07 && <text class="xch__share" x={100 + 62 * Math.cos(mid)} y={100 + 62 * Math.sin(mid) + 5} text-anchor="middle">{s.value}{chart.unit === '%' ? '%' : ''}</text>}
                    </g>
                  );
                })}
              </svg>
              <figcaption><Txt text={p.title} gloss={gloss} /></figcaption>
            </figure>
          );
        })}
      </div>
      <Legend names={names} gloss={gloss} />
      <Numbers head={['', ...chart.pies.map((p) => p.title)]} rows={names.map((n) => [n, ...chart.pies.map((p) => p.slices.find((s) => s.name === n)?.value ?? '–')])} gloss={gloss} />
    </div>
  );
}

// ---------------------------------------------------------------- a process and a map
const Process = ({ chart, gloss }) => (
  <ol class={cx('xch__steps', chart.cycle && 'xch__steps--cycle')}>
    {chart.steps.map((s, i) => <li key={i}><Txt as="strong" text={s.name} gloss={gloss} />{s.text && <Txt as="span" text={s.text} gloss={gloss} />}</li>)}
  </ol>
);

function Plan({ plan, gloss }) {
  const [ref, width] = useWidth(320);
  const k = width / plan.w;
  const labels = planLabels(plan.shapes, k);
  const far = plan.shapes.map((s, i) => ({ name: s.name, key: labels[i]?.key })).filter((s) => s.key);
  const wide = (s) => s.w >= plan.w * 0.9 || s.h >= plan.h * 0.9; // a road or a river crosses the whole plan
  return (
    <figure class="xch__plan" ref={ref}>
      <figcaption>
        <Txt text={plan.title} gloss={gloss} />
        <span class="xch__north"><svg viewBox="0 0 12 20" width="12" height="20" aria-hidden="true"><path d="M6 0 L11 18 L6 14 L1 18 Z" /></svg><span class="visually-hidden">север сверху, </span>N</span>
      </figcaption>
      <svg width={width} height={plan.h * k} viewBox={`0 0 ${width} ${plan.h * k}`} aria-hidden="true" focusable="false">
        {plan.shapes.map((s, i) => (
          <g key={i} class={`xch__shape xch__shape--${s.kind}`}>
            <rect x={s.x * k} y={s.y * k} width={s.w * k} height={s.h * k} rx={s.kind === 'green' || s.kind === 'water' ? 10 : 2} />
          </g>
        ))}
        {labels.map((l, i) => l && <text key={`l${i}`} class="xch__name" x={l.x} y={l.y} text-anchor="middle">{l.text}</text>)}
      </svg>
      <ul class="visually-hidden" lang="en" aria-label="What is on the plan">
        {plan.shapes.filter((s) => s.name).map((s, i) => <li key={i}>{s.name}: {wide(s) ? `across the plan, ${s.w > s.h ? 'west to east' : 'north to south'}` : placeOf(s, plan)}</li>)}
      </ul>
      {far.length > 0 && <ul class="xch__key" role="list">{far.map((s) => <li key={s.key}><b>{s.key}</b> <Txt text={s.name} gloss={gloss} /></li>)}</ul>}
    </figure>
  );
}

/** One diagram of a task. `gloss` makes the words of legends, steps and tables open in the dictionary; `heading`: the title already above it. */
export function ExamChart({ chart, gloss = true, heading = null }) {
  const title = chart.title === heading ? null : chart.title;
  const unit = chart.kind === 'process' || chart.kind === 'map' ? null : chart.unit === '%' ? 'per cent' : chart.unit;
  return (
    <figure class="xch" aria-label={chart.title ?? 'Диаграмма к заданию'}>
      {(title || unit) && <figcaption class="xch__title">{title && <Txt text={title} gloss={gloss} />}{unit && <span class="xch__unit">{unit}</span>}</figcaption>}
      {['line', 'bar', 'stacked'].includes(chart.kind) && <Plot chart={chart} gloss={gloss} />}
      {chart.kind === 'pie' && <Pies chart={chart} gloss={gloss} />}
      {chart.kind === 'process' && <Process chart={chart} gloss={gloss} />}
      {chart.kind === 'map' && <div class="xch__plans">{chart.plans.map((p) => <Plan key={p.title} plan={p} gloss={gloss} />)}</div>}
    </figure>
  );
}
