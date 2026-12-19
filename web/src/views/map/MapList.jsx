// The same nodes and filters as the canvas. Only mount one page, even on a large dictionary.
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Button, LevelChip } from '../../components/index.js';
import { countLabel } from '../../lib/labels.js';
import { normalize } from '../../lib/normalize.js';
import { headwordOf, levelCode } from './graph-data.js';
import { PHRASAL_KINDS } from './phrasal-data.js';

const PAGE_SIZE = 24;
const LINKS = ['связь', 'связи', 'связей'];
const nameOf = (g, i) => g.labels?.[i] ?? headwordOf(g.ids[i]);

export function MapList({ listRef, g, vis, filters, query, selected, statusLabelOf, onSelect, onReset }) {
  const ownRef = useRef(null);
  const box = listRef ?? ownRef;
  const [page, setPage] = useState(0);
  // Loading translations changes visibility masks without changing the learner’s filters.
  useLayoutEffect(() => {
    setPage(0);
    if (box.current) box.current.scrollTop = 0;
  }, [g, filters, query]);
  const ordered = useMemo(() => {
    const collator = new Intl.Collator('en');
    const names = g.ids.map((_, i) => nameOf(g, i));
    return names.map((_, i) => i).sort((a, b) => collator.compare(names[a], names[b]));
  }, [g]);
  const searchText = useMemo(() => g.ids.map((_, i) => normalize(
    `${nameOf(g, i)}\n${g.meta?.translations[i] ?? g.entryOf?.get(i)?.ru ?? ''}`
  )), [g, g.meta]);
  const rows = useMemo(() => {
    const q = normalize(query);
    return ordered.filter((i) => vis.nodeVisible(i) && (!q || searchText[i].includes(q)));
  }, [ordered, vis, query, searchText]);
  const pages = Math.ceil(rows.length / PAGE_SIZE);
  const current = Math.max(0, Math.min(page, pages - 1));
  const start = current * PAGE_SIZE;
  const onRowKey = (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const buttons = [...box.current.querySelectorAll('button')];
    const index = buttons.indexOf(event.target);
    if (index < 0) return;
    const next = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: buttons.length - 1 }[event.key];
    if (next == null) return;
    event.preventDefault();
    buttons[next]?.focus();
  };
  const move = (p) => {
    setPage(p);
    box.current.scrollTop = 0;
    box.current.focus();
  };
  return (
    <section class="map-list" aria-label={g.isPhrasal ? 'Фразовые глаголы, частицы и глаголы' : 'Список слов'}>
      <div class="map-list__nav">
        <p role="status" aria-atomic="true" class="tabular">{rows.length
          ? `${start + 1}–${Math.min(start + PAGE_SIZE, rows.length)} из ${rows.length}`
          : 'Ничего не найдено. Измени запрос или сбрось фильтры.'}</p>
        {pages > 1 && <>
          <Button variant="secondary" disabled={!current} onClick={() => move(current - 1)}>Назад</Button>
          <Button variant="secondary" disabled={current + 1 === pages} onClick={() => move(current + 1)}>Дальше</Button>
        </>}
        {!rows.length && <Button variant="secondary" onClick={onReset}>Показать всё</Button>}
      </div>
      {!!rows.length && (
        <ul class="map-list__rows" ref={box} onKeyDown={onRowKey} tabIndex={-1} role="list" aria-label={`Страница ${current + 1} из ${pages}`}>
          {rows.slice(start, start + PAGE_SIZE).map((i) => {
            let links = 0;
            for (let k = g.adjStart[i]; k < g.adjStart[i + 1]; k++) {
              if (vis.edgeVisible(g.adjEdge[k])) links++;
            }
            const entry = g.entryOf?.get(i);
            const hub = g.isPhrasal && !entry;
            const ru = hub ? (g.kind[i] === PHRASAL_KINDS.particle ? 'Частица' : 'Основной глагол') : entry?.ru ?? g.meta?.translations[i];
            const fine = entry?.fine ?? g.meta?.fineList[g.meta.fine[i]];
            return (
              <li key={g.ids[i]}>
                <button type="button" class="map-list__row" aria-current={i === selected ? 'true' : undefined} onClick={() => onSelect(i)}>
                  <span class="map-list__name">
                    <strong class="word" lang="en">{nameOf(g, i)}</strong>
                    {!hub && <LevelChip level={levelCode(g.level[i])} fine={fine} lsrc={g.meta?.estimated[i] ? 'freq' : undefined} size="s" />}
                  </span>
                  {ru && <span lang="ru">{ru}</span>}
                  <small>{[!hub && statusLabelOf(i), countLabel(links, LINKS)].filter(Boolean).join(', ')}</small>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
