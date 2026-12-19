// Filters, legend and zoom controls of the word map.
import { useState } from 'preact/hooks';
import { Plus, Minus, Maximize, ChevronDown } from 'lucide-preact';
import { Button, Chip, IconButton, Toggle, Field, Select, Segmented } from '../../components/index.js';
import { LEVELS, LEVEL_NAMES, FINE_LEVELS, POS_CODES, posLabel, formatNumber } from '../../lib/labels.js';
import { EDGE_TYPE_ORDER, EDGE_TYPE_LABELS, STATUS_GROUPS, STATUS_FILTERS, filtersActive, defaultFilters } from './graph-data.js';

const toggleIn = (set, value) => {
  const next = new Set(set || []);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next.size ? next : null;
};

// A user's explicit choice survives rotation. On a phone, start without a canvas.
export const startWithList = () => typeof matchMedia === 'function' && matchMedia('(max-width: 767px)').matches;

export function MapViewSwitch({ list, onChange }) {
  return (
    <Segmented label="Вид карты" value={list ? 'list' : 'graph'}
      options={[{ value: 'graph', label: 'Граф' }, { value: 'list', label: 'Список' }]}
      onChange={(v) => onChange(v === 'list')} />
  );
}

/**
 * Filter form in a sheet.
 * meta: g.meta (fine levels and parts of speech exist once search.json is loaded);
 * variant 'phrasal': no «связи» / «часть речи», the topic select becomes «Частица».
 */
export function MapFilters({ filters, onChange, clusters = [], edgeTypes = EDGE_TYPE_ORDER, meta = null, variant = 'words' }) {
  const set = (patch) => onChange({ ...filters, ...patch });
  const phrasal = variant === 'phrasal';
  const fineList = meta?.fineList?.length ? FINE_LEVELS.filter((f) => meta.fineList.includes(f)) : [];
  const posList = meta?.posList?.length ? [...meta.posList].sort((a, b) => POS_CODES.indexOf(a) - POS_CODES.indexOf(b)) : [];
  return (
    <div class="map-filters">
      <fieldset class="map-filters__set">
        <legend class="map-filters__legend">Уровни</legend>
        <div class="map-filters__chips">
          {LEVELS.map((l) => (
            <Chip key={l} size="s" selected={Boolean(filters.levels?.has(l))} onClick={() => set({ levels: toggleIn(filters.levels, l) })} title={`${l} — ${LEVEL_NAMES[l].toLowerCase()}`}>
              {l}
            </Chip>
          ))}
        </div>
        <p class="map-filters__hint">{filters.levels ? 'Показаны только выбранные уровни.' : 'Ничего не выбрано — показаны все уровни.'}</p>
      </fieldset>
      {fineList.length > 1 && !phrasal && (
        <fieldset class="map-filters__set">
          <legend class="map-filters__legend">Точный уровень</legend>
          <div class="map-filters__chips">
            {fineList.map((l) => (
              <Chip key={l} size="s" selected={Boolean(filters.fine?.has(l))} onClick={() => set({ fine: toggleIn(filters.fine, l) })} title={l.endsWith('+') ? `верхняя часть уровня ${l.slice(0, 2)}` : undefined}>
                {l}
              </Chip>
            ))}
          </div>
        </fieldset>
      )}
      {posList.length > 0 && !phrasal && (
        <fieldset class="map-filters__set">
          <legend class="map-filters__legend">Часть речи</legend>
          <div class="map-filters__chips">
            {posList.map((p) => (
              <Chip key={p} size="s" selected={Boolean(filters.pos?.has(p))} onClick={() => set({ pos: toggleIn(filters.pos, p) })}>
                {posLabel(p)}
              </Chip>
            ))}
          </div>
        </fieldset>
      )}
      {!phrasal && (
        <fieldset class="map-filters__set">
          <legend class="map-filters__legend">Связи</legend>
          <div class="map-filters__chips">
            {edgeTypes.map((t) => (
              <Chip key={t} size="s" selected={Boolean(filters.edgeTypes?.has(t))} onClick={() => set({ edgeTypes: toggleIn(filters.edgeTypes, t) })}>
                <span class={`map-conn__swatch map-conn__swatch--${t}`} aria-hidden="true" />
                {EDGE_TYPE_LABELS[t]?.group ?? t}
              </Chip>
            ))}
          </div>
        </fieldset>
      )}
      <fieldset class="map-filters__set">
        <legend class="map-filters__legend">Мой статус</legend>
        <div class="map-filters__chips">
          {STATUS_FILTERS.map((s) => (
            <Chip key={s.key} size="s" selected={Boolean(filters.status?.has(s.key))} onClick={() => set({ status: toggleIn(filters.status, s.key) })}>
              {s.label}
            </Chip>
          ))}
        </div>
      </fieldset>
      <Toggle checked={filters.mine} onChange={(v) => set({ mine: v })} label="Только мои слова" hint={phrasal ? 'Фразовые глаголы, которые ты учишь, повторяешь или уже знаешь.' : 'Слова, которые ты учишь, повторяешь или уже знаешь.'} />
      {clusters.length > 0 && (
        <Field label={phrasal ? 'Частица' : 'Тема'}>
          <Select
            value={String(filters.cluster)}
            onChange={(v) => set({ cluster: Number(v) })}
            options={[{ value: '-1', label: phrasal ? 'Все частицы' : 'Все темы' }, ...clusters.map((c, i) => ({ value: String(i), label: c })).sort((a, b) => a.label.localeCompare(b.label, 'ru'))]}
          />
        </Field>
      )}
      <Button variant="ghost" disabled={!filtersActive(filters)} onClick={() => onChange(defaultFilters())}>Сбросить фильтры</Button>
    </div>
  );
}

