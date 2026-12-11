// «Коллокации» — устойчивые сочетания слов (spec/v3-plan.md §1.3, §4 F1).
//   /collocations                  all collocations: level tabs, pattern chips, search, grouped by head word
//   /collocations/:group           one level ('B1') or one pattern ('adj+noun'); the other filter in ?level= / ?pattern=
// «Учить» puts one collocation into the queue of «Занятие дня»; «Учить эту подборку» starts /learn for the
// whole filtered set. English text is GlossText, Russian is hidden behind <Translation>.
import { useMemo, useState } from 'preact/hooks';
import { Link2, GraduationCap, RotateCcw, Layers, Plus, Check, SearchX, ChevronRight } from 'lucide-preact';
import { progress, updateItem } from '../../lib/store.js';
import { getColloc, getSearch, rowObject } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { navigate, href } from '../../lib/router.js';
import { toast } from '../../lib/toast.js';
import { LEVELS, countLabel, formatNumber } from '../../lib/labels.js';
import {
  AudioButton, Button, Chip, EmptyState, ErrorState, GlossText, LevelChip, SearchField, Skeleton, Tabs, Translation, wordHref,
} from '../../components/index.js';
import { collocRows } from '../../study/adapters.js';
import { progressStats, progressGetter, displayStatus } from '../phrasal/model.js';
import { StatusChip, ProgressSummary, MoreButton, BackLink } from '../phrasal/collection-ui.jsx';
import {
  parseFilters, filterPath, scopeOf, filterRows, facetCounts, groupByHead, headLabel,
} from './model.js';
import '../phrasal/collection.css';
import './collocations.css';

const COLLOC_FORMS = ['коллокация', 'коллокации', 'коллокаций'];
const PAGE = 20; // head-word groups per page

let cache = { data: null, parsed: null };
async function loadColloc() {
  const data = await getColloc();
  if (!data) return null;
  if (cache.data !== data) cache = { data, parsed: collocRows(data) };
  return cache.parsed;
}

/** Head words (en, level, fine) from the search index when it is cached; missing → slug of the id. */
async function loadHeads() {
  try {
    const s = await getSearch();
    return (id) => rowObject(s.byId.get(id), s.fields);
  } catch {
    return () => null;
  }
}

export default function Collocations({ params = {}, query = {} }) {
  const res = useAsync(loadColloc, []);
  const heads = useAsync(loadHeads, []);
  if (res.error) {
    return (
      <div class="page coll-page">
        <PageHead />
        <ErrorState error={res.error} onRetry={res.reload} />
      </div>
    );
  }
  if (res.loading) {
    return (
      <div class="page coll-page" aria-busy="true">
        <PageHead />
        <Skeleton lines={6} label="Загружаем коллокации…" />
      </div>
    );
  }
  if (!res.data || !res.data.rows.length) {
    return (
      <div class="page coll-page">
        <PageHead />
        <EmptyState
          icon={Link2}
          title="Коллокации скоро появятся"
          text="Мы собираем устойчивые сочетания слов: make a decision, heavy rain, interested in. Пока их нет, учи слова и фразовые глаголы."
          action={<Button href={href('/library')} variant="secondary">Открыть словарь</Button>}
        />
      </div>
    );
  }
  return <CollocList data={res.data} headOf={heads.data ?? (() => null)} group={params.group} query={query} />;
}

function PageHead({ lead = 'Слова, которые живут вместе. Учи сочетаниями, а не по одному слову: так речь звучит естественно.' }) {
  return (
    <header class="page-head coll-head">
      <div class="page-head__text">
        <h1>Коллокации</h1>
        <p class="page-head__lead coll-head__lead">{lead}</p>
      </div>
    </header>
  );
}

