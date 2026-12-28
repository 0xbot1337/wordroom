// Library ("/library", "/library/:list" favorites | difficult | mine): search over every headword
// (search.json, lazy), filters, sorts, favourites, the learner's own words and data export.
// Search runs on a precomputed in-memory index (search.js); state lives in the URL query so every
// view is deep-linkable and Back works.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Intensity } from '../../study/Intensity.jsx';
import { Star, Plus, SlidersHorizontal, Pencil, Flag, BookOpen, ArchiveRestore, SearchX, PenLine, Shuffle } from 'lucide-preact';
import {
  AudioButton, Button, Chip, EmptyState, ErrorState, IconButton, LevelChip, SearchField, Segmented, Select, Skeleton, Translation, cx,
} from '../../components/index.js';
import { getForms } from '../../lib/data.js';
import { progress, reviews, settings, offlineMeta } from '../../lib/store.js';
import { toggleFavorite } from '../../lib/study.js';
import { navigate, href, buildPath } from '../../lib/router.js';
import { useDebouncedValue } from '../../lib/hooks.js';
import {
  LEVELS, FINE_LEVELS, POS, posLabel, statusLabel, countLabel, formatNumber, WORD_FORMS, COLLECTIONS,
} from '../../lib/labels.js';
import { WordSheet } from '../../study/index.js';
import {
  runSearch, stateFromQuery, queryFromState, lastStudiedMap, activeFilterCount, newSeed, PAGE_SIZE, STATUS_FILTERS,
} from './search.js';
import { loadEntries, customEntries, collectionsFor, enrichFromLevel, searchHasIpa, searchHasFine } from './entries.js';
import { RandomCards, Feed } from './RandomMode.jsx';
import { CustomWordDialog } from './CustomWordDialog.jsx';
import { BackupDialog } from './BackupDialog.jsx';
import './library.css';

const LISTS = {
  '': { title: 'Словарь', lead: 'Все слова A1–C2: ищи по-английски или по-русски.' },
  favorites: { title: 'Избранное', lead: 'Слова, которые ты отметил звёздочкой.' },
  difficult: { title: 'Трудные слова', lead: 'Слова, которые ты отметил трудными, и те, что часто забываются.' },
  mine: { title: 'Мои слова', lead: 'Слова и выражения, которые ты добавил сам.' },
};

const NAV = [
  ['', 'Все слова', BookOpen],
  ['favorites', 'Избранное', Star],
  ['difficult', 'Трудные', Flag],
  ['mine', 'Мои слова', PenLine],
];

const SORT_OPTIONS = [
  { value: 'freq', label: 'По частоте' },
  { value: 'az', label: 'По алфавиту' },
  { value: 'level', label: 'По уровню' },
  { value: 'recent', label: 'Недавно изученные' },
  { value: 'shuffle', label: 'В случайном порядке' },
];

const VIEW_OPTIONS = [
  { value: '', label: 'Список' },
  { value: 'random', label: 'Случайные' },
  { value: 'feed', label: 'Лента' },
];

const COLLECTION_OPTIONS = [
  { value: 'words', label: COLLECTIONS.words },
  { value: 'phrasal', label: COLLECTIONS.phrasal },
  { value: 'images', label: COLLECTIONS.images },
  { value: 'custom', label: COLLECTIONS.custom },
];

const STATUS_OPTIONS = [{ value: '', label: 'Любой статус' }, ...STATUS_FILTERS.map((s) => ({ value: s, label: statusLabel(s) }))];
const POS_OPTIONS = [{ value: '', label: 'Любая часть речи' }, ...Object.keys(POS).map((p) => ({ value: p, label: posLabel(p) }))];
const LSRC_OPTIONS = [
  { value: '', label: 'Любой источник уровня' },
  { value: 'listed', label: 'Уровень из списков CEFR' },
  { value: 'estimated', label: 'Уровень оценён по частоте (≈)' },
];
const CHEAP_LEVELS = ['A1', 'A2']; // precached by the service worker

