// Filters, legend and zoom controls of the word map.
import { useState } from 'preact/hooks';
import { Plus, Minus, Maximize, ChevronDown } from 'lucide-preact';
import { Button, Chip, IconButton, Toggle, Field, Select } from '../../components/index.js';
import { LEVELS, LEVEL_NAMES, formatNumber } from '../../lib/labels.js';
import { EDGE_TYPE_ORDER, EDGE_TYPE_LABELS, STATUS_GROUPS, filtersActive, defaultFilters } from './graph-data.js';

const toggleIn = (set, value) => {
  const next = new Set(set || []);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next.size ? next : null;
};

/** Filter form (used in the floating panel on wide screens and in a sheet on phones). */
export function MapFilters({ filters, onChange, clusters = [], edgeTypes = EDGE_TYPE_ORDER }) {
  const set = (patch) => onChange({ ...filters, ...patch });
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
      <Toggle checked={filters.mine} onChange={(v) => set({ mine: v })} label="Только мои слова" hint="Слова, которые ты учишь, повторяешь или уже знаешь." />
      {clusters.length > 0 && (
        <Field label="Тема">
          <Select
            value={String(filters.cluster)}
            onChange={(v) => set({ cluster: Number(v) })}
            options={[{ value: '-1', label: 'Все темы' }, ...clusters.map((c, i) => ({ value: String(i), label: c })).sort((a, b) => a.label.localeCompare(b.label, 'ru'))]}
          />
        </Field>
      )}
      <Button variant="ghost" disabled={!filtersActive(filters)} onClick={() => onChange(defaultFilters())}>Сбросить фильтры</Button>
    </div>
  );
}

/** Legend for the current colour mode with counts, plus edge colours. Collapsible. */
export function MapLegend({ mode, palette, statusCounts, levelCounts, clusters = [], clusterCounts = [], defaultOpen = true }) {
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
  const title = mode === 'status' ? 'Статус слов' : mode === 'level' ? 'Уровни' : 'Темы';
  return (
    <section class={open ? 'map-legend is-open' : 'map-legend'} aria-label="Легенда карты">
      <button type="button" class="map-legend__toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span>Легенда: {title.toLowerCase()}</span>
        <ChevronDown class="map-legend__chev" aria-hidden="true" />
      </button>
      {open && (
        <div class="map-legend__body">
          <ul class="map-legend__list" role="list">
            {rows.map((r) => (
              <li key={r.key} class="map-legend__row">
                <span class="map-legend__dot" style={{ background: r.color }} aria-hidden="true" />
                <span class="map-legend__label">{r.label}</span>
                <span class="map-legend__count tabular">{formatNumber(r.count)}</span>
              </li>
            ))}
          </ul>
          <ul class="map-legend__list map-legend__list--edges" role="list" aria-label="Цвета связей">
            {EDGE_TYPE_ORDER.map((t) => (
              <li key={t} class="map-legend__row">
                <span class={`map-legend__line map-conn__swatch--${t}`} aria-hidden="true" />
                <span class="map-legend__label">{EDGE_TYPE_LABELS[t].group}</span>
              </li>
            ))}
          </ul>
          <p class="map-legend__hint">Размер точки — насколько часто встречается слово.</p>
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
      <IconButton icon={Maximize} label="Показать всю карту" variant="secondary" onClick={onReset} disabled={disabled} />
    </div>
  );
}
