// Full entry for any word, phrasal verb, image material or custom word: dictionary data plus
// the learner's own notes, lists, registers, tags, status and FSRS info. Used by the word page
// (views/word) and by WordSheet («Подробнее» in exercises).
import Nuance from './Nuance.jsx';
import {guides,contextClues,compareSenses} from './context-guides.js';
import './context-guides.css';
import { examplesOf, practicableSenses, senseKey, senseState } from './senses.js';
import { SenseDrill } from './SenseExercise.jsx';
import { abilities } from '../lib/mastery.js';
import { PrepUses } from '../views/prepositions/PrepUses.jsx';
import { usesOf } from '../views/prepositions/model.js';
import {useTips,Tips} from '../community/Tips.jsx';
import {FolderButton} from '../community/FolderButton.jsx';
import {updateGerman} from '../lib/store.js';
import Report from '../components/Report.jsx';
import { useEffect, useId, useState } from 'preact/hooks';
import { Star, Flag, ExternalLink, Plus, X as XIcon, Eye, EyeOff } from 'lucide-preact';
import { progress, defaultItem, updateItem } from '../lib/store.js';
import { setStatus, toggleFavorite, toggleHard } from '../lib/study.js';
import { findLemma, peekLemma, DataError, MESSAGES, resolveWord, getColloc, getPrepositions } from '../lib/data.js';
import { needsEnglishReview } from '../lib/english-review.js';
import { phrases, phraseContrasts } from '../lib/english-phrases.js';
import { useAsync } from '../lib/hooks.js';
import { normalize } from '../lib/normalize.js';
import { STATUS, REGISTERS, posLabel, plural, formatNumber } from '../lib/labels.js';
import { formatDay, relativeDay, dayKey } from '../lib/date.js';
import { Parallel } from './Parallel.jsx';
import { buildPath, href, navigate } from '../lib/router.js';
import { toast } from '../lib/toast.js';
import { State } from '../lib/srs.js';
import { AudioButton, Button, Chip, ErrorState, Field, GlossText, Select, Skeleton, Textarea, TextInput, Translation, cx } from '../components/index.js';
import { revealAllTranslations } from '../components/Translation.jsx';
import { glossOpen } from '../components/gloss-state.js';
import { adaptWord, adaptColloc, collocRows, resolveItem, keyOf } from './adapters.js';
import { loadDetails } from './details.js';
import { Ipa, ItemMeta, WordAudio } from './parts.jsx';
import { SemanticLinks } from './SemanticLinks.jsx';
import './word-extra.css';

const NOTE_FIELDS = [
  ['association', 'Моя ассоциация', 'ru'],
  ['memory', 'Как запомнить', 'ru'],
  ['personalExample', 'Мой пример из жизни', 'en'],
  ['source', 'Где встретил', 'ru'],
];
const LIST_FIELDS = [
  ['collocations', 'Сочетания'],
  ['synonyms', 'Синонимы'],
  ['antonyms', 'Антонимы'],
  ['family', 'Однокоренные слова'],
];
const MAX_LIST = 8;
const MAX_TAGS = 12;

/**
 * Collocations to show: the learner's own first, then details.coll ([{en, ru}], v3), else the old
 * string lists (phrasal usage + collocations). Deduplicated; entries carry `ru` when known.
 */
export function collocationList(own = [], d = {}, max = 12) {
  const dataRows = d.coll?.length
    ? d.coll.map((x) => ({ text: x.en, ru: x.ru || '' }))
    : [...(d.phrasal?.usage ?? []), ...(d.collocations ?? [])].map((text) => ({ text, ru: '' }));
  const seen = new Set();
  const out = [];
  for (const row of [...own.map((text) => ({ text, ru: '', mine: true })), ...dataRows]) {
    const k = normalize(row.text);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push({ text: String(row.text).trim(), ru: row.ru, mine: Boolean(row.mine) });
    if (out.length >= max) break;
  }
  return out;
}

/** «Показать все переводы» on the word page (resets when the page closes). */
function RevealAll() {
  useEffect(() => () => { revealAllTranslations.value = false; }, []);
  const on = revealAllTranslations.value;
  return (
    <Button variant="ghost" icon={on ? EyeOff : Eye} aria-pressed={on} class="wd-revealall" onClick={() => { revealAllTranslations.value = !on; }}>
      {on ? 'Скрыть все переводы' : 'Показать все переводы'}
    </Button>
  );
}

/** Learner's list + dictionary list, learner's first, deduplicated by normalize(). */
export function mergeLists(own = [], data = [], max = 12) {
  const seen = new Set();
  const out = [];
  for (const [v, mine] of [...own.map((x) => [x, true]), ...data.map((x) => [x, false])]) {
    const k = normalize(v);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push({ text: String(v).trim(), mine });
    if (out.length >= max) break;
  }
  return out;
}