const keyOfState = (s) => JSON.stringify(queryFromState(s));

/** Loads the entries a view needs: the chosen collection, or every collection used by a list. */
function useEntries(list, c) {
  const [state, setState] = useState({ base: null, error: null, attempt: 0 });
  const items = progress.value;
  const listCols = list === 'favorites' || list === 'difficult'
    ? collectionsFor(items, (p) => (list === 'favorites' ? p.fav : p.hard)).sort().join(',')
    : '';
  const need = list === 'mine' ? [] : list ? listCols.split(',').filter(Boolean) : c === 'custom' ? [] : [c];
  const needKey = need.join(',');
  useEffect(() => {
    let alive = true;
    if (!need.length) { setState((s) => ({ ...s, base: [], error: null })); return undefined; }
    setState((s) => ({ ...s, error: null, base: s.base && s.needKey === needKey ? s.base : null }));
    Promise.all(need.map((x) => loadEntries(x))).then(
      (parts) => { if (alive) setState((s) => ({ ...s, base: parts.flat(), needKey, error: null })); },
      (error) => { if (alive) setState((s) => ({ ...s, base: null, error })); },
    );
    return () => { alive = false; };
  }, [needKey, state.attempt]);
  const withCustom = list === 'mine' || list === 'favorites' || list === 'difficult' || (!list && c === 'custom');
  const custom = useMemo(() => (withCustom ? customEntries(items) : []), [withCustom, items]);
  const entries = useMemo(() => (state.base ? (custom.length ? state.base.concat(custom) : state.base) : null), [state.base, custom]);
  return { entries, error: state.error, retry: () => setState((s) => ({ ...s, attempt: s.attempt + 1 })) };
}

