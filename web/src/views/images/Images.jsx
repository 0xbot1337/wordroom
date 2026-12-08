// «С картинок»
//   /images               decks by category (topic filter ?topic=<category>), progress per deck
//   /images/:deck         one deck ('45' or 'photo:45'): original photo, corrections, words and
//                         expressions with status, study notes, structures, templates with gaps,
//                         comparisons (synonyms / antonyms / «не путать») — ?tab=compare
// Learning, review and practice runs go to /learn, /review and /practice/<mode> with the deck
// (or 'category:<title>') as scope.
import { Fragment } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { SearchX, Equal, ArrowLeftRight, EqualNot, ExternalLink, TriangleAlert, ImageOff } from 'lucide-preact';
import { progress } from '../../lib/store.js';
import { getImages } from '../../lib/data.js';
import { useAsync, useDocumentTitle } from '../../lib/hooks.js';
import { navigate, href } from '../../lib/router.js';
import { pageTitle } from '../../lib/ui.js';
import { countLabel, formatNumber } from '../../lib/labels.js';
import { Button, Card, Chip, EmptyState, ErrorState, Skeleton, Tabs, TabPanel } from '../../components/index.js';
import { adaptImage, WordSheet } from '../../study/index.js';
import { itemPos } from '../../study/text.js';
import { progressStats, progressGetter, filterItems, studyLinks, isLearned } from '../phrasal/model.js';
import { ProgressSummary, StudyActions, ListControls, ItemRow, BackLink, MoreButton, TemplateText } from '../phrasal/collection-ui.jsx';
import { categoriesOf, correctionsFor, deckComparisons, deckItems, deckPath, photoUrl, resolveDeckId, imageSearchText } from './model.js';
import './images.css';

export const ITEM_FORMS = ['слово и выражение', 'слова и выражения', 'слов и выражений'];
const DECK_FORMS = ['подборка', 'подборки', 'подборок'];
const PAGE = 60;
const KIND_ICONS = { synonyms: Equal, antonyms: ArrowLeftRight, differences: EqualNot };
const KIND_HINTS = {
  synonyms: 'Близкие по смыслу: запомни, чем они отличаются оттенком.',
  antonyms: 'Противоположности: учи парами, так легче вспомнить обе.',
  differences: 'Похожи по форме или смыслу, но означают разное.',
};

let cache = { data: null };
export async function loadImages() {
  const data = await getImages();
  if (cache.data !== data) {
    const entries = data.entries || [];
    const items = entries.map((e) => adaptImage(e, data));
    const itemById = new Map(items.map((it) => [it.id, it]));
    const entryById = new Map(entries.map((e) => [e.id, e]));
    cache = { data, items, itemById, entryById };
  }
  return cache;
}

export default function Images({ params = {}, query = {} }) {
  const res = useAsync(loadImages, []);
  if (res.error) {
    return (
      <div class="page coll-page">
        <PageHead title="С картинок" />
        <ErrorState error={res.error} onRetry={res.reload} />
      </div>
    );
  }
  if (res.loading || !res.data) {
    return (
      <div class="page coll-page" aria-busy="true">
        <PageHead title="С картинок" />
        {res.slow && <Skeleton lines={6} />}
      </div>
    );
  }
  const lib = res.data;
  if (!params.deck) return <ImagesIndex lib={lib} topic={typeof query.topic === 'string' ? query.topic : ''} />;
  const id = resolveDeckId(params.deck, lib.data.decks || []);
  const deck = id ? lib.data.decks.find((d) => d.id === id) : null;
  if (!deck) return <DeckNotFound />;
  return <DeckPage key={deck.id} lib={lib} deck={deck} tab={query.tab === 'compare' ? 'compare' : 'items'} />;
}

function PageHead({ title, lead, back: backLink }) {
  return (
    <header class="page-head coll-head">
      <div class="page-head__text">
        {backLink}
        <h1>{title}</h1>
        {lead && <p class="page-head__lead coll-head__lead">{lead}</p>}
      </div>
    </header>
  );
}

