// «Фразовые глаголы»
//   /phrasal                    groups by particle (with the particle meaning) or by main verb (?by=verb)
//   /phrasal/:group             one group ('p:UP', 'v:GIVE' or 'all'): progress, study actions,
//                               verbs with status, word order, particle meaning, collocations, senses
//   /phrasal/:group?run=grammar «Грамматика»: separability drill (session mode)
// Learning, review and practice runs go to /learn, /review and /practice/<mode> with the group as scope.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { BookMarked, SearchX, Puzzle, ListTree } from 'lucide-preact';
import { progress, itemsOf } from '../../lib/store.js';
import { getPhrasal } from '../../lib/data.js';
import { useAsync, useDocumentTitle } from '../../lib/hooks.js';
import { back, navigate, href } from '../../lib/router.js';
import { pageTitle } from '../../lib/ui.js';
import { countLabel, formatNumber } from '../../lib/labels.js';
import { Button, Card, Chip, EmptyState, ErrorState, GlossText, Segmented, Skeleton, Translation } from '../../components/index.js';
import { adaptPhrasal, WordSheet } from '../../study/index.js';
import {
  progressStats, progressGetter, filterItems, studyLinks, resolveGroupId, groupPath, phrasalGroups, phrasalGroup,
  verbSenses, phrasalNotes, classifyStructure, grammarLabel, grammarQuestions,
} from './model.js';
import { ProgressSummary, StudyActions, ListControls, ItemRow, BackLink, MoreButton } from './collection-ui.jsx';
import { GrammarRun } from './GrammarRun.jsx';
import './phrasal.css';

export const VERB_FORMS = ['фразовый глагол', 'фразовых глагола', 'фразовых глаголов'];
const PAGE = 60;
const GRAMMAR_ROUND = 20;

// One adapted copy per loaded phrasal.json (the data module caches the file itself).
let cache = { data: null, items: null };
export async function loadPhrasal() {
  const data = await getPhrasal();
  if (cache.data !== data) cache = { data, items: (data.entries || []).map((e) => adaptPhrasal(e, data)) };
  return cache;
}

export default function Phrasal({ params = {}, query = {} }) {
  const res = useAsync(loadPhrasal, []);
  if (res.error) {
    return (
      <div class="page coll-page">
        <PageHead title="Фразовые глаголы" />
        <ErrorState error={res.error} onRetry={res.reload} />
      </div>
    );
  }
  if (res.loading || !res.data) {
    return (
      <div class="page coll-page" aria-busy="true">
        <PageHead title="Фразовые глаголы" />
        {res.slow && <Skeleton lines={6} />}
      </div>
    );
  }
  const { data, items } = res.data;
  if (!params.group) return <PhrasalIndex data={data} items={items} by={query.by === 'verb' ? 'verb' : 'particle'} />;
  const id = resolveGroupId(params.group, data.groups);
  const group = id ? phrasalGroup(data, items, id) : null;
  if (!group) return <GroupNotFound />;
  if (query.run === 'grammar') return <GrammarHost key={group.id} data={data} group={group} />;
  return <GroupPage key={group.id} data={data} group={group} />;
}

function PageHead({ title, lead, actions, back: backLink }) {
  return (
    <header class="page-head coll-head">
      <div class="page-head__text">
        {backLink}
        <h1>{title}</h1>
        {lead && <p class="page-head__lead coll-head__lead">{lead}</p>}
      </div>
      {actions && <div class="page-head__actions">{actions}</div>}
    </header>
  );
}

function GroupNotFound() {
  return (
    <div class="page coll-page">
      <PageHead title="Группа не найдена" back={<BackLink href={href('/phrasal')}>Все фразовые глаголы</BackLink>} />
      <EmptyState icon={SearchX} title="Такой группы нет" text="Возможно, ссылка устарела. Открой список групп и выбери нужную частицу или глагол." action={<Button href={href('/phrasal')}>К списку групп</Button>} />
    </div>
  );
}