export default function Library({ params = {}, query = {}, route }) {
  const list = params.list && LISTS[params.list] ? params.list : '';
  const meta = LISTS[list];
  const queryKey = JSON.stringify(query);
  const [s, setS] = useState(() => stateFromQuery(query, list));
  const [text, setText] = useState(s.q);
  const [language,setLanguage] = useState(() => {
    try {return sessionStorage.getItem('wr-lib-lang') || 'en'} catch {return 'en'}
  });
  const reverse = language === 'ru';
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sheetKey, setSheetKey] = useState(null);
  // ?add=1 (e.g. from Today when every level is done) opens «Добавить слово» right away.
  const [edit, setEdit] = useState(() => ({ open: query.add === '1', item: null }));
  const [backupOpen, setBackupOpen] = useState(false);
  const [, setIpaTick] = useState(0);
  const enriched = useRef(new Set());
  const path = route?.path ?? (list ? `/library/${list}` : '/library');

  // URL → state (Back/Forward, links); state → URL (replace, so typing does not fill history).
  useEffect(() => {
    const next = stateFromQuery(query, list);
    if (keyOfState(next) !== keyOfState(s)) { setS(next); setText(next.q); }
  }, [queryKey, list]);

  const update = (patch) => {
    const next = { ...s, ...patch };
    if ((next.mode || next.sort === 'shuffle') && !next.seed) next.seed = newSeed();
    setS(next);
    setLimit(PAGE_SIZE);
    const target = buildPath(path, {}, queryFromState(next));
    const current = buildPath(path, {}, queryFromState(stateFromQuery(query, list)));
    if (target !== current) navigate(target, { replace: true });
  };

  // A shuffled or random view always has a seed in the URL, so Back/Forward and reloads keep the order.
  useEffect(() => { if ((s.mode || s.sort === 'shuffle') && !s.seed) update({}); }, [s.mode, s.sort, s.seed]);

  const debounced = useDebouncedValue(text, 120);
  useEffect(() => { if (debounced !== s.q) update({ q: debounced }); }, [debounced]);

  const { entries, error, retry } = useEntries(list, s.c);
  const items = progress.value;
  const lastMap = useMemo(() => (s.sort === 'recent' ? lastStudiedMap(reviews.value) : null), [s.sort, reviews.value]);

  const ctx = useMemo(() => ({
    statusOf: (k) => items.get(k)?.status ?? 'new',
    progressOf: (k) => items.get(k) ?? null,
    lastStudied: (k) => lastMap?.get(k) ?? (items.get(k)?.status && items.get(k).status !== 'new' ? 1 : 0),
    seed: s.seed,
  }), [items, lastMap, s.seed]);

  // Inflections and British spellings (went, neighbour) are looked up once somebody types an English word.
  const [forms, setForms] = useState(null);
  const wantForms = !forms && /[a-z]{3}/i.test(debounced);
  useEffect(() => {
    if (!wantForms) return undefined;
    let alive = true;
    getForms().then((f) => { if (alive && f) setForms(f); }, () => {});
    return () => { alive = false; };
  }, [wantForms]);

  const search = useMemo(() => {
    if (!entries) return null;
    return runSearch(entries, {
      query: debounced,
      filters: { levels: s.levels, fine: s.fine, pos: s.pos, status: s.status, lsrc: s.lsrc, list: list === 'favorites' || list === 'difficult' ? list : '' },
      sort: s.mode ? 'shuffle' : s.sort,
      ctx,
      forms,
    });
  }, [entries, forms, debounced, s.levels.join(), s.fine.join(), s.pos, s.status, s.lsrc, s.sort, s.mode, list, ctx]);

  const ordered = useMemo(() => {
    if (!search || s.mode) return [];
    if (!reverse || s.sort!=='az') return search.results;
    const collator = new Intl.Collator('ru');
    return [...search.results].sort((a,b)=>collator.compare(a._ru,b._ru));
  },[search,s.mode,s.sort,reverse]);
  const visible = ordered.slice(0,limit);

  // IPA for visible words: from level files that are cheap (precached, offline, the learner's
  // level, or the one level being browsed). Skipped when search.json carries IPA itself.
  useEffect(() => {
    if (!visible.length || searchHasIpa()) return;
    const cheap = new Set([...CHEAP_LEVELS, settings.value.level, ...Object.keys(offlineMeta.value.levels ?? {})]);
    if (s.levels.length === 1) cheap.add(s.levels[0]);
    const want = new Set(visible.filter((e) => e.c === 'words' && !e.ipa && cheap.has(e.level)).map((e) => e.level));
    for (const level of want) {
      if (enriched.current.has(level)) continue;
      enriched.current.add(level);
      enrichFromLevel(entries, level).then((n) => { if (n) setIpaTick((t) => t + 1); }, () => enriched.current.delete(level));
    }
  }, [visible.map((e) => e.key).join('|')]);

  const openEntry = (e) => setSheetKey(e.key);
  const reshuffle = () => update({ sort: s.mode ? s.sort : 'shuffle', seed: newSeed() });
  const resetFilters = () => update({ levels: [], fine: [], pos: '', status: '', lsrc: '' });
  const hasFine = Boolean(entries) && searchHasFine();

  const filterCount = activeFilterCount(s);
  const optionCount = filterCount - (s.levels.length ? 1 : 0) + (s.mode ? 1 : 0) + (!list && s.c !== 'words' ? 1 : 0);
  const total = search?.total ?? 0;
  const isEmptyList = entries && entries.length === 0;
  const sheet = sheetKey ? { c: sheetKey.slice(0, sheetKey.indexOf(':')), id: sheetKey.slice(sheetKey.indexOf(':') + 1) } : null;

  return (
    <div class="page lib">
      <header class="page-head">
        <div class="page-head__text">
          <h1>{meta.title}</h1>
          <p class="page-head__lead">{meta.lead}</p>
        </div>
        <div class="page-head__actions">
          <Button icon={Plus} aria-label="Добавить слово" title="Добавить слово" variant={list === 'mine' ? 'primary' : 'secondary'} onClick={() => setEdit({ open: true, item: null })}>Добавить слово</Button>
          <Button icon={ArchiveRestore} aria-label="Экспорт и импорт" title="Экспорт и импорт" variant="ghost" onClick={() => setBackupOpen(true)}>Экспорт и импорт</Button>
        </div>
      </header>

      <nav class="lib-nav" aria-label="Списки словаря">
        {NAV.map(([key, label, Icon]) => (
          <a key={key || 'all'} class={cx('lib-nav__item', key === list && 'is-current')} href={href(key ? `/library/${key}` : '/library')} aria-current={key === list ? 'page' : undefined}>
            <Icon aria-hidden="true" />
            <span>{label}</span>
          </a>
        ))}
      </nav>

      <div class="lib-tools">
        <SearchField
          value={text}
          onInput={setText}
          onSubmit={(v) => update({ q: v })}
          label="Поиск по словарю"
          placeholder={list === 'mine' ? 'Найти в своих словах' : reverse ? 'Напиши по-русски' : 'Слово или перевод'}
          class="lib-search"
        />
        <div class="lib-tools__row">
          <Button variant="secondary" icon={SlidersHorizontal} aria-expanded={filtersOpen} aria-controls="lib-filters" onClick={() => setFiltersOpen((o) => !o)}>
            {optionCount ? `Вид и фильтры: ${optionCount}` : 'Вид и фильтры'}
          </Button>
          {!s.mode && (
            <div class="lib-sort">
              <Select value={s.sort} onChange={(v) => update({ sort: v })} options={SORT_OPTIONS} aria-label="Сортировка" />
            </div>
          )}
          {(s.mode || s.sort === 'shuffle') && <Button variant="secondary" icon={Shuffle} onClick={reshuffle}>Перемешать</Button>}
        </div>
      </div>

      <div class="lib-levels__chips" role="group" aria-label="Уровень">
        {LEVELS.map((l) => {
          const on = s.levels.includes(l);
          return (
            <Chip key={l} selected={on} onClick={() => update({ levels: on ? s.levels.filter((x) => x !== l) : [...s.levels, l] })} aria-label={`Уровень ${l}`}>{l}</Chip>
          );
        })}
        {!list && <Chip selected={s.status === 'new'} onClick={() => update({ status: s.status === 'new' ? '' : 'new' })} title="Слова, которые ты ещё не начинал учить">Только новые</Chip>}
      </div>

      <div id="lib-filters" class="lib-filters" hidden={!filtersOpen}>
        <div class="lib-filter">
          <span class="lib-filters__label" aria-hidden="true">Как смотреть</span>
          <Segmented block label="Как смотреть слова" value={s.mode} onChange={(v) => update({ mode: v })} options={VIEW_OPTIONS} />
        </div>
        {!s.mode && (
          <div class="lib-filter">
            <span class="lib-filters__label" aria-hidden="true">Что на первом месте</span>
            <Segmented block label="Направление словаря" value={language} onChange={(v) => {
              setLanguage(v);
              try { sessionStorage.setItem('wr-lib-lang', v); } catch { /* private browsing */ }
            }} options={[{ value: 'en', label: 'EN → RU' }, { value: 'ru', label: 'RU → EN' }]} />
          </div>
        )}
        {!list && (
          <label class="lib-filter">
            <span class="lib-filters__label">Раздел</span>
            <Select value={s.c} onChange={(v) => update({ c: v })} options={COLLECTION_OPTIONS} />
          </label>
        )}
        {hasFine && (
          <fieldset class="lib-levels lib-levels--fine">
            <legend class="lib-filters__label">Тонкий уровень</legend>
            <div class="lib-levels__chips">
              {FINE_LEVELS.map((l) => {
                const on = s.fine.includes(l);
                return (
                  <Chip key={l} selected={on} onClick={() => update({ fine: on ? s.fine.filter((x) => x !== l) : [...s.fine, l] })} aria-label={`Тонкий уровень ${l}`}>{l}</Chip>
                );
              })}
            </div>
          </fieldset>
        )}
        <label class="lib-filter">
          <span class="lib-filters__label">Часть речи</span>
          <Select value={s.pos} onChange={(v) => update({ pos: v })} options={POS_OPTIONS} />
        </label>
        <label class="lib-filter">
          <span class="lib-filters__label">Статус</span>
          <Select value={s.status} onChange={(v) => update({ status: v })} options={STATUS_OPTIONS} />
        </label>
        <label class="lib-filter">
          <span class="lib-filters__label">Откуда уровень</span>
          <Select value={s.lsrc} onChange={(v) => update({ lsrc: v })} options={LSRC_OPTIONS} />
        </label>
        {filterCount > 0 && (
          <Button variant="ghost" class="lib-filters__reset" onClick={resetFilters}>Сбросить фильтры</Button>
        )}
      </div>

      {!s.mode && (!reverse || /[a-z]/i.test(debounced)) && <Intensity word={debounced} browse />}

      <p class="lib-count" role="status" aria-live="polite">
        {search ? resultText(total, debounced, list, s.c) : ''}
        {search?.form && <> · «{debounced.trim()}» есть в словаре как <span lang="en">{search.form.en}</span></>}
      </p>

      {error && <ErrorState error={error} onRetry={retry} />}
      {!error && !entries && (
        <div aria-busy="true" class="lib-loading"><Skeleton lines={8} label="Загружаем словарь…" /></div>
      )}
      {!error && entries && isEmptyList && <ListEmpty list={list} c={s.c} onAdd={() => setEdit({ open: true, item: null })} />}
      {!error && entries && !isEmptyList && total === 0 && (
        <EmptyState
          icon={SearchX}
          title="Ничего не нашлось"
          text={debounced ? `Нет слов по запросу «${debounced}»${filterCount ? ' с этими фильтрами' : ''}. Проверь написание или добавь слово сам.` : 'С этими фильтрами слов нет. Сними часть фильтров.'}
          action={(
            <div class="row">
              {filterCount > 0 && <Button variant="secondary" onClick={resetFilters}>Сбросить фильтры</Button>}
              {debounced && <Button icon={Plus} onClick={() => setEdit({ open: true, item: null })}>Добавить «{debounced}»</Button>}
            </div>
          )}
        />
      )}

      {s.mode === 'random' && search && total > 0 && <RandomCards key={`${s.seed}|${total}|${debounced}`} results={search.results} onReshuffle={reshuffle} onOpen={openEntry} />}
      {s.mode === 'feed' && search && total > 0 && <Feed key={s.seed} results={search.results} onOpen={openEntry} />}

      {visible.length > 0 && (
        <ul class="lib-list" role="list" aria-label="Слова">
          {visible.map((e) => <Row reverse={reverse} key={e.key} e={e} p={items.get(e.key)} onOpen={openEntry} onEdit={(it) => setEdit({ open: true, item: it })} />)}
        </ul>
      )}
      {search && !s.mode && total > visible.length && (
        <div class="lib-more">
          <p class="muted">Показано {formatNumber(visible.length)} из {formatNumber(total)}</p>
          <Button variant="secondary" onClick={() => setLimit((n) => n + PAGE_SIZE * 2)}>Показать ещё</Button>
        </div>
      )}

      <WordSheet open={Boolean(sheet)} onClose={() => setSheetKey(null)} collection={sheet?.c ?? 'words'} id={sheet?.id ?? null} />
      <CustomWordDialog open={edit.open} item={edit.item} initialEn={edit.item ? '' : debounced} onClose={() => setEdit({ open: false, item: null })} />
      <BackupDialog open={backupOpen} onClose={() => setBackupOpen(false)} />
    </div>
  );
}