/** «a, b; c» → ['a', 'b', 'c'] (≤ 12 tags, ≤ 35 chars, deduplicated). */
export function parseTags(text) {
  const out = [];
  const seen = new Set();
  for (const raw of String(text ?? '').split(/[,;]/)) {
    const t = raw.replace(/\s+/g, ' ').trim().slice(0, 35);
    const k = normalize(t);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

const fmt1 = typeof Intl !== 'undefined' ? new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }) : null;

/** «2,3 дня», «1 день», «15 дней». */
export function formatDays(n) {
  const v = Math.round((Number(n) || 0) * 10) / 10;
  const text = fmt1 ? fmt1.format(v) : String(v);
  return `${text} ${Number.isInteger(v) ? plural(v, ['день', 'дня', 'дней']) : 'дня'}`;
}

/** FSRS summary lines for a progress item. */
export function srsSummary(p, now = new Date()) {
  if (!p || p.status === 'new' || (!p.card && p.status !== 'known' && p.status !== 'paused')) {
    return p?.status === 'learning' ? ['Слово в изучении: первое повторение будет после занятия.'] : ['Слово ещё не в повторении.'];
  }
  if (p.status === 'known') return ['Отмечено как известное: в повторение не попадает.'];
  if (p.status === 'paused') return ['Отложено: в повторение не попадает, пока не вернёшь.'];
  const lines = [];
  const due = p.card.due ? new Date(p.card.due) : null;
  if (due) {
    const key = dayKey(due);
    const today = dayKey(now);
    const rel = relativeDay(key, today);
    lines.push(key <= today ? `Повторить: ${rel === 'сегодня' ? 'сегодня' : `${rel}, пора`}` : `Следующее повторение: ${rel}, ${formatDay(due, now)}`);
  }
  if (Number(p.card.state) !== State.New) lines.push(`Стабильность памяти: ${formatDays(p.card.stability)}`);
  const reps = Number(p.card.reps) || 0;
  const lapses = Number(p.card.lapses) || 0;
  lines.push(`Повторений: ${formatNumber(reps)}, забываний: ${formatNumber(lapses)}`);
  return lines;
}

/**
 * Link to a dictionary word by its headword. search.json (≈400 KB) is not loaded just to draw the
 * chips: when it is already in memory the chip is a link; otherwise it is a button that looks the lemma
 * up when pressed. A word or expression without an entry of its own opens the glossary popover with its
 * translation, sound and «Добавить в мои слова», so no related word is dead text.
 */
/** Sound-alike / easily confused words: word, hidden translation, Russian note on the difference. */
function NoteList({ items, linkable, onOpenWord }) {
  return (
    <ul class="wd-notes-list" role="list">
      {items.map((x) => (
        <li key={x.en} class="wd-notes-list__item">
          <span class="wd-notes-list__head">
            {linkable ? <LemmaLink lemma={x.en} ru={x.ru} onOpenWord={onOpenWord} /> : <span class="wd-chip" lang="en">{x.en}</span>}
            {x.ru && <Translation text={x.ru} label="перевод" />}
          </span>
          {x.note && <p class="wd-notes-list__note">{x.note}</p>}
        </li>
      ))}
    </ul>
  );
}

export function LemmaLink({ lemma, ru = '', onOpenWord, mine = false }) {
  const [state, setState] = useState(() => peekLemma(lemma)); // row | null | undefined
  const [busy, setBusy] = useState(false);
  useEffect(() => { setState(peekLemma(lemma)); }, [lemma]);
  const cls = cx('wd-chip', mine && 'wd-chip--mine');
  const open = (id) => (onOpenWord ? onOpenWord(id) : navigate(`/word/${encodeURIComponent(id)}`));
  const peek = (anchor, key) => { glossOpen.value = { token: lemma, anchor, via: key ? 'key' : 'tap', term: true, ru }; };
  if (state === null) {
    return (
      <button type="button" class={cx(cls, 'wd-chip--link', 'wd-chip--extra')} lang="en" aria-haspopup="dialog" onClick={(e) => peek(e.currentTarget, e.detail === 0)}>
        {lemma}
      </button>
    );
  }
  if (state === undefined) {
    const lookUp = async (e) => {
      if (busy) return;
      const anchor = e.currentTarget;
      const key = e.detail === 0;
      setBusy(true);
      try {
        const row = await findLemma(lemma);
        setState(row ?? null);
        if (row) open(row.id);
        else peek(anchor, key);
      } catch (err) {
        toast(err?.message || 'Не получилось открыть слово. Проверь соединение и попробуй ещё раз.', { tone: 'error' });
      } finally {
        setBusy(false);
      }
    };
    return (
      <button type="button" class={cx(cls, 'wd-chip--link')} lang="en" aria-busy={busy || undefined} onClick={lookUp}>
        {lemma}
      </button>
    );
  }
  const id = state.id;
  const to = href(`/word/${encodeURIComponent(id)}`);
  const onClick = onOpenWord
    ? (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
        e.preventDefault();
        onOpenWord(id);
      }
    : undefined;
  return <a class={cx(cls, 'wd-chip--link')} href={to} lang="en" onClick={onClick}>{lemma}</a>;
}

