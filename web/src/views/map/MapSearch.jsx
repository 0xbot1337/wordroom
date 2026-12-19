// Search box of the map: a combobox over search.json (loaded on first focus). Choosing a word
// jumps the camera to it and opens its card.
import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import { SearchField, LevelChip, Spinner } from '../../components/index.js';
import { getSearch } from '../../lib/data.js';
import { useDebouncedValue } from '../../lib/hooks.js';
import { searchWords } from './graph-data.js';

/**
 * `find(query) → rows` replaces search.json (phrasal map: rows { id, en, ru, level }); `placeholder` / `label` override the texts.
 */
export function MapSearch({ inGraph, onPick, find = null, placeholder = 'Найти слово: happy или счастливый', label = 'Найти слово на карте' }) {
  const [q, setQ] = useState('');
  const [index, setIndex] = useState(null);
  const [localState, setState] = useState('idle'); // idle | loading | ready | error
  const state = find ? 'ready' : localState;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const listId = `map-search-${useId()}`;
  const dq = useDebouncedValue(q, 80);

  const ensureIndex = () => {
    if (state === 'loading' || state === 'ready') return;
    setState('loading');
    getSearch().then((s) => { setIndex(s); setState('ready'); }, () => setState('error'));
  };

  const results = useMemo(() => {
    if (dq !== q) return [];
    if (find) return dq ? find(dq) : [];
    return index && dq ? searchWords(index, dq, inGraph, 8) : [];
  }, [index, dq, q, inGraph, find]);

  const pick = (r) => {
    if (!r) return;
    onPick(r.id);
    setOpen(false);
    setQ(r.en);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => open && results.length ? Math.min(results.length - 1, a + 1) : 0); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (open && results.length) setOpen(false);
      else setQ('');
    }
  };

  const showList = open && q.trim() !== '';
  const activeId = showList && results[active] ? `${listId}-${active}` : undefined;

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' });
  }, [activeId]);

  return (
    <div class="map-search">
      <SearchField
        value={q}
        onInput={(v) => { setQ(v); setActive(0); setOpen(true); ensureIndex(); }}
        onSubmit={() => { if (open) pick(results[active] ?? results[0]); else setOpen(true); }}
        label={label}
        placeholder={placeholder}
        inputRef={inputRef}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={activeId}
        onFocus={ensureIndex}
        onKeyDown={onKeyDown}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      <div class="map-search__pop" hidden={!showList}>
        {state === 'loading' && <p class="map-search__note" role="status"><Spinner size={16} /> Загружаем словарь…</p>}
        {state === 'error' && <p class="map-search__note" role="status">Словарь не загрузился. Проверь соединение и попробуй ещё раз.</p>}
        {state === 'ready' && dq === q && dq && !results.length && <p class="map-search__note" role="status">Такого слова на карте нет. Проверь написание.</p>}
        <ul id={listId} role="listbox" aria-label="Найденные слова" class="map-search__list">
          {results.map((r, k) => (
            <li
              key={r.id}
              id={`${listId}-${k}`}
              role="option"
              aria-selected={k === active}
              class={k === active ? 'map-search__opt is-active' : 'map-search__opt'}
              onMouseDown={(e) => { e.preventDefault(); pick(r); }}
              onMouseEnter={() => setActive(k)}
            >
              <span class="map-search__en word" lang="en">{r.en}</span>
              <span class="map-search__ru">{r.ru}</span>
              <LevelChip level={r.level} lsrc={r.lsrc} size="s" />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