const COUNT_FORMS = {
  phrasal: ['фразовый глагол', 'фразовых глагола', 'фразовых глаголов'],
  images: ['материал', 'материала', 'материалов'],
};

function resultText(total, q, list, c) {
  const n = countLabel(total, (!list && COUNT_FORMS[c]) || WORD_FORMS);
  if (q) return total ? `Найдено: ${n}` : 'Ничего не найдено';
  return n;
}

function ListEmpty({ list, c, onAdd }) {
  if (list === 'favorites') {
    return <EmptyState icon={Star} title="Избранного пока нет" text="Нажми звёздочку у слова в словаре или на его странице, чтобы сохранить его сюда." action={<Button href={href('/library')}>Открыть словарь</Button>} />;
  }
  if (list === 'difficult') {
    return <EmptyState icon={Flag} title="Трудных слов пока нет" text="Сюда попадут слова, которые ты отметишь трудными, и те, что часто забываются на повторении." action={<Button href={href('/library')} variant="secondary">Открыть словарь</Button>} />;
  }
  if (list === 'mine' || c === 'custom') {
    return <EmptyState icon={PenLine} title="Своих слов пока нет" text="Добавь слово, которое встретил в книге, сериале или на работе, — его можно учить вместе со словарём." action={<Button icon={Plus} onClick={onAdd}>Добавить слово</Button>} />;
  }
  return <EmptyState icon={BookOpen} title="В этом разделе пока нет слов" text="Выбери другой раздел словаря." />;
}