// ---------------------------------------------------------------- index

function PhrasalIndex({ data, items, by }) {
  useDocumentTitle('Фразовые глаголы');
  const map = progress.value;
  const get = progressGetter(map);
  const groups = useMemo(() => phrasalGroups(data, items), [data, items]);
  const shown = groups.filter((g) => g.kind === by);
  const total = progressStats(items, get);
  const links = studyLinks('phrasal', 'all');
  const custom = itemsOf('custom').filter((p) => p.kind === 'phrasal' && p.en);
  const setBy = (v) => navigate(v === 'verb' ? '/phrasal?by=verb' : '/phrasal', { replace: true });
  return (
    <div class="page coll-page">
      <PageHead
        title="Фразовые глаголы"
        lead={`${countLabel(items.length, VERB_FORMS)}. Глагол и частица вместе дают новое значение, а частица подсказывает, какое.`}
      />
      <Card class="coll-overview" padding="l">
        <ProgressSummary stats={total} unit={VERB_FORMS} />
        <StudyActions
          links={links}
          stats={total}
          label="Занятия по всем фразовым глаголам"
          extra={<Button variant="soft" href={href(`${groupPath('all')}?run=grammar`)} icon={Puzzle}>Грамматика</Button>}
        />
        <a class="coll-overview__all" href={href(groupPath('all'))}>
          <ListTree aria-hidden="true" />
          <span>Все глаголы списком</span>
        </a>
      </Card>

      <section class="section" aria-labelledby="ph-groups-title">
        <div class="row row--between coll-section-head">
          <h2 id="ph-groups-title" class="section__title">{by === 'verb' ? 'Группы по главному глаголу' : 'Группы по частице'}</h2>
          <Segmented
            label="Группировать"
            value={by}
            onChange={setBy}
            options={[{ value: 'particle', label: 'По частице' }, { value: 'verb', label: 'По главному глаголу' }]}
          />
        </div>
        <ul class="grid-cards coll-groups" role="list">
          {shown.map((g) => (
            <li key={g.id}>
              <GroupCard group={g} stats={progressStats(g.items, get)} />
            </li>
          ))}
        </ul>
      </section>

      {custom.length > 0 && (
        <section class="section" aria-labelledby="ph-custom-title">
          <h2 id="ph-custom-title" class="section__title">Мои фразовые глаголы</h2>
          <Card class="coll-custom" padding="l">
            <p>{countLabel(custom.length, VERB_FORMS)} ты добавил сам.</p>
            <div class="row">
              <Button href="#/learn?collection=custom&scope=phrasal">Учить</Button>
              <Button variant="soft" href="#/practice/cards?c=custom&scope=phrasal&list=all&n=20">Карточки</Button>
              <Button variant="ghost" href="#/library/mine" icon={BookMarked}>В словаре</Button>
            </div>
          </Card>
        </section>
      )}
    </div>
  );
}

function GroupCard({ group, stats }) {
  const desc = group.kind === 'particle' ? group.description : `${countLabel(group.items.length, VERB_FORMS)} с ${group.label}`;
  return (
    <a class="card card--pad-m card--interactive coll-group" href={href(groupPath(group.id))}>
      <span class="coll-group__top">
        <span class="coll-group__title" lang={group.label === 'Другие частицы' || group.label === 'Другие глаголы' ? 'ru' : 'en'}>{group.label}</span>
        <span class="coll-group__count">{formatNumber(group.items.length)}</span>
      </span>
      {desc && <span class="coll-group__desc">{desc}</span>}
      <ProgressSummary stats={stats} unit={VERB_FORMS} size="s" />
    </a>
  );
}

// ---------------------------------------------------------------- group page

function groupTitle(group) {
  if (group.kind === 'all') return group.label;
  if (group.kind === 'particle') return group.id === 'p:OTHER' ? 'Другие частицы' : `Частица ${group.label}`;
  return group.id === 'v:OTHER' ? 'Другие глаголы' : `Глагол ${group.label}`;
}

