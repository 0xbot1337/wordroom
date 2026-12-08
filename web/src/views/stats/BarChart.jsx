// Small token-coloured bar chart: SVG bars + HTML labels, and a table with the same numbers
// (visually hidden by default, shown with `showTable`). Used by «Статистика» and «Сегодня».
import './charts.css';

/**
 * data: [{ key, n, label (axis text, may be ''), title (full text for the table/tooltip), current? }]
 * caption: figure caption (also the table caption)
 * valueHead / labelHead: table column headers
 * showValues: print the number above every bar (short series only)
 * height: plot height in px
 */
export function BarChart({ data = [], caption, labelHead = 'День', valueHead = 'Повторений', showValues = false, showTable = false, chart = true, height = 120, summary, class: className }) {
  const max = Math.max(1, ...data.map((d) => d.n));
  const slot = 10;
  const gap = data.length > 40 ? 1.5 : 2;
  const cols = { gridTemplateColumns: `repeat(${data.length || 1}, minmax(0, 1fr))` };
  return (
    <figure class={['bars', className].filter(Boolean).join(' ')} aria-label={caption}>
      {chart && (<>
      <div class="bars__plot" style={{ height: `${height}px` }}>
        {showValues && (
          <div class="bars__values" style={cols} aria-hidden="true">
            {data.map((d) => (
              <span key={d.key} class="bars__cell"><span class="bars__value" style={{ bottom: `${(d.n / max) * 100}%` }}>{d.n || ''}</span></span>
            ))}
          </div>
        )}
        <svg class="bars__svg" viewBox={`0 0 ${data.length * slot || slot} 100`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
          {data.map((d, i) => {
            const h = d.n ? Math.max(2, (d.n / max) * 100) : 1;
            return (
              <rect
                key={d.key}
                class={d.n ? (d.current ? 'bars__bar bars__bar--current' : 'bars__bar') : 'bars__bar bars__bar--zero'}
                x={i * slot + gap}
                width={slot - 2 * gap}
                y={100 - h}
                height={h}
              >
                <title>{`${d.title ?? d.label}: ${d.n}`}</title>
              </rect>
            );
          })}
        </svg>
      </div>
      <div class="bars__axis" style={cols} aria-hidden="true">
        {data.map((d) => (
          <span key={d.key} class={d.current ? 'bars__tick is-current' : 'bars__tick'}>{d.label}</span>
        ))}
      </div>
      </>)}
      {summary && <p class="visually-hidden">{summary}</p>}
      <div class={showTable ? 'bars__table-wrap' : 'visually-hidden'}>
        <table class="bars__table">
          {caption && <caption class={showTable ? 'visually-hidden' : undefined}>{caption}</caption>}
          <thead>
            <tr><th scope="col">{labelHead}</th><th scope="col">{valueHead}</th></tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.key}><th scope="row">{d.title ?? d.label}</th><td class="tabular">{d.n}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
