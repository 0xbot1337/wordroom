import {SuggestWords} from './SuggestWords.jsx';
// The hover-glossary popover (spec/v3-plan.md F2) and the «Добавить в мои слова» dialog.
// Loaded lazily by GlossHost on the first open. position: fixed, flipped/shifted into the viewport,
// no effect on the layout of the page below.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Star, BookOpen, GraduationCap, Plus, Check } from 'lucide-preact';
import { progress, updateItem } from '../lib/store.js';
import { toggleFavorite } from '../lib/study.js';
import { phraseAt } from './phrases.js';
import { lookup } from '../lib/glossary.js';
import { reportWords, sharingWords } from '../lib/word-reports.js';
import { posLabel } from '../lib/labels.js';
import { buildPath, navigate } from '../lib/router.js';
import { toastSuccess } from '../lib/toast.js';
import { glossOpen, glossAdd, closeGloss } from './gloss-state.js';
import { placePopover } from './gloss-dom.js';
import { AudioButton } from './AudioButton.jsx';
import { Button } from './Button.jsx';
import { LevelChip } from './Chip.jsx';
import { Translation } from './Translation.jsx';
import { cx } from './cx.js';
import { CustomWordDialog } from '../views/library/CustomWordDialog.jsx';

/** Learner's relation to the looked-up item: { fav, queued, learning }. */
export function itemState(p) {
  return {
    fav: Boolean(p?.fav),
    queued: Boolean(p?.queued),
    learning: Boolean(p) && p.status !== 'new' && (p.status === 'learning' || p.status === 'review' || p.status === 'known'),
  };
}