const STATUS_TONE = { new: 'new', learning: 'learning', review: 'review', known: 'known', paused: 'paused' };

/** One result row: headword, IPA, translation, level, status, favourite, audio. */
function Row({ e, p, reverse, onOpen, onEdit }) {
  const status = p?.status ?? 'new';
  const fav = Boolean(p?.fav);
  const isWord = e.c === 'words';
  const main = (
    <span class="lib-row__head">
      <span class="lib-row__en word" lang={reverse?'ru':'en'}>{reverse ? e.ru : e.en}</span>
      {!reverse && e.ipa && <span class="lib-row__ipa ipa" lang="en-fonipa">/{e.ipa}/</span>}
    </span>
  );
  return (
    <li class="lib-row">
      <div class="lib-row__text">
        {isWord
          ? <a class="lib-row__main" href={href(`/word/${encodeURIComponent(e.id)}`)}>{main}</a>
          : <button type="button" class="lib-row__main" onClick={() => onOpen(e)}>{main}</button>}
        <span class="lib-row__ru">{reverse ? <span lang="en">{e.en} {e.ipa && '/'+e.ipa+'/'}</span> : <Translation text={e.ru} />}</span>
      </div>
      <span class="lib-row__meta">
        {e.level ? <LevelChip level={e.level} lsrc={e.lsrc} fine={e.fine} size="s" /> : e.tag ? <span class="chip chip--neutral chip--s"><span class="chip__text">{e.tag}</span></span> : null}
        {!isWord && e.c !== 'custom' && <span class="lib-row__col">{COLLECTIONS[e.c]}</span>}
        <span class={cx('lib-status', `lib-status--${STATUS_TONE[status] ?? 'new'}`)}>
          <span class="lib-status__dot" aria-hidden="true" />
          {statusLabel(status)}
        </span>
      </span>
      <span class="lib-row__actions">
        {e.c === 'custom' && <IconButton icon={Pencil} label={`Изменить «${e.en}»`} size="s" onClick={() => onEdit(p ?? null)} />}
        <IconButton
          icon={Star}
          label={`В избранное: ${e.en}`}
          pressed={fav}
          size="s"
          class={cx('lib-fav', fav && 'is-on')}
          onClick={() => toggleFavorite(e.c, e.id)}
        />
        <AudioButton id={isWord ? e.id : null} text={e.en} clip={e.audio} size="s" />
      </span>
    </li>
  );
}