function CollocList({ data, headOf, group, query }) {
  const { rows, patterns } = data;
  const { level, pattern, unknown } = parseFilters(group, query, patterns);
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);
  const items = progress.value;
  const now = useMemo(() => new Date(), []);

  const counts = useMemo(() => facetCounts(rows, { level, pattern, q }), [rows, level, pattern, q]);
  const filtered = useMemo(() => filterRows(rows, { level, pattern, q }), [rows, level, pattern, q]);
  const groups = useMemo(() => groupByHead(filtered), [filtered]);
  const getP = progressGetter(items);
  const stats = progressStats(filtered.map((r) => ({ key: `colloc:${r.id}` })), getP, now);

  if (unknown) {
    return (
      <div class="page coll-page">
        <PageHead />
        <EmptyState
          icon={SearchX}
          title="Такой подборки нет"
          text="Выбери уровень или модель сочетания из списка."
          action={<Button href={href('/collocations')}>Все коллокации</Button>}
        />
      </div>
    );
  }

  const go = (next) => { setShown(PAGE); navigate(filterPath(next)); };
  const scope = scopeOf({ level, pattern });
  const learn = `/learn?collection=colloc${scope ? `&scope=${encodeURIComponent(scope)}` : ''}`;
  const review = `/review?collection=colloc${scope ? `&scope=${encodeURIComponent(scope)}` : ''}`;
  const single = level ?? pattern;
  const practice = `/practice/mix?c=colloc&scope=${encodeURIComponent(single ?? 'all')}`;
  const tabs = [
    { id: 'all', label: 'Все', count: counts.byLevel && Object.values(counts.byLevel).reduce((a, b) => a + b, 0), href: href(filterPath({ pattern })) },
    ...LEVELS.map((l) => ({ id: l, label: l, count: counts.byLevel[l], href: href(filterPath({ level: l, pattern })) })),
  ];
  const patternList = Object.entries(patterns).filter(([id]) => counts.byPattern[id] || id === pattern);
  const scopeTitle = [level, pattern ? patterns[pattern] : null].filter(Boolean).join(', ');

  return (
    <div class="page coll-page colloc">
      {(level || pattern) && <BackLink href={href('/collocations')}>Все коллокации</BackLink>}
      <PageHead />

      <div class="colloc__filters">
        <Tabs id="colloc-level" label="Уровень" tabs={tabs} value={level ?? 'all'} class="colloc__tabs" />
        <div class="colloc__patterns" role="group" aria-label="Модель сочетания">
          <Chip selected={!pattern} onClick={() => go({ level, pattern: null })}>Все модели</Chip>
          {patternList.map(([id, label]) => (
            <Chip key={id} selected={pattern === id} onClick={() => go({ level, pattern: pattern === id ? null : id })}>
              {label}
              <span class="colloc__chip-n"> {formatNumber(counts.byPattern[id] ?? 0)}</span>
            </Chip>
          ))}
        </div>
        <SearchField
          value={q}
          onInput={(v) => { setQ(v); setShown(PAGE); }}
          label="Поиск по коллокациям"
          placeholder="Например, decision или решение"
          class="colloc__search"
        />
      </div>

      <section class="colloc__summary" aria-label="Подборка">
        <div class="colloc__summary-text">
          <h2 class="colloc__summary-title">{scopeTitle || 'Все коллокации'}</h2>
          <p class="muted">{countLabel(filtered.length, COLLOC_FORMS)}{q ? ' по запросу' : ''}</p>
          {stats.total > 0 && <ProgressSummary stats={stats} unit={COLLOC_FORMS} size="s" />}
        </div>
        <div class="colloc__summary-actions">
          {stats.fresh > 0 ? (
            <Button size="l" icon={GraduationCap} href={href(learn)}>Учить эту подборку</Button>
          ) : (
            <Button size="l" icon={GraduationCap} variant="secondary" disabled>Новых не осталось</Button>
          )}
          {stats.due > 0 && <Button variant="secondary" icon={RotateCcw} href={href(review)}>Повторить {formatNumber(stats.due)}</Button>}
          <Button variant="soft" icon={Layers} href={href(practice)}>Упражнения</Button>
        </div>
      </section>

      {groups.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="Ничего не нашли"
          text="Измени запрос или выбери другой уровень или модель сочетания."
          action={<Button variant="secondary" onClick={() => { setQ(''); navigate('/collocations'); }}>Сбросить фильтры</Button>}
        />
      ) : (
        <>
          <ul class="colloc__groups">
            {groups.slice(0, shown).map((g) => (
              <HeadGroup key={g.head || '-'} group={g} headOf={headOf} patterns={patterns} getP={getP} now={now} />
            ))}
          </ul>
          <MoreButton shown={Math.min(shown, groups.length)} total={groups.length} onMore={() => setShown((n) => n + PAGE)} />
        </>
      )}
    </div>
  );
}