function Panel({ open }) {
  const { token, anchor, via, term = false, ru: ownRu = '' } = open;
  const [phrases, setPhrases] = useState([]);
  useEffect(() => {
    let alive = true, nodes = [];
    setPhrases([]);
    if (term) return undefined;
    phraseAt(anchor).then(hit => {
      if (!alive || !hit) return;
      nodes = hit.nodes;
      for (const el of nodes) el.classList.add('gw-linked');
      setPhrases(hit.rows);
    });
    return () => { alive = false; for (const el of nodes) el.classList.remove('gw-linked'); };
  }, [anchor]);
  const [entry, setEntry] = useState(null);
  const [pos, setPos] = useState(null);
  const ref = useRef(null);

  useEffect(() => {
    let alive = true;
    setEntry(null);
    lookup(token, { term }).then((e) => {
      if (!alive) return;
      setEntry(e);
      // a lower-case word the learner tapped and the dictionary cannot open (a name starts with a capital)
      if (!e.known && !e.extra && !ownRu && via !== 'hover' && token === token.toLowerCase()) reportWords([e.token]);
    }, () => { if (alive) setEntry({ token, known: false }); });
    return () => { alive = false; };
  }, [token]);

  const place = () => {
    const el = ref.current;
    if (!el) return;
    if (!anchor?.isConnected) { closeGloss(); return; } // the text was re-rendered under the popover
    const r = anchor.getClientRects()[0] ?? anchor.getBoundingClientRect();
    const vp = { w: document.documentElement.clientWidth || window.innerWidth, h: window.innerHeight };
    setPos(placePopover(r, { w: 340, h: el.offsetHeight }, vp));
  };
  useLayoutEffect(place, [anchor, entry, token, phrases]);
  useEffect(() => {
    if (via === 'key') ref.current?.focus({ preventScroll: true });
  }, [via, token]);

  const p = entry?.known ? progress.value.get(`${entry.collection}:${entry.id}`) : null;
  const st = itemState(p);

  const openWord = () => {
    closeGloss();
    navigate(buildPath(`/word/${encodeURIComponent(entry.id)}`, {}, entry.collection === 'words' ? {} : { c: entry.collection }));
  };
  const learn = () => {
    if (st.queued) updateItem(entry.collection, entry.id, { queued: null });
    else {
      updateItem(entry.collection, entry.id, { queued: Date.now() });
      toastSuccess(`«${entry.lemma}» попадёт в ближайшее занятие`);
    }
  };

  return (
    <div
      ref={ref}
      class={cx('gloss-pop', pos && `gloss-pop--${pos.placement}`)}
      role="dialog"
      aria-label={`Слово ${token}`}
      tabIndex={-1}
      style={pos ? { left: `${pos.left}px`, top: `${pos.top}px`, width: `${pos.width}px` } : { left: 0, top: 0, visibility: 'hidden' }}
    >
      {phrases.map(row => (
        <div class="phrase-hit" key={row.id}>
          <span class="muted">{row.c === 'phrasal' ? 'Фразовый глагол' : 'Коллокация'}</span>
          <a lang="en" href={'#/word/' + encodeURIComponent(row.id) + '?c=' + row.c} onClick={closeGloss}>{row.en} ↗</a>
          <Translation text={row.ru} />
        </div>
      ))}
      {!entry && <p class="gloss-pop__word word" lang="en">{token}</p>}
      {entry && !entry.known && (entry.extra || ownRu) && (
        <>
          <div class="gloss-pop__head">
            <p class="gloss-pop__word word" lang="en">{term ? token : entry.lemma}</p>
            <AudioButton text={term ? token : entry.lemma} size="s" />
          </div>
          {!term && entry.note && <p class="gloss-pop__note" lang="en">{entry.note}</p>}
          {entry.ipa && <p class="gloss-pop__meta"><span class="ipa" lang="en-fonipa">/{entry.ipa}/</span></p>}
          <p class="gloss-pop__ru"><Translation text={ownRu || entry.ru} /></p>
          {!term && entry.from && (
            <p class="gloss-pop__note">Рядом со словом <a lang="en" href={`#/word/${encodeURIComponent(entry.from.id)}`} onClick={closeGloss}>{entry.from.en}</a></p>
          )}
          <div class="gloss-pop__actions">
            <Button size="s" variant="secondary" icon={Plus} onClick={() => { glossAdd.value = { en: term ? token : entry.lemma, ru: ownRu || entry.ru }; closeGloss(); }}>Добавить в мои слова</Button>
          </div>
        </>
      )}
      {entry && !entry.known && !entry.extra && !ownRu && (
        <>
          <p class="gloss-pop__word word" lang="en">{token}</p>
          <p class="gloss-pop__def">Этого слова пока нет в словаре Wordroom.</p>
          {sharingWords() ? <p class="gloss-pop__note">Мы запомним его без привязки к тебе и рассмотрим для словаря.</p> : <SuggestWords key={token} word={token}/>}
          <div class="gloss-pop__actions">
            <Button size="s" variant="secondary" icon={Plus} onClick={() => { glossAdd.value = { en: token, ru: '' }; closeGloss(); }}>Добавить в мои слова</Button>
          </div>
        </>
      )}
      {entry?.known && (
        <>
          <div class="gloss-pop__head">
            <p class="gloss-pop__word word" lang="en">{entry.lemma}</p>
            <AudioButton id={entry.collection === 'words' ? entry.id : null} text={entry.lemma} clip={entry.audio} size="s" />
          </div>
          {entry.note && <p class="gloss-pop__note" lang="en">{entry.note}</p>}
          <p class="gloss-pop__meta">
            {entry.ipa && <span class="ipa" lang="en-fonipa">/{entry.ipa}/</span>}
            {entry.pos && <span class="gloss-pop__pos">{posLabel(entry.pos, { short: true })}</span>}
            {entry.level && <LevelChip level={entry.level} lsrc={entry.lsrc} fine={entry.fine} size="s" />}
          </p>
          {entry.def && <p class="gloss-pop__def" lang="en">{entry.def}</p>}
          {entry.ru && <p class="gloss-pop__ru"><Translation text={entry.ru} /></p>}
          <div class="gloss-pop__actions">
            <Button size="s" variant="secondary" icon={BookOpen} onClick={openWord}>Открыть в словаре</Button>
            <Button size="s" variant={st.queued ? 'soft' : 'secondary'} icon={st.queued || st.learning ? Check : GraduationCap} aria-pressed={st.queued} disabled={st.learning && !st.queued} onClick={learn}>
              {st.learning && !st.queued ? 'Уже учишь' : st.queued ? 'В очереди' : 'Учить'}
            </Button>
            <Button size="s" variant={st.fav ? 'soft' : 'secondary'} icon={Star} aria-pressed={st.fav} onClick={() => toggleFavorite(entry.collection, entry.id)}>
              {st.fav ? 'В избранном' : 'В избранное'}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export function GlossPopover() {
  const open = glossOpen.value;
  const add = glossAdd.value;
  return (
    <>
      {open && <Panel key={open.token} open={open} />}
      <CustomWordDialog
        open={Boolean(add)}
        initialEn={add?.en ?? ''}
        initialRu={add?.ru ?? ''}
        onClose={() => { glossAdd.value = null; }}
        onSaved={() => { glossAdd.value = null; }}
      />
    </>
  );
}