function groupLead(group) {
  if (group.kind === 'particle') return group.description ? `${group.description}. ${countLabel(group.items.length, VERB_FORMS)}.` : countLabel(group.items.length, VERB_FORMS);
  if (group.kind === 'verb' && group.id !== 'v:OTHER') return `${countLabel(group.items.length, VERB_FORMS)} с ${group.label}.`;
  return `${countLabel(group.items.length, VERB_FORMS)}.`;
}

function GroupPage({ data, group }) {
  const title = groupTitle(group);
  useDocumentTitle(title);
  useEffect(() => {
    pageTitle.value = title;
    return () => { if (pageTitle.peek() === title) pageTitle.value = null; };
  }, [title]);
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(() => new Set());
  const [limit, setLimit] = useState(PAGE);
  const [sheet, setSheet] = useState(null);
  const map = progress.value;
  const get = progressGetter(map);
  const stats = progressStats(group.items, get);
  const links = studyLinks('phrasal', group.id);
  const now = new Date();
  const senses = verbSenses(data, group);
  const notesOf = (it) => phrasalNotes(data, it.en, get(it)?.lexical);
  const list = filterItems(group.items, get, { status, q, textOf: (it) => (data.notes?.usage?.[it.en] ?? []).join(' ') });
  const counts = {
    all: group.items.length,
    new: stats.fresh,
    learning: stats.learning,
    learned: stats.learned,
  };
  const toggle = (key) => setOpen((s) => {
    const n = new Set(s);
    if (n.has(key)) n.delete(key);
    else n.add(key);
    return n;
  });
  useEffect(() => setLimit(PAGE), [status, q]);
  const backHref = href(group.kind === 'verb' ? '/phrasal?by=verb' : '/phrasal');
  const withGrammar = group.items.some((it) => classifyStructure(notesOf(it).structure));

  return (
    <div class="page coll-page">
      <PageHead title={title} lead={groupLead(group)} back={<BackLink href={backHref}>Все группы</BackLink>} />
      <Card class="coll-overview" padding="l">
        <ProgressSummary stats={stats} unit={VERB_FORMS} />
        <StudyActions
          links={links}
          stats={stats}
          label={`Занятия: ${title}`}
          extra={withGrammar ? <Button variant="soft" href={href(`${groupPath(group.id)}?run=grammar`)} icon={Puzzle}>Грамматика</Button> : null}
        />
      </Card>

      {senses.length > 0 && (
        <section class="section" aria-labelledby="ph-senses-title">
          <h2 id="ph-senses-title" class="section__title">Основные значения {group.label}</h2>
          <ul class="ph-senses" role="list">
            {senses.map(([ru, en, exRu], i) => (
              <li key={i} class="ph-senses__item">
                <p class="ph-senses__ru"><Translation text={ru} /></p>
                {en && <GlossText as="p" class="example" lang="en" text={en} />}
                {exRu && <p class="ph-senses__tr"><Translation text={exRu} /></p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section class="section" aria-labelledby="ph-list-title">
        <h2 id="ph-list-title" class="section__title">Глаголы группы</h2>
        <ListControls
          status={status}
          onStatus={setStatus}
          q={q}
          onQ={setQ}
          counts={counts}
          searchLabel="Поиск по глаголам группы"
          placeholder="Например, give up или сдаваться"
        />
        {list.length === 0 ? (
          <EmptyState
            size="s"
            icon={SearchX}
            title="Ничего не нашлось"
            text={q ? 'Проверь написание или поищи по-русски.' : 'В этом фильтре пока пусто. Выбери «Все», чтобы увидеть всю группу.'}
            action={<Button variant="secondary" onClick={() => { setQ(''); setStatus('all'); }}>Показать все</Button>}
          />
        ) : (
          <ul class="coll-list" role="list">
            {list.slice(0, limit).map((it) => {
              const n = notesOf(it);
              const kind = classifyStructure(n.structure);
              return (
                <ItemRow
                  key={it.key}
                  item={it}
                  p={get(it)}
                  now={now}
                  meta={
                    <span class="coll-row__chips">
                      {kind && <Chip size="s">{grammarLabel(kind)}</Chip>}
                      {group.kind !== 'particle' && it.tag && <Chip size="s" tone="accent">{it.tag}</Chip>}
                    </span>
                  }
                  open={open.has(it.key)}
                  onToggle={() => toggle(it.key)}
                  onDetails={() => setSheet(it)}
                  notes={<PhrasalNotes item={it} notes={n} />}
                />
              );
            })}
          </ul>
        )}
        <MoreButton shown={Math.min(limit, list.length)} total={list.length} onMore={() => setLimit((l) => l + PAGE)} unit={VERB_FORMS} />
      </section>
      <WordSheet open={Boolean(sheet)} item={sheet} onClose={() => setSheet(null)} pageLink={false} />
    </div>
  );
}

/** Word order, particle meaning, collocations, senses and the example of one verb. */
export function PhrasalNotes({ item, notes }) {
  const { structure, particle, usage, senses } = notes;
  return (
    <dl class="ph-notes">
      {structure && (
        <div class="ph-notes__row">
          <dt>Порядок слов</dt>
          <dd>{structure}</dd>
        </div>
      )}
      {particle && (
        <div class="ph-notes__row">
          <dt>Что даёт частица</dt>
          <dd>{particle}</dd>
        </div>
      )}
      {usage.length > 0 && (
        <div class="ph-notes__row">
          <dt>Сочетания</dt>
          <dd>
            <ul class="ph-notes__usage" role="list">
              {usage.map((u) => <li key={u} lang="en"><GlossText text={u} /></li>)}
            </ul>
          </dd>
        </div>
      )}
      {senses.length > 0 && (
        <div class="ph-notes__row">
          <dt>Значения</dt>
          <dd>
            <ol class="ph-notes__senses">
              {senses.map(([ru, en, exRu], i) => (
                <li key={i}>
                  <span class="ph-notes__sense"><Translation text={ru} /></span>
                  {en && <GlossText class="example" lang="en" text={en} />}
                  {exRu && <span class="ph-notes__tr"><Translation text={exRu} /></span>}
                </li>
              ))}
            </ol>
          </dd>
        </div>
      )}
      {item.ex && (
        <div class="ph-notes__row">
          <dt>Пример</dt>
          <dd>
            <GlossText class="example" lang="en" text={item.ex} />
            {item.exRu && <span class="ph-notes__tr"><Translation text={item.exRu} /></span>}
          </dd>
        </div>
      )}
      {!structure && !particle && !usage.length && !senses.length && !item.ex && (
        <div class="ph-notes__row">
          <dt>Заметки</dt>
          <dd>Пометок пока нет. Открой «Подробнее», чтобы добавить свои.</dd>
        </div>
      )}
    </dl>
  );
}

// ---------------------------------------------------------------- grammar run

function GrammarHost({ data, group, rng = Math.random }) {
  const notesOf = (it) => phrasalNotes(data, it.en, progress.peek().get(it.key)?.lexical);
  const make = () => grammarQuestions(group.items, notesOf, { rng, limit: GRAMMAR_ROUND });
  const [round, setRound] = useState(() => ({ n: 0, questions: make() }));
  const title = `Грамматика: ${group.kind === 'all' ? 'все глаголы' : group.label}`;
  useDocumentTitle(title);
  const exit = () => back(groupPath(group.id));
  const restart = (subset) => {
    const questions = subset?.length
      ? grammarQuestions(subset.map((s) => s.item), notesOf, { rng })
      : make();
    setRound((r) => ({ n: r.n + 1, questions }));
  };
  return <GrammarRun key={round.n} questions={round.questions} title={title} onExit={exit} onRestart={restart} rng={rng} />;
}
