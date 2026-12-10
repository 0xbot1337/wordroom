// «Случайные слова» (one big card at a time) and «Лента» (a compact scrolling list) of the Library.
// Both walk the same shuffled, filtered result list; the shuffle seed lives in the URL (Library).
import { useEffect, useState } from 'preact/hooks';
import { Star, ArrowRight, ArrowLeft, GraduationCap, Check, Shuffle, ExternalLink, CircleCheck } from 'lucide-preact';
import {
  AudioButton, Button, EmptyState, GlossText, IconButton, Kbd, LevelChip, Translation, cx,
} from '../../components/index.js';
import { progress, updateItem } from '../../lib/store.js';
import { markKnown, toggleFavorite } from '../../lib/study.js';
import { useHotkeys } from '../../lib/hotkeys.js';
import { href } from '../../lib/router.js';
import { toastSuccess } from '../../lib/toast.js';
import { posLabel, formatNumber } from '../../lib/labels.js';
import { loadCard } from './random.js';

/** { card, loading } for an entry: item, definition and example load lazily (cached). */
function useCard(e) {
  const [state, setState] = useState({ key: null, card: null });
  useEffect(() => {
    let alive = true;
    if (!e) return undefined;
    loadCard(e).then((card) => { if (alive) setState({ key: e.key, card }); });
    return () => { alive = false; };
  }, [e?.key]);
  return state.key === e?.key ? state.card : null;
}

/** Learner's relation to an entry: which quick actions make sense. */
export function quickState(p) {
  const status = p?.status ?? 'new';
  return { fav: Boolean(p?.fav), queued: Boolean(p?.queued), canLearn: status === 'new', canKnow: status !== 'known' };
}

const wordHref = (e) => (e.c === 'words' ? href(`/word/${encodeURIComponent(e.id)}`) : e.c === 'custom' ? null : href(`/word/${encodeURIComponent(e.id)}?c=${e.c}`));

function queue(e, p) {
  if (p?.queued) {
    updateItem(e.c, e.id, { queued: null });
    return;
  }
  updateItem(e.c, e.id, { queued: Date.now() });
  toastSuccess(`«${e.en}» попадёт в ближайшее занятие`);
}

export function RandomCards({ results, onReshuffle, onOpen }) {
  const [i, setI] = useState(0);
  const total = results.length;
  const e = results[i] ?? null;
  const card = useCard(e);
  useEffect(() => { if (results[i + 1]) loadCard(results[i + 1]); }, [i, results]);
  const next = () => setI((n) => Math.min(n + 1, total));
  const prev = () => setI((n) => Math.max(n - 1, 0));
  useHotkeys({ ArrowRight: next, Space: next, ArrowLeft: prev }, { enabled: Boolean(e) });

  if (!total) return null;
  if (!e) {
    return (
      <EmptyState
        icon={CircleCheck}
        title="Это все слова с такими фильтрами"
        text="Перемешай ещё раз, чтобы пройти их в другом порядке, или измени фильтры."
        action={<Button icon={Shuffle} onClick={() => { setI(0); onReshuffle(); }}>Перемешать</Button>}
      />
    );
  }
  const p = progress.value.get(e.key);
  const q = quickState(p);
  const item = card?.item;
  const ipa = item?.ipa || e.ipa;
  const link = wordHref(e);
  const learn = () => { queue(e, p); if (!q.queued) next(); };
  const know = () => { markKnown(e.c, e.id); toastSuccess(`«${e.en}» отмечено как известное`); next(); };

  return (
    <section class="lib-rand" aria-label="Случайные слова">
      <article class="lib-rand__card">
        <div class="lib-rand__top">
          <span class="lib-rand__chips">
            {e.level && <LevelChip level={e.level} lsrc={e.lsrc} fine={e.fine ?? item?.fine} />}
            {e.pos && <span class="chip chip--neutral chip--m"><span class="chip__text">{posLabel(e.pos)}</span></span>}
          </span>
          <span class="lib-rand__count" aria-live="polite">{formatNumber(i + 1)} из {formatNumber(total)}</span>
        </div>
        <div class="lib-rand__word-row">
          <h2 class="headword lib-rand__word" lang="en">{e.en}</h2>
          <AudioButton id={e.c === 'words' ? e.id : null} text={e.en} clip={item?.audio ?? e.audio} size="l" variant="soft" />
        </div>
        {ipa && <p class="lib-rand__ipa ipa" lang="en-fonipa">/{ipa}/</p>}
        <div class="lib-rand__body">
          {card?.def && <GlossText as="p" class="lib-rand__def" lang="en" text={card.def} />}
          {card?.ex && (
            <div class="lib-rand__ex">
              <div class="lib-rand__ex-row">
                <GlossText as="p" class="example" lang="en" text={card.ex.en} />
                <AudioButton kind="sentence" text={card.ex.en} size="s" />
              </div>
              {card.ex.ru && <Translation block text={card.ex.ru} />}
            </div>
          )}
          <p class="lib-rand__ru"><Translation text={e.ru} label="Показать перевод слова" /></p>
        </div>
        <div class="lib-rand__actions">
          <Button size="l" icon={ArrowRight} onClick={next} class="lib-rand__next">
            Дальше <Kbd>→</Kbd>
          </Button>
          {(q.canLearn || q.queued) && (
            <Button size="l" variant={q.queued ? 'soft' : 'secondary'} icon={q.queued ? Check : GraduationCap} aria-pressed={q.queued} onClick={learn}>
              {q.queued ? 'В очереди' : 'Учить'}
            </Button>
          )}
          {q.canKnow && <Button size="l" variant="secondary" icon={Check} onClick={know}>Знаю</Button>}
          <Button size="l" variant={q.fav ? 'soft' : 'secondary'} icon={Star} aria-pressed={q.fav} onClick={() => toggleFavorite(e.c, e.id)}>
            {q.fav ? 'В избранном' : 'В избранное'}
          </Button>
        </div>
        <div class="lib-rand__foot">
          <Button variant="ghost" icon={ArrowLeft} onClick={prev} disabled={i === 0}>Назад</Button>
          {link
            ? <Button variant="ghost" icon={ExternalLink} href={link}>Открыть слово</Button>
            : <Button variant="ghost" icon={ExternalLink} onClick={() => onOpen(e)}>Подробнее</Button>}
          <Button variant="ghost" icon={Shuffle} onClick={() => { setI(0); onReshuffle(); }}>Перемешать</Button>
        </div>
      </article>
    </section>
  );
}