/** Attribution under an example (Tatoeba authors and sentence links, Wiktionary). */
export function ExampleSource({ ex, headword }) {
  if (!ex) return null;
  if (ex.src === 'tatoeba' && ex.sid) {
    const link = (sid, text) => <a href={`https://tatoeba.org/ru/sentences/show/${sid}`} target="_blank" rel="noopener noreferrer">{text}</a>;
    return (
      <p class="wd-src">
        Tatoeba: {link(ex.sid, ex.author || `предложение ${ex.sid}`)}
        {ex.ruSid ? <>, перевод: {link(ex.ruSid, ex.ruAuthor || `предложение ${ex.ruSid}`)}</> : null}
      </p>
    );
  }
  const wiki = { ruwiktionary: ['ru.wiktionary.org', 'Викисловарь'], wiktionary: ['en.wiktionary.org', 'Wiktionary'], simplewiktionary: ['simple.wiktionary.org', 'Simple Wiktionary'] }[ex.src];
  if (wiki && headword) {
    return (
      <p class="wd-src">
        Пример: <a href={`https://${wiki[0]}/wiki/${encodeURIComponent(headword)}`} target="_blank" rel="noopener noreferrer">{wiki[1]}</a>
      </p>
    );
  }
  if (ex.src === 'wordnet') return <p class="wd-src">Пример: Open English WordNet</p>;
  return null;
}

function Section({ title, level, children, class: className }) {
  const id = `wd-${useId()}`;
  const H = level === 1 ? 'h2' : 'h3';
  return (
    <section class={cx('wd-sec', className)} aria-labelledby={id}>
      <H id={id} class="wd-sec__title">{title}</H>
      {children}
    </section>
  );
}

// Quarantined rows remain readable with their old notes and progress. Only
// the dictionary opts in, so exercise queues cannot resolve them by key.
async function dictionaryItem(collection, id) {
  if (needsEnglishReview(id)) {
    if (collection === 'words') {
      const row = await resolveWord(id, { dictionary: true });
      return row && adaptWord(row);
    }
    if (collection === 'colloc') {
      const { rows, patterns } = collocRows(await getColloc({ dictionary: true }));
      const row = rows.find((r) => r.id === id);
      return row && adaptColloc(row, { patterns });
    }
  }
  return resolveItem(keyOf(collection, id));
}

/** Every meaning with its own examples (at most three) and collocations. */
const withOwn = (d) => ({ ...d, senses: (d.senses ?? []).map((s, i, list) => ({ ...s, key: senseKey(s), ...(list.length > 1 ? { ex: examplesOf(d, i).slice(0, 3), coll: (d.coll ?? []).filter((x) => x.s === i).slice(0, 4) } : {}) })) });

const SENSE_STATE = { known: 'значение знакомо', shaky: 'повтори значение' };

function PhraseLink({ item, level, onOpenItem }) {
  const phrase = phrases.get(item.id);
  if (!phrase?.other) return null;
  const id = phrase.other;
  const other = phrases.get(id);
  const c = item.collection === 'phrasal' ? 'colloc' : 'phrasal';
  const same = phrase.senseId === other.senseId;
  const label = c === 'phrasal' ? 'Фразовый глагол' : 'Сочетание';
  return (
    <Section title={same ? 'Ещё один пример' : 'Другое значение'} level={level}>
      <p data-sense-id={other.senseId}>
        {onOpenItem
          ? <button type="button" class="wd-chip wd-chip--link" onClick={() => onOpenItem(keyOf(c, id))}>{label}</button>
          : <a class="wd-chip wd-chip--link" href={href(buildPath('/word/:id', { id }, { c }))}>{label}</a>}
        {' '}<span lang="en" class="word">{item.en}</span>{' '}<Translation text={other.ru} />
      </p>
    </Section>
  );
}

/**
 * Props:
 *   collection: 'words' | 'phrasal' | 'images' | 'custom' (default 'words') and id — or item (StudyItem)
 *   variant: 'page' (headword is the h1) | 'sheet' (headword is a paragraph, sections are h3)
 *   onOpenWord?(id) — open a related dictionary word in place (sheet); default: link to #/word/<id>
 *   onOpenItem?(key) — open a related image material / phrasal entry in place
 *   pageLink: show «Открыть страницу слова» (sheet, words only; default true)
 *   children: study actions of the word page, under the translation
 */