function HeadGroup({ group, headOf, patterns, getP, now }) {
  const head = group.head ? headOf(group.head) : null;
  const label = head?.en ?? (group.head ? headLabel(group.head) : 'Другие сочетания');
  const id = `colloc-head-${(group.head || 'other').replace(/[^\w-]/g, '_')}`;
  return (
    <li class="colloc-head" aria-labelledby={id}>
      <h3 class="colloc-head__title" id={id}>
        {group.head ? (
          <a class="colloc-head__link" href={wordHref(group.head)} title="Открыть слово в словаре">
            <span class="word" lang="en">{label}</span>
            {head?.level && <LevelChip level={head.level} fine={head.fine} size="s" />}
            <ChevronRight aria-hidden="true" />
          </a>
        ) : (
          <span>{label}</span>
        )}
        <span class="colloc-head__count">{formatNumber(group.rows.length)}</span>
      </h3>
      <ul class="colloc-list">
        {group.rows.map((r) => (
          <CollocRow key={r.id} row={r} pattern={patterns[r.pattern]} p={getP({ key: `colloc:${r.id}` })} now={now} />
        ))}
      </ul>
    </li>
  );
}

/** «Учить» puts the collocation into the queue of the daily lesson; pressing again takes it out. */
function QueueButton({ row, p }) {
  const queued = Boolean(p?.queued);
  const toggle = () => {
    updateItem('colloc', row.id, { queued: queued ? null : Date.now() });
    if (!queued) toast(`«${row.en}» попадёт в ближайшее занятие дня`);
  };
  return (
    <Button
      size="s"
      variant={queued ? 'soft' : 'secondary'}
      icon={queued ? Check : Plus}
      aria-pressed={queued}
      aria-label={queued ? `Убрать «${row.en}» из очереди` : `Учить «${row.en}»`}
      onClick={toggle}
    >
      {queued ? 'В очереди' : 'Учить'}
    </Button>
  );
}

function CollocRow({ row, pattern, p, now }) {
  const state = displayStatus(p);
  return (
    <li class="colloc-row">
      <div class="colloc-row__text">
        <p class="colloc-row__en">
          <GlossText as="span" class="word" text={row.en} lang="en" />
          <LevelChip level={row.level} fine={row.fine} size="s" />
          {pattern && <span class="colloc-row__pattern">{pattern}</span>}
        </p>
        {row.ex && <GlossText as="p" class="colloc-row__ex" text={row.ex} lang="en" />}
        {(row.ru || row.exRu) && (
          <Translation block class="colloc-row__ru">
            <span class="colloc-row__ru-main">{row.ru}</span>
            {row.exRu && <span class="colloc-row__ru-ex">{row.exRu}</span>}
          </Translation>
        )}
      </div>
      <div class="colloc-row__side">
        <StatusChip p={p} now={now} />
        <div class="colloc-row__buttons">
          <AudioButton id={row.id} text={row.en} size="m" />
          {state === 'new' && <QueueButton row={row} p={p} />}
        </div>
      </div>
    </li>
  );
}