const FEED_STEP = 12;

function FeedItem({ e, onOpen }) {
  const card = useCard(e);
  const p = progress.value.get(e.key);
  const q = quickState(p);
  const item = card?.item;
  const ipa = item?.ipa || e.ipa;
  const link = wordHref(e);
  return (
    <li class="lib-feed__item">
      <div class="lib-feed__head">
        {link
          ? <a class="lib-feed__en word" lang="en" href={link}>{e.en}</a>
          : <button type="button" class="lib-feed__en word" lang="en" onClick={() => onOpen(e)}>{e.en}</button>}
        {ipa && <span class="lib-row__ipa ipa" lang="en-fonipa">/{ipa}/</span>}
        {e.level && <LevelChip level={e.level} lsrc={e.lsrc} fine={e.fine ?? item?.fine} size="s" />}
        <span class="lib-feed__tools">
          <AudioButton id={e.c === 'words' ? e.id : null} text={e.en} clip={item?.audio ?? e.audio} size="s" />
          <IconButton icon={Star} label={`В избранное: ${e.en}`} pressed={q.fav} size="s" class={cx('lib-fav', q.fav && 'is-on')} onClick={() => toggleFavorite(e.c, e.id)} />
          {(q.canLearn || q.queued) && (
            <IconButton icon={q.queued ? Check : GraduationCap} label={q.queued ? `Убрать из очереди: ${e.en}` : `Учить: ${e.en}`} pressed={q.queued} size="s" onClick={() => queue(e, p)} />
          )}
        </span>
      </div>
      {card?.def && <GlossText as="p" class="lib-feed__def" lang="en" text={card.def} />}
      {card?.ex && <GlossText as="p" class="lib-feed__ex example" lang="en" text={card.ex.en} />}
      <p class="lib-feed__ru"><Translation text={e.ru} /></p>
    </li>
  );
}

export function Feed({ results, onOpen }) {
  const [limit, setLimit] = useState(FEED_STEP);
  useEffect(() => { setLimit(FEED_STEP); }, [results]);
  if (!results.length) return null;
  return (
    <>
      <ul class="lib-feed" role="list" aria-label="Лента слов">
        {results.slice(0, limit).map((e) => <FeedItem key={e.key} e={e} onOpen={onOpen} />)}
      </ul>
      {results.length > limit && (
        <div class="lib-more">
          <p class="muted">Показано {formatNumber(Math.min(limit, results.length))} из {formatNumber(results.length)}</p>
          <Button variant="secondary" onClick={() => setLimit((n) => n + FEED_STEP)}>Показать ещё</Button>
        </div>
      )}
    </>
  );
}