/**
 * Legend for the current colour mode with counts, plus edge colours. Collapsible.
 * onPick(key) makes the rows buttons (cluster mode: show only that topic and fly there).
 */
export function MapLegend({ mode, palette, statusCounts, levelCounts, clusters = [], clusterCounts = [], defaultOpen = true, onPick = null, phrasal = false, activeKey = null }) {
  const [open, setOpen] = useState(defaultOpen);
  let rows = [];
  if (mode === 'status') {
    rows = STATUS_GROUPS.map((s) => ({ key: s.key, label: s.label, color: palette?.status[s.key], count: statusCounts?.[s.key] ?? 0 }));
  } else if (mode === 'level') {
    rows = [...LEVELS, 'X'].map((l, k) => ({ key: l, label: l === 'X' ? 'Без уровня' : `${l} — ${LEVEL_NAMES[l].toLowerCase()}`, color: palette?.levels[k], count: levelCounts?.[k] ?? 0 })).filter((r) => r.key !== 'X' || r.count > 0);
  } else {
    rows = clusters.map((c, k) => ({ key: String(k), label: c, color: palette?.clusters[k], count: clusterCounts[k] ?? 0 }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count);
  }
  const title = mode === 'status' ? 'Статус слов' : mode === 'level' ? 'Уровни' : phrasal ? 'Частицы' : 'Темы';
  const pickable = mode === 'cluster' && onPick;
  return (
    <section class={open ? 'map-legend is-open' : 'map-legend'} aria-label="Легенда карты" data-theme="dark">
      <button type="button" class="map-legend__toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span>Легенда: {title.toLowerCase()}</span>
        <ChevronDown class="map-legend__chev" aria-hidden="true" />
      </button>
      {open && (
        <div class="map-legend__body" tabIndex={0} role="group" aria-label="Обозначения на карте">
          <ul class="map-legend__list" role="list">
            {rows.map((r) => {
              const inner = (
                <>
                  <span class="map-legend__dot" style={{ background: r.color }} aria-hidden="true" />
                  <span class="map-legend__label">{r.label}</span>
                  <span class="map-legend__count tabular">{formatNumber(r.count)}</span>
                </>
              );
              return (
                <li key={r.key} class="map-legend__row">
                  {pickable
                    ? <button type="button" class={activeKey === r.key ? 'map-legend__pick is-active' : 'map-legend__pick'} aria-pressed={activeKey === r.key} onClick={() => onPick(r.key)} title="Показать только эту тему">{inner}</button>
                    : inner}
                </li>
              );
            })}
          </ul>
          {phrasal ? (
            <ul class="map-legend__list map-legend__list--edges" role="list" aria-label="Виды точек">
              <li class="map-legend__row"><span class="map-legend__dot map-legend__dot--big" aria-hidden="true" /><span class="map-legend__label">Частица</span></li>
              <li class="map-legend__row"><span class="map-legend__dot map-legend__dot--mid" aria-hidden="true" /><span class="map-legend__label">Основной глагол</span></li>
              <li class="map-legend__row"><span class="map-legend__dot" aria-hidden="true" /><span class="map-legend__label">Фразовый глагол</span></li>
            </ul>
          ) : (
            <ul class="map-legend__list map-legend__list--edges" role="list" aria-label="Цвета связей">
              {EDGE_TYPE_ORDER.map((t) => (
                <li key={t} class="map-legend__row">
                  <span class={`map-legend__line map-conn__swatch--${t}`} aria-hidden="true" />
                  <span class="map-legend__label">{EDGE_TYPE_LABELS[t].group}</span>
                </li>
              ))}
            </ul>
          )}
          <p class="map-legend__hint">{phrasal ? 'Фразовый глагол стоит между своим глаголом и частицей.' : 'Размер точки — насколько часто встречается слово.'}</p>
        </div>
      )}
    </section>
  );
}

export function ZoomControls({ onIn, onOut, onReset, disabled }) {
  return (
    <div class="map-zoom" role="group" aria-label="Масштаб карты">
      <IconButton icon={Plus} label="Приблизить" variant="secondary" onClick={onIn} disabled={disabled} />
      <IconButton icon={Minus} label="Отдалить" variant="secondary" onClick={onOut} disabled={disabled} />
      <button type="button" class="map-center" title="Показать всю карту" aria-label="В центр — Показать всю карту" onClick={onReset} disabled={disabled}><Maximize aria-hidden="true" size={16}/> В центр</button>
    </div>
  );
}