function DeckNotFound() {
  return (
    <div class="page coll-page">
      <PageHead title="Подборка не найдена" back={<BackLink href={href('/images')}>Все подборки</BackLink>} />
      <EmptyState icon={SearchX} title="Такой подборки нет" text="Возможно, ссылка устарела. Открой список подборок и выбери нужную." action={<Button href={href('/images')}>К списку подборок</Button>} />
    </div>
  );
}

// ---------------------------------------------------------------- index

function ImagesIndex({ lib, topic }) {
  useDocumentTitle('С картинок');
  const { data, items } = lib;
  const decks = data.decks || [];
  const get = progressGetter(progress.value);
  const cats = useMemo(() => categoriesOf(decks), [decks]);
  const active = cats.some((c) => c.title === topic) ? topic : '';
  const total = progressStats(items, get);
  const shownDecks = active ? decks.filter((d) => d.category === active) : decks;
  const topicItems = active ? items.filter((it) => (it.tags || []).includes(active)) : [];
  const setTopic = (t) => navigate(t ? `/images?${new URLSearchParams({ topic: t })}` : '/images', { replace: true });

  return (
    <div class="page coll-page">
      <PageHead
        title="С картинок"
        lead={`${countLabel(decks.length, DECK_FORMS)} по исходным картинкам, ${countLabel(items.length, ITEM_FORMS)}. Одно слово может быть в нескольких подборках, прогресс у него общий.`}
      />
      <Card class="coll-overview" padding="l">
        <ProgressSummary stats={total} unit={ITEM_FORMS} />
        <StudyActions links={studyLinks('images', 'all')} stats={total} label="Занятия по всем подборкам" />
      </Card>

      <section class="section" aria-labelledby="img-topics-title">
        <h2 id="img-topics-title" class="section__title">Темы</h2>
        <div class="img-topics" role="group" aria-label="Тема подборок">
          <Chip selected={!active} onClick={() => setTopic('')}>Все темы</Chip>
          {cats.map((c) => (
            <Chip key={c.title} selected={active === c.title} onClick={() => setTopic(active === c.title ? '' : c.title)}>
              {c.title}
            </Chip>
          ))}
        </div>
        {active && (
          <Card class="coll-overview img-topic" padding="m">
            <p class="img-topic__title">
              Тема «{active}»: {countLabel(topicItems.length, ITEM_FORMS)} в {countLabel(shownDecks.length, ['подборке', 'подборках', 'подборках'])}
            </p>
            <ProgressSummary stats={progressStats(topicItems, get)} unit={ITEM_FORMS} size="s" />
            <StudyActions links={studyLinks('images', `category:${active}`)} stats={progressStats(topicItems, get)} label={`Занятия по теме «${active}»`} />
          </Card>
        )}
      </section>

      <section class="section" aria-labelledby="img-decks-title">
        <h2 id="img-decks-title" class="section__title">{active ? `Подборки темы «${active}»` : 'Все подборки'}</h2>
        <ul class="grid-cards coll-groups" role="list">
          {shownDecks.map((d) => {
            const list = deckItems(items, d.id);
            return (
              <li key={d.id}>
                <DeckCard deck={d} count={list.length} stats={progressStats(list, get)} />
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function DeckCard({ deck, count, stats }) {
  const links = studyLinks('images', deck.id);
  const titleId = `deck-${deck.id.replace(/[^\w-]/g, '_')}`;
  return (
    <article class="card card--pad-m img-deck" aria-labelledby={titleId}>
      <p class="img-deck__cat">{deck.category}</p>
      <h3 id={titleId} class="img-deck__title">
        <a href={href(deckPath(deck.id))} class="img-deck__link">{deck.title}</a>
      </h3>
      <p class="img-deck__count">{countLabel(count, ITEM_FORMS)}</p>
      <ProgressSummary stats={stats} unit={ITEM_FORMS} size="s" />
      <div class="img-deck__actions">
        {stats.fresh > 0 ? (
          <Button href={links.learn} aria-label={`Учить: ${deck.title}`}>Учить</Button>
        ) : stats.due > 0 ? (
          <Button href={links.review} aria-label={`Повторить: ${deck.title}`}>Повторить</Button>
        ) : null}
        <Button variant="soft" href={links.cards} aria-label={`Карточки: ${deck.title}`}>Карточки</Button>
        <Button variant="soft" href={links.quiz} aria-label={`Тест: ${deck.title}`}>Тест</Button>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------- deck page

function DeckPage({ lib, deck, tab }) {
  const { data, items, itemById, entryById } = lib;
  useDocumentTitle(deck.title);
  useEffect(() => {
    pageTitle.value = deck.title;
    return () => { if (pageTitle.peek() === deck.title) pageTitle.value = null; };
  }, [deck.title]);
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [sheet, setSheet] = useState(null);
  const get = progressGetter(progress.value);
  const now = new Date();
  const list = useMemo(() => deckItems(items, deck.id), [items, deck.id]);
  const stats = progressStats(list, get);
  const corrections = correctionsFor(data, deck);
  const comparisons = useMemo(() => deckComparisons(data, deck, (id) => itemById.get(id)), [data, deck, itemById]);
  const cmpCount = comparisons.reduce((n, g) => n + g.list.length, 0);
  const shown = filterItems(list, get, { status, q, textOf: (it) => imageSearchText(entryById.get(it.id)) });
  useEffect(() => setLimit(PAGE), [status, q]);
  const counts = { all: list.length, new: stats.fresh, learning: stats.learning, learned: stats.learned };
  const setTab = (t) => navigate(t === 'compare' ? `${deckPath(deck.id)}?tab=compare` : deckPath(deck.id), { replace: true });
  const current = cmpCount ? tab : 'items';
  const backHref = href(`/images?${new URLSearchParams({ topic: deck.category })}`);

  return (
    <div class="page coll-page">
      <PageHead
        title={deck.title}
        lead={`${deck.category}. ${countLabel(list.length, ITEM_FORMS)} с исходной картинки.`}
        back={<BackLink href={backHref}>Все подборки</BackLink>}
      />
      <Card class="coll-overview" padding="l">
        <ProgressSummary stats={stats} unit={ITEM_FORMS} />
        <StudyActions links={studyLinks('images', deck.id)} stats={stats} label={`Занятия: ${deck.title}`} />
      </Card>

      <div class={corrections.length ? 'img-source img-source--two' : 'img-source'}>
        <DeckPhoto deck={deck} />
        {corrections.length > 0 && (
          <section class="img-notes" aria-labelledby="img-notes-title">
            <h2 id="img-notes-title" class="img-notes__title">
              <TriangleAlert aria-hidden="true" />
              Что важно учесть
            </h2>
            <ul class="img-notes__list">
              {corrections.map((c, i) => <li key={i}>{c}</li>)}
            </ul>
          </section>
        )}
      </div>

      <section class="section" aria-label="Содержимое подборки">
        {cmpCount > 0 && (
          <Tabs
            id="deck"
            label="Содержимое подборки"
            value={current}
            onChange={setTab}
            tabs={[
              { id: 'items', label: 'Слова и выражения', count: formatNumber(list.length) },
              { id: 'compare', label: 'Сравнения', count: formatNumber(cmpCount) },
            ]}
          />
        )}
        <TabPanel tabsId="deck" id="items" active={current === 'items'} class="img-panel">
          <ListControls
            status={status}
            onStatus={setStatus}
            q={q}
            onQ={setQ}
            counts={counts}
            searchLabel="Поиск по подборке"
            placeholder="Слово, перевод или заметка"
          />
          {shown.length === 0 ? (
            <EmptyState
              size="s"
              icon={SearchX}
              title="Ничего не нашлось"
              text={q ? 'Проверь написание или поищи по-русски.' : 'В этом фильтре пока пусто. Выбери «Все», чтобы увидеть всю подборку.'}
              action={<Button variant="secondary" onClick={() => { setQ(''); setStatus('all'); }}>Показать все</Button>}
            />
          ) : (
            <ul class="coll-list" role="list">
              {shown.slice(0, limit).map((it) => (
                <ImageRow key={it.key} item={it} entry={entryById.get(it.id)} p={get(it)} now={now} onDetails={() => setSheet(it)} />
              ))}
            </ul>
          )}
          <MoreButton shown={Math.min(limit, shown.length)} total={shown.length} onMore={() => setLimit((l) => l + PAGE)} unit={ITEM_FORMS} />
        </TabPanel>
        {cmpCount > 0 && (
          <TabPanel tabsId="deck" id="compare" active={current === 'compare'} class="img-panel">
            <Comparisons groups={comparisons} get={get} onOpen={setSheet} />
          </TabPanel>
        )}
      </section>
      <WordSheet open={Boolean(sheet)} item={sheet} onClose={() => setSheet(null)} pageLink={false} />
    </div>
  );
}

/** The original photo: lazy, with alt text and a link to the full-size file. */
export function DeckPhoto({ deck }) {
  const [failed, setFailed] = useState(false);
  const src = photoUrl(deck.image);
  if (!src) return null;
  const alt = `Исходная картинка подборки «${deck.title}»: список слов и выражений, по которому собрана подборка`;
  return (
    <figure class="img-photo">
      {failed ? (
        <div class="img-photo__failed">
          <ImageOff aria-hidden="true" />
          <p>Картинка не загрузилась. Она появится, когда будет соединение.</p>
        </div>
      ) : (
        <a href={src} target="_blank" rel="noopener" class="img-photo__link" aria-label="Открыть исходную картинку в полном размере">
          <img src={src} alt={alt} loading="lazy" decoding="async" class="img-photo__img" onError={() => setFailed(true)} />
        </a>
      )}
      <figcaption class="img-photo__cap">
        <span>Исходная картинка</span>
        {!failed && (
          <a href={src} target="_blank" rel="noopener" class="img-photo__full">
            <ExternalLink aria-hidden="true" />
            <span>Открыть в полном размере</span>
          </a>
        )}
      </figcaption>
    </figure>
  );
}

function ImageRow({ item, entry, p, now, onDetails }) {
  const pos = itemPos(item);
  const sub = [];
  if (entry?.studyNote) sub.push(<p key="n" class="coll-row__sub img-row__note">{entry.studyNote}</p>);
  if (entry?.structure) sub.push(<p key="s" class="coll-row__sub"><span class="img-row__label">Структура.</span> {entry.structure}</p>);
  if (entry?.particleNote) sub.push(<p key="p" class="coll-row__sub"><span class="img-row__label">Частица.</span> {entry.particleNote}</p>);
  return (
    <ItemRow
      item={item}
      p={p}
      now={now}
      onDetails={onDetails}
      meta={
        <span class="coll-row__chips">
          {entry?.symbol && <span class="img-symbol" aria-label={`знак ${entry.symbol}`}>{entry.symbol}</span>}
          {pos && <span class="img-row__pos">{pos}</span>}
        </span>
      }
      sub={sub.length ? sub : null}
    />
  );
}

function Comparisons({ groups, get, onOpen }) {
  return (
    <div class="img-cmp">
      {groups.map((g) => {
        const Icon = KIND_ICONS[g.kind] ?? EqualNot;
        return (
          <section key={g.kind} class="img-cmp__group" aria-labelledby={`cmp-${g.kind}`}>
            <h3 id={`cmp-${g.kind}`} class="img-cmp__title">
              <Icon aria-hidden="true" />
              {g.label} <span class="img-cmp__n">{formatNumber(g.list.length)}</span>
            </h3>
            <p class="muted img-cmp__hint">{KIND_HINTS[g.kind]}</p>
            <ul class="img-cmp__list" role="list">
              {g.list.map((c) => (
                <li key={c.index} class="img-cmp__row">
                  {c.members.map((m, i) => {
                    const learned = isLearned(get(m));
                    return (
                      <Fragment key={m.key}>
                        {i > 0 && <Icon class="img-cmp__sep" aria-label={g.kind === 'antonyms' ? 'противоположно' : g.kind === 'synonyms' ? 'похоже на' : 'не путать с'} role="img" />}
                        <button type="button" class="img-cmp__member" onClick={() => onOpen(m)} aria-label={`${m.en.replace(/\.\.\.|…/g, '…')}: ${m.ru}. Подробнее`}>
                          <TemplateText en={m.en} class="img-cmp__en word" />
                          <span class="img-cmp__ru">{m.ru}</span>
                          {learned && <span class="visually-hidden">, выучено</span>}
                        </button>
                      </Fragment>
                    );
                  })}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