import { Intensity } from './Intensity.jsx';
export function WordDetails({ collection = 'words', id, item: given = null, variant = 'page', onOpenWord, onOpenItem, pageLink = true, children }) {
  const key = given?.key ?? keyOf(collection, id);
  const { data, error, loading, slow, reload } = useAsync(async () => {
    const item = given ?? (await dictionaryItem(collection, id));
    if (!item) throw new DataError('not-found', MESSAGES['not-found']);
    const details = await loadDetails(item);
    return { item, details };
  }, [key]);

  if (error) return <ErrorState error={error} onRetry={error.code === 'not-found' ? undefined : reload} title={error.code === 'not-found' ? 'Слово не найдено' : undefined} />;
  if (loading || !data) return <div class="wd wd--loading" aria-busy="true">{slow && <Skeleton lines={6} />}</div>;
  return <WordDetailsView item={data.item} details={data.details} variant={variant} onOpenWord={onOpenWord} onOpenItem={onOpenItem} pageLink={pageLink}>{children}</WordDetailsView>;
}

/** «Как это звучит»: who says it and where, humour and history (culture.js). */
function Culture({ word, level }) {
  const { data } = useAsync(() => import('./culture.js').then((m) => m.cultureOf(word)).catch(() => null), [word]);
  return data ? <Section title="Как это звучит" level={level}><p>{data}</p></Section> : null;
}

/** What the learner can do with the word: recognise, hear, write, use. */
function Abilities({ item, level }) {
  if (!item.skill) return null;
  return (
    <Section title="Насколько ты знаешь слово" level={level}>
      <dl class="wd-dl wd-dl--grid">
        {abilities(item).map((a) => <div key={a.id}><dt>{a.label}</dt><dd>{a.pct == null ? 'Пока нет ответов' : `${a.pct}%`}</dd></div>)}
      </dl>
    </Section>
  );
}

/** «Fun fact»: where the word comes from; the list loads apart from the card. */
function Origin({ word, level }) {
  const { data } = useAsync(() => import('../views/history/origins.js').then((m) => m.originOf(word)).catch(() => null), [word]);
  if (!data) return null;
  return (
    <Section title="Fun fact" level={level}>
      <GlossText as="p" text={data[0]} lang="en" />
      <Translation block text={data[1]} />
    </Section>
  );
}

