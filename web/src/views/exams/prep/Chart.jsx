// A line of one value over time, 0…max, with a range behind it, the numbers on hover or focus and the same numbers in a table.
import { useEffect, useId, useRef, useState } from 'preact/hooks';

/** «2 дек.»: a date short enough for an axis. */
export const shortDay = (ms) => new Date(ms).toLocaleDateString('ru', { day: 'numeric', month: 'short' });

/** points: [{ label, value: number|null, lo?, hi?, note? }] */
export function LineChart({ points, max = 100, unit = '%', label }) {
  const [at, setAt] = useState(null), id = useId(), box = useRef(null), [W, setW] = useState(640), H = 200, L = 40, R = 12, T = 12, B = 28;
  // Drawn in real pixels: a scaled picture would make the words on a phone too small to read.
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (w > 0) setW(w); });
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const x = (i) => L + (points.length < 2 ? 0.5 : i / (points.length - 1)) * (W - L - R), y = (v) => T + (1 - v / max) * (H - T - B);
  const real = points.map((p, i) => ({ ...p, i })).filter((p) => p.value != null), path = (f) => real.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)} ${y(f(p)).toFixed(1)}`).join('');
  if (real.length < 2) return <p class="muted">Для графика нужно хотя бы две точки. Он появится сам.</p>;
  const band = real.every((p) => p.lo != null), cur = at == null ? real.at(-1) : points[at], every = Math.ceil(points.length / (W < 420 ? 3 : 5));
  return (
    <div class="prep-chart" ref={box}>
      <p role="status"><strong>{cur.value == null ? 'нет ответов' : `${Math.round(cur.value)}${unit}`}</strong> <span class="muted">{cur.label}{cur.note ? `, ${cur.note}` : ''}</span></p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}. Числа в таблице ниже.`}>
        {[0, 0.5, 1].map((k) => <g key={k}><line x1={L} x2={W - R} y1={y(k * max)} y2={y(k * max)} stroke="var(--line)" /><text x={L - 8} y={y(k * max) + 4} text-anchor="end" font-size="13" fill="var(--ink-2)">{Math.round(k * max)}</text></g>)}
        {band && <path d={`${path((p) => p.hi)}${[...real].reverse().map((p) => `L${x(p.i).toFixed(1)} ${y(p.lo).toFixed(1)}`).join('')}Z`} fill="var(--accent-soft)" />}
        <path d={path((p) => p.value)} fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" />
        {real.map((p) => <circle key={p.i} cx={x(p.i)} cy={y(p.value)} r={at === p.i ? 6 : 4} fill="var(--accent)" stroke="var(--surface)" stroke-width="2" />)}
        {points.map((p, i) => <g key={i}>{i % every === 0 && <text x={x(i)} y={H - 6} text-anchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'} font-size="13" fill="var(--ink-2)">{p.label}</text>}<rect x={x(i) - (W - L - R) / points.length / 2} y="0" width={(W - L - R) / points.length} height={H} fill="transparent" onPointerEnter={() => setAt(i)} onPointerLeave={() => setAt(null)} onClick={() => setAt(i)} /></g>)}
      </svg>
      <details><summary id={id}>Числа</summary><div class="lx-table-wrap" tabIndex={0} role="region" aria-labelledby={id}><table class="lx-table exm-table"><thead><tr><th scope="col">Когда</th><th scope="col">{label}</th><th scope="col">Подробности</th></tr></thead><tbody>{points.map((p, i) => <tr key={i}><td>{p.label}</td><td>{p.value == null ? 'нет данных' : `${Math.round(p.value)}${unit}`}</td><td>{p.note ?? ''}</td></tr>)}</tbody></table></div></details>
    </div>
  );
}
