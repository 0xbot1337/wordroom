// Selected word on the map: headword, IPA, level, status, audio, «Открыть» / «Учить» and the
// word's connections grouped by type (also the accessible, non-visual way to walk the graph).
import { useState } from 'preact/hooks';
import { X, BookOpen, GraduationCap, CalendarCheck, Waypoints } from 'lucide-preact';
import { AudioButton, Button, Chip, LevelChip, IconButton, Spinner } from '../../components/index.js';
import { useAsync } from '../../lib/hooks.js';
import { resolveWord, getSearch, rowObject } from '../../lib/data.js';
import { href } from '../../lib/router.js';
import { statusLabel, countLabel } from '../../lib/labels.js';
import { connectionsOf, headwordOf, levelCode, STATUS_GROUPS } from './graph-data.js';

const GROUP_LIMIT = 12;
const LINK_FORMS = ['связь', 'связи', 'связей'];

const STATUS_TONE = { known: 'good', review: 'accent', learning: 'warn', new: 'neutral', none: 'neutral' };

/** Loads what the panel shows: the level row (ipa, audio, ru) or, failing that, the search row. */
async function loadWord(id) {
  try {
    const w = await resolveWord(id);
    if (w) return w;
  } catch { /* fall back to search.json */ }
  try {
    const s = await getSearch();
    const row = rowObject(s.byId.get(id) ?? null, s.fields);
    if (row) return row;
  } catch { /* nothing else to try */ }
  return null;
}

/** Pure: can the learner start learning this word right here? */
export function canLearn(item) {
  const status = item?.status ?? 'new';
  return !(item?.card && (status === 'learning' || status === 'review'));
}

/**
 * Connections of node i grouped by type. Each word is a button calling onSelect(i) (map) or,
 * with linkFor(item) → href, a link (word page).
 */
export function ConnectionGroups({ g, i, onSelect, linkFor, headingLevel = 3, limit = GROUP_LIMIT, empty = 'У этого слова пока нет связей на карте.' }) {
  const groups = connectionsOf(g, i);
  const [open, setOpen] = useState({});
  const H = `h${headingLevel}`;
  if (!groups.length) return <p class="muted map-panel__none">{empty}</p>;
  return (
    <div class="map-conn">
      {groups.map((grp) => {
        const all = open[grp.type];
        const items = all ? grp.items : grp.items.slice(0, limit);
        return (
          <section key={grp.type} class="map-conn__group" aria-label={grp.label}>
            <H class="map-conn__title">
              <span class={`map-conn__swatch map-conn__swatch--${grp.type}`} aria-hidden="true" />
              {grp.label}
              <span class="map-conn__count tabular">{grp.items.length}</span>
            </H>
            <ul class="map-conn__list" role="list">
              {items.map((it) => (
                <li key={it.id}>
                  {linkFor
                    ? <a class="map-conn__word word" lang="en" href={linkFor(it)}>{it.en}</a>
                    : (
                      <button type="button" class="map-conn__word word" lang="en" onClick={() => onSelect(it.i)}>
                        {it.en}
                        {g.meta?.ru[it.i] && <span class="map-conn__translation" lang="ru">{g.meta.ru[it.i]}</span>}
                      </button>
                    )}
                </li>
              ))}
            </ul>
            {grp.items.length > items.length && (
              <button type="button" class="map-conn__more" onClick={(event) => {
                const list = event.currentTarget.previousElementSibling;
                setOpen((o) => ({ ...o, [grp.type]: true }));
                requestAnimationFrame(() => list?.children[limit]?.querySelector('.map-conn__word')?.focus());
              }}>
                Показать все ({grp.items.length})
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}

/**
 * Word details for the map.
 * variant 'aside' (desktop column inside the map) or 'sheet' (content of a Sheet — no own header).
 */
export function WordPanel({ g, i, item, statusKey, levels, onSelect, onClose, onLearn, variant = 'aside', titleId }) {
  const id = g.ids[i];
  const en = headwordOf(id);
  const { data: word, loading } = useAsync(() => loadWord(id), [id]);
  const level = word?.level ?? levelCode(g.level[i], levels);
  const fine = word?.fine ?? (g.meta && g.meta.fine[i] !== 255 ? g.meta.fineList[g.meta.fine[i]] : null);
  const cluster = g.cluster[i] >= 0 ? g.clusters[g.cluster[i]] : null;
  const learnable = canLearn(item);
  const statusText = STATUS_GROUPS.find((s) => s.key === statusKey)?.label ?? statusLabel(item?.status);
  const degree = g.adjStart[i + 1] - g.adjStart[i];

  const body = (
    <>
      <div class="map-panel__word">
        <div class="map-panel__head">
          {variant === 'aside'
            ? <h2 id={titleId} tabIndex={-1} class="map-panel__headword word" lang="en">{en}</h2>
            : <p id={titleId} tabIndex={-1} class="map-panel__headword word" lang="en">{en}</p>}
          <AudioButton id={id} text={word?.en ?? en} clip={word?.audio ?? null} variant="soft" />
          {variant === 'aside' && <IconButton icon={X} label="Закрыть карточку слова" class="map-panel__close" onClick={onClose} />}
        </div>
        {word?.ipa ? <p class="ipa map-panel__ipa">[{word.ipa}]</p> : null}
        <div class="map-panel__chips">
          <LevelChip level={level} lsrc={word?.lsrc} fine={fine} size="s" />
          <Chip size="s" tone={STATUS_TONE[statusKey] ?? 'neutral'}>{statusText}</Chip>
          {cluster && <Chip size="s">{cluster}</Chip>}
        </div>
        {loading && !word ? <Spinner size={18} label="Загружаем перевод" /> : null}
        {word?.ru || g.meta?.ru?.[i] ? <p class="map-panel__ru" lang="ru">{word?.ru || g.meta.ru[i]}</p> : null}
        {!loading && !word && !g.meta?.ru?.[i] && <p role="status">Перевод недоступен. Проверь соединение и открой слово ещё раз.</p>}
        <div class="map-panel__actions">
          <Button variant="secondary" icon={BookOpen} href={href(`/word/${encodeURIComponent(id)}`)}>Открыть</Button>
          <Button variant="ghost" icon={Waypoints} href={href(`/map?mode=semantic&w=${encodeURIComponent(id)}`)}>Смысловая карта</Button>
          {learnable
            ? <Button icon={GraduationCap} onClick={onLearn}>Учить</Button>
            : <span class="map-panel__scheduled"><CalendarCheck aria-hidden="true" />В повторении</span>}
        </div>
      </div>
      <div class="map-panel__links">
        <h3 class="map-panel__subtitle">Связи <span class="muted tabular">{countLabel(degree, LINK_FORMS)}</span></h3>
        <ConnectionGroups g={g} i={i} onSelect={onSelect} headingLevel={4} />
      </div>
    </>
  );

  if (variant === 'sheet') return <div class="map-panel map-panel--sheet">{body}</div>;
  return (
    <aside class="map-panel map-panel--aside" aria-labelledby={titleId}
      onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); onClose(); } }}>
      {body}
    </aside>
  );
}