/** Rendering part of WordDetails (item and details already loaded). */
export function WordDetailsView({ item, details, variant = 'page', onOpenWord, onOpenItem, pageLink = true, children }) {
  const page = variant === 'page';
  const lvl = page ? 1 : 2;
  const p = progress.value.get(item.key) ?? defaultItem(item.collection, item.id);
  const d = details ?? {};
  const c = item.collection;
  const guide=c==='words'&&guides.get(item.en.toLowerCase());
  const prepositions = useAsync(() => (c === 'words' ? getPrepositions() : Promise.resolve(null)), [c]);
  const prepWords = usesOf(prepositions.data?.words ?? [], item.en);
  const lists = p.lists ?? {};
  const isPhrase = c === 'colloc' || c === 'phrasal';
  const contrast = isPhrase && phraseContrasts.get(item.id);
  const senses = compareSenses(withOwn(d),contrast);
  // Sentences tied to a meaning stand with that meaning; the rest are listed apart.
  const shown = new Set(senses.flatMap((s) => s.ex.map((x) => x.en)));
  const all = d.examples?.length ? d.examples : item.examples ?? (item.ex ? [{ en: item.ex, ru: item.exRu }] : []);
  const examples = senses.length > 1 ? all.filter((e) => !shown.has(e.en)) : all;
  const relations = [
    ['Синонимы', mergeLists(lists.synonyms, d.synonyms)],
    ['Антонимы', mergeLists(lists.antonyms, d.antonyms)],
    ['Однокоренные', mergeLists(lists.family, d.family)],
    ['Связанные слова', mergeLists([], d.related)],
  ].filter(([, v]) => v.length);
  const collocations = collocationList(lists.collocations, d, 12);
  const linkable = c !== 'images';
  const Head = page ? 'h1' : 'p';

  return (
    <article class={cx('wd', `wd--${variant}`)} lang="ru" data-sense-id={isPhrase ? phrases.get(item.id)?.senseId : undefined}>
      <header class="wd-head">
        <ItemMeta item={item} />
        <div class="wd-head__word">
          <Head class="headword wd-head__headword" lang="en">{item.en}</Head>
          <WordAudio item={item} />
        </div>
        <Ipa item={item} details={details} />
        {d.symbol && <p class="wd-symbol" aria-label={`Символ ${d.symbol}`}>{d.symbol}</p>}
        <p class="wd-head__ru"><Translation text={item.ru} /></p>
        {(c === 'words' || c === 'colloc') && needsEnglishReview(item.id) && (
          <p class="wd-note">Значение на проверке. Пока оно доступно только для чтения.</p>
        )}
        <Parallel word={item.en}/>
        {children}
        <div class="wd-head__actions">
          {c!=='custom'&&<FolderButton itemKey={item.key} name={item.en}/>}
          <Button variant={p.fav ? 'soft' : 'secondary'} icon={Star} aria-pressed={Boolean(p.fav)} onClick={() => toggleFavorite(c, item.id)}>
            {p.fav ? 'В избранном' : 'В избранное'}
          </Button>
          <Button variant={p.hard ? 'soft' : 'secondary'} icon={Flag} aria-pressed={Boolean(p.hard)} onClick={() => toggleHard(c, item.id)}>
            {p.hard ? 'Трудное' : 'Отметить трудным'}
          </Button>
          <div class="wd-status">
            <Field label="Статус">
              <Select value={p.status ?? 'new'} onChange={(v) => setStatus(c, item.id, v)} options={Object.entries(STATUS).map(([value, label]) => ({ value, label }))} />
            </Field>
          </div>
        </div>
        <Intensity word={item.en}/>
        {page && <RevealAll />}
        <ul class="wd-srs" role="list" aria-label="Интервальное повторение">
          {srsSummary(p).map((line) => <li key={line}>{line}</li>)}
        </ul>
        {!page && pageLink && c === 'words' && (
          <a class="wd-pagelink" href={href(`/word/${encodeURIComponent(item.id)}`)}>
            Открыть страницу слова <ExternalLink aria-hidden="true" />
          </a>
        )}
      </header>

      <Abilities item={p} level={lvl} />
      {(c === 'words' || c === 'phrasal') && <Culture word={item.en} level={lvl} />}
      {c === 'words' && <Origin word={item.en} level={lvl} />}
      {d.studyNote && (
        <Section title="Как употреблять" level={lvl}>
          <p>{d.studyNote}</p>
        </Section>
      )}

      {guide && <Section title="Как меняется смысл" level={lvl}>
        <p class="muted">Сравни сочетания. Слово справа ведёт к связанной теме.</p>
        <div class="sense-guide">
          {guide.map(g=><div key={g.phrase} class="sense-guide__item">
            <div class="sense-guide__row"><strong lang="en">{g.phrase}</strong><LemmaLink lemma={g.link} onOpenWord={onOpenWord}/></div>
            <Translation text={g.ru}/>
            <p class="wd-sense__ex example"><GlossText text={g.ex} lang="en" focusable/> <Translation text={g.exRu}/></p>
          </div>)}
        </div>
      </Section>}

      {prepWords.length > 0 && (
        <Section title="С разными предлогами" level={lvl}>
          {prepWords.map((w) => <PrepUses key={w.pos} word={w} />)}
          <a class="wd-pagelink" href={href(`/prepositions?q=${encodeURIComponent(item.en)}`)}>Тренировка и другие слова с предлогами</a>
        </Section>
      )}

      {c === 'words' && <Nuance key={item.key} word={item.en}/>}
      {senses.length > 0 && <SenseCards key={item.key} senses={senses} item={item}
        details={d} level={lvl} curated={!!guide} onOpenWord={onOpenWord}/>}

      {examples.length > 0 && (
        <Section title="Примеры" level={lvl}>
          <ul class="wd-examples" role="list">
            {examples.slice(0, 6).map((e) => (
              <li key={e.en} class="wd-example">
                <div class="ex-examples__row">
                  <GlossText as="p" class="example" lang="en" text={e.en} focusable />
                  <AudioButton kind="sentence" text={e.en} size="s" />
                </div>
                {e.ru && <Translation block class="wd-example__ru" text={e.ru} />}
                <ExampleSource ex={e} headword={item.en} />
                {c!=='custom' && <Report target={item.id+' · '+e.en}/>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {isPhrase && <PhraseLink item={item} level={lvl} onOpenItem={onOpenItem} />}

      {d.phrasal && (d.phrasal.structure || d.phrasal.particle || d.phrasal.senses?.length > 0) && (
        <Section title="Порядок слов и значение частицы" level={lvl}>
          <dl class="wd-dl">
            {d.phrasal.structure && <div><dt>Разделяемость</dt><dd>{d.phrasal.structure}</dd></div>}
            {d.phrasal.particle && <div><dt>Что даёт частица</dt><dd>{d.phrasal.particle}</dd></div>}
          </dl>
          {d.phrasal.senses?.length > 0 && (
            <ul class="wd-plain" role="list">
              {d.phrasal.senses.slice(0, 6).map(([ru, en, ruEx], i) => (
                <li key={i}>{en && <GlossText class="example" lang="en" text={en} />}{ru && <> <Translation text={ru} /></>}{ruEx && <> <Translation class="muted" text={ruEx} /></>}</li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {d.forms?.length > 0 && (
        <Section title="Формы слова" level={lvl}>
          <dl class="wd-dl wd-dl--grid">
            {d.forms.map((f) => <div key={f.label}><dt>{f.label}</dt><dd lang="en" class="word">{f.value}</dd></div>)}
          </dl>
        </Section>
      )}

      {relations.length > 0 && (
        <Section title="Похожие и связанные слова" level={lvl}>
          <dl class="wd-dl">
            {relations.map(([label, values]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd class="wd-chips">
                  {values.map((v) => (
                    <span key={v.text} class="wd-rel" title={d.relRu?.[v.text] || undefined}>
                      {linkable
                        ? <LemmaLink lemma={v.text} ru={d.relRu?.[v.text]} onOpenWord={onOpenWord} mine={v.mine} />
                        : <span class={cx('wd-chip', v.mine && 'wd-chip--mine')} lang="en">{v.text}</span>}
                      {d.relRu?.[v.text] && <Translation class="wd-rel__ru" text={d.relRu[v.text]} label="перевод" />}
                    </span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
          {relations.some(([, v]) => v.some((x) => x.mine)) && <p class="wd-note">Слова из твоих списков выделены рамкой.</p>}
        </Section>
      )}

      {collocations.length > 0 && (
        <Section title="Сочетания" level={lvl}>
          <ul class="wd-colls" role="list">
            {collocations.map((v) => (
              <li key={v.text} class={cx('wd-coll', v.mine && 'wd-coll--mine')}>
                <GlossText class="wd-coll__en" lang="en" text={v.text} />
                {v.ru && <Translation class="wd-coll__ru" text={v.ru} />}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {d.similar?.length > 0 && (
        <Section title="Похожие по смыслу — в чём разница" level={lvl}>
          <NoteList items={d.similar} linkable={linkable} onOpenWord={onOpenWord} />
        </Section>
      )}

      {d.soundalike?.length > 0 && (
        <Section title="Созвучные — не перепутай" level={lvl}>
          <NoteList items={d.soundalike} linkable={linkable} onOpenWord={onOpenWord} />
        </Section>
      )}

      {d.tip && (
        <Section title="Совет" level={lvl}>
          <p class="wd-tip">{d.tip}</p>
        </Section>
      )}

      {c === 'words' && <SemanticLinks id={item.id} level={lvl} onOpenWord={onOpenWord} />}

      {d.confusing && (
        <Section title="Не путать" level={lvl}>
          <p>{d.confusing}</p>
        </Section>
      )}

      {d.comparisons?.length > 0 && (
        <Section title="Сравни с похожими" level={lvl}>
          {d.comparisons.slice(0, 4).map((cmp, i) => (
            <div key={i} class="wd-compare">
              <p class="wd-compare__title">{cmp.kind === 'antonyms' ? 'Противоположности' : cmp.kind === 'synonyms' ? 'Синонимы' : 'Различия'}{cmp.title ? `: ${cmp.title}` : ''}</p>
              <ul class="wd-plain" role="list">
                {cmp.members.map((m) => (
                  <li key={m.key}>
                    {onOpenItem
                      ? <button type="button" class="wd-inline-link" lang="en" onClick={() => onOpenItem(m.key)}>{m.en}</button>
                      : <span class="word" lang="en">{m.en}</span>}
                    <span class="muted"> {m.ru}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </Section>
      )}

      {d.register?.length > 0 && (
        <Section title="Стиль" level={lvl}>
          <div class="wd-chips">{d.register.map((r) => <Chip key={r} size="s">{REGISTERS[r] ?? r}</Chip>)}</div>
        </Section>
      )}

      <Section title="Мои заметки" level={lvl} class="wd-sec--mine">
        <NotesEditor key={item.key} c={c} id={item.id} notes={p.notes} />
      </Section>

      <Section title="Мои списки" level={lvl} class="wd-sec--mine">
        <div class="wd-lists">
          {LIST_FIELDS.map(([k, label]) => (
            <ListEditor
              key={k}
              label={label}
              values={lists[k] ?? []}
              onChange={(values) => updateItem(c, item.id, (prev) => ({ lists: { ...(prev.lists ?? {}), [k]: values } }))}
            />
          ))}
        </div>
      </Section>

      <Section title="Пометки и теги" level={lvl} class="wd-sec--mine">
        <RegistersEditor c={c} id={item.id} value={p.registers ?? []} />
        <TagsEditor c={c} id={item.id} value={p.tags ?? []} />
      </Section>

      {c !== 'custom' && <Report target={`${c} · ${item.id} · ${item.en}`} />}
    </article>
  );
}

export function SenseCards({senses,item,details,level,curated,onOpenWord}){
  const [all,expand]=useState(false);
  const [drill,setDrill]=useState(false);
  const learnt=item.key?progress.value.get(item.key):null;
  const canDrill=item.key&&item.collection==='words'&&practicableSenses(item,details).length>1;
  const multi=senses.length>1;
  const title=multi&&!curated?'Как меняется смысл':'Значения';
  const [pair,choose]=useState([0,1]);
  const visible=all||!multi?senses:pair.map(i=>senses[i]).filter(Boolean);
  const options=senses.map((s,i)=>({value:String(i),label:(i+1)+' · '+(s.def||posLabel(s.pos)||'Значение')}));
  function change(side,index){
    const next=[...pair];
    if(next[1-side]===index)next[1-side]=pair[side];
    next[side]=index;
    choose(next);
  }
  return <Section title={title} level={level}>
    {multi&&!curated&&<p class="muted">Сравни контексты и попробуй объяснить разницу до открытия перевода.</p>}
    {!all&&senses.length>2&&<div class="sense-guide sense-guide__pick">
      {pair.map((v,side)=><Field key={side} label={side?'С чем сравнить':'Первое значение'}>
        <Select value={String(v)} options={options} onChange={value=>change(side,Number(value))}/>
      </Field>)}
    </div>}
    <div class={multi?'sense-guide':'wd-senses'}>
      {visible.map((s,i)=><div class={multi?'sense-guide__item wd-sense':'wd-sense'} key={senses.indexOf(s)}>
        {multi&&<div class="sense-guide__row"><strong>{senses.indexOf(s)+1} / {senses.length}</strong><small>{[s.lv,posLabel(s.pos),SENSE_STATE[senseState(learnt,s.key).state]].filter(Boolean).join(' · ')}</small></div>}
        {s.def&&<GlossText as="p" class="wd-sense__def" lang="en" text={s.def} focusable/>}
        {s.ru&&<p class="wd-sense__ru"><Translation text={s.ru}/></p>}
        {s.ex.map((x,j)=><p key={j} class="wd-sense__ex example" lang="en"><GlossText text={x.en}/>
          {x.ru&&<> <Translation class="wd-sense__ex-ru" text={x.ru}/></>}</p>)}
        {s.syn?.length>0&&<p class="wd-sense__more">Синонимы: {s.syn.slice(0,5).map((w,j)=><span key={w}>{j?', ':''}<LemmaLink lemma={w} ru={details.relRu?.[w]} onOpenWord={onOpenWord}/></span>)}</p>}
        {s.coll?.length>0&&<p class="wd-sense__more">Сочетания: {s.coll.map((x,j)=><span key={x.en}>{j?'; ':''}<span class="word" lang="en">{x.en}</span>{x.ru&&<> <Translation text={x.ru}/></>}</span>)}</p>}
        {contextClues(s,details,item.en).map(({en,ru,kind,phrase})=>
          <div class="sense-guide__clue" key={kind+en}><small>{kind}</small>
            {phrase&&<span lang="en">{phrase}</span>}{phrase&&ru&&<Translation text={ru}/>}
            <LemmaLink lemma={en} ru={phrase?'':ru} onOpenWord={onOpenWord}/>{!phrase&&ru&&<Translation text={ru}/>}
          </div>)}
      </div>)}
    </div>
    {canDrill&&(drill?<SenseDrill item={item} details={details} onClose={()=>setDrill(false)}/>:<Button variant="secondary" onClick={()=>setDrill(true)}>Потренировать значения</Button>)}
    {senses.length>2&&<Button variant="ghost" aria-expanded={all} onClick={()=>expand(!all)}>
      {all?'Вернуться к сравнению':'Все значения · '+senses.length}
    </Button>}
  </Section>;
}

/** Two notes joined at the first sign-in (lib/merge.js, joinWord) may be longer: saving another field must not cut them. */
const noteMax = (text) => Math.max(1000, String(text ?? '').length);

/** The four note fields with one «Сохранить». */
export function NotesEditor({ c, id, notes }) {
  const tips=useTips(c==='custom'?null:keyOf(c,id));
  const base = { association: '', memory: '', personalExample: '', source: '', ...(notes ?? {}) };
  const [draft, setDraft] = useState(base);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  // Pick up changes from sync while the form is untouched.
  useEffect(() => { if (!dirty) setDraft(base); }, [JSON.stringify(notes ?? {})]);
  const save = (e) => {
    e.preventDefault();
    const clean = Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, String(v ?? '').slice(0, noteMax(base[k]))]));
    if(c==='de')updateGerman(id,{notes:clean});
    else updateItem(c, id, (prev) => ({ notes: { ...(prev.notes ?? {}), ...clean } }));
    setDirty(false);
    setSaved(true);
  };
  return (
    <form class="wd-notes" onSubmit={save}>
      <small>Заметки видишь только ты. Публикация отдельной подсказки не меняет личную запись.</small>
      {tips.error&&<button type="button" class="comm-link" onClick={tips.refresh}>Подсказки недоступны · повторить</button>}
      {NOTE_FIELDS.map(([k, label, lang]) => (
       <div key={k}>
        <Field label={label}>
          <Textarea
            rows={2}
            maxLength={noteMax(base[k])}
            lang={lang==='en'&&c==='de'?'de':lang}
            value={draft[k]}
            onInput={(e) => { setDraft({ ...draft, [k]: e.currentTarget.value }); setDirty(true); setSaved(false); }}
          />
        </Field>
        {tips.word&&<Tips tips={tips} field={k} text={draft[k]||''} label={label}/>}
       </div>
      ))}
      <div class="row">
        <Button type="submit" variant="secondary" disabled={!dirty}>Сохранить заметки</Button>
        <span class="wd-saved" role="status">{saved ? 'Заметки сохранены' : ''}</span>
      </div>
    </form>
  );
}

/** Editable list of short strings (the learner's own collocations, synonyms…). */
export function ListEditor({ label, values = [], onChange, max = MAX_LIST }) {
  const inputId = `le-${useId()}`;
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const add = (e) => {
    e?.preventDefault();
    const v = text.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!v) return;
    if (values.some((x) => normalize(x) === normalize(v))) { setError('Такое уже есть в списке.'); return; }
    if (values.length >= max) { setError(`В списке не больше ${max} элементов.`); return; }
    onChange([...values, v]);
    setText('');
    setError('');
  };
  return (
    <div class="wd-list">
      <label class="field__label" for={inputId}>{label}</label>
      {values.length > 0 && (
        <ul class="wd-chips" role="list">
          {values.map((v) => (
            <li key={v} class="wd-chip wd-chip--mine wd-chip--removable" lang="en">
              {v}
              <button type="button" class="wd-chip__remove" aria-label={`Удалить «${v}»`} onClick={() => onChange(values.filter((x) => x !== v))}>
                <XIcon aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form class="wd-list__add" onSubmit={add}>
        <TextInput id={inputId} lang="en" value={text} maxLength={80} placeholder="Добавить" aria-invalid={error ? 'true' : undefined}
          onInput={(e) => { setText(e.currentTarget.value); setError(''); }} />
        <Button type="submit" variant="secondary" icon={Plus} disabled={!text.trim()} aria-label={`Добавить в список «${label}»`}>Добавить</Button>
      </form>
      {error && <p class="field__error" role="alert">{error}</p>}
    </div>
  );
}

function RegistersEditor({ c, id, value }) {
  const toggle = (r) => updateItem(c, id, (prev) => {
    const cur = prev.registers ?? [];
    return { registers: cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r] };
  });
  return (
    <div class="wd-list">
      <p class="field__label" id={`reg-${c}-${id}`}>Мои пометки</p>
      <div class="wd-chips" role="group" aria-labelledby={`reg-${c}-${id}`}>
        {Object.entries(REGISTERS).map(([k, label]) => (
          <Chip key={k} selected={value.includes(k)} onClick={() => toggle(k)}>{label}</Chip>
        ))}
      </div>
    </div>
  );
}

function TagsEditor({ c, id, value }) {
  const [text, setText] = useState(value.join(', '));
  const [saved, setSaved] = useState(false);
  useEffect(() => { setText(value.join(', ')); }, [value.join('|')]);
  const save = (e) => {
    e?.preventDefault();
    const tags = parseTags(text);
    if (tags.join('|') === value.join('|')) return;
    updateItem(c, id, { tags });
    setSaved(true);
  };
  return (
    <form class="wd-tags" onSubmit={save}>
      <Field label="Теги через запятую" hint="Например: работа, сериал, поездка.">
        <TextInput value={text} maxLength={400} onInput={(e) => { setText(e.currentTarget.value); setSaved(false); }} onBlur={save} />
      </Field>
      <span class="wd-saved" role="status">{saved ? 'Теги сохранены' : ''}</span>
    </form>
  );
}
