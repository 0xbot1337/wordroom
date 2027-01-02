// «Мои книги»: the shelf of own books, getting ready for a book, and the panel of chapters, bookmarks and quotes in the reader.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Bookmark, BookmarkCheck, Quote, Trash2 } from 'lucide-preact';
import { Button, Card, ErrorState, IconButton, ProgressBar, Skeleton, TextInput } from '../../components/index.js';
import { placeIn, withMark, withNote, withoutNote } from '../../lib/book-marks.js';
import { bookPlan, readingDays, readingSpeed } from '../../lib/book-plan.js';
import { getForms, getSearch, rowObject } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { DAY_FORMS, WORD_FORMS, countLabel } from '../../lib/labels.js';
import { progress, settings, theory, updateItem, updateTheory } from '../../lib/store.js';
import { toastSuccess } from '../../lib/toast.js';
import { fitOf, wordsOf } from './known.js';
import { getBook } from './books.js';
import './books.css';

const hue = (id) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);
function Cover({ book }) {
  const [url, set] = useState(null);
  useEffect(() => {
    if (!(book.cover instanceof Blob)) return undefined;
    const u = URL.createObjectURL(book.cover);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [book.id]);
  return url ? <img class="book-cover" src={url} alt="" /> : <span class="book-cover book-cover--text" lang="en" style={{ '--h': hue(book.id) }} aria-hidden="true">{book.title.slice(0, 60)}</span>;
}

export function BookShelf({ books, onOpen, onPrepare, onRemove }) {
  const [sure, ask] = useState(null);
  if (!books.length) return null;
  const at = (b) => placeIn(theory.value, b.id);
  const list = [...books].sort((a, b) => (at(b)?.at ?? b.added) - (at(a)?.at ?? a.added));
  return (
    <section aria-labelledby="my-books"><h2 id="my-books">Мои книги</h2>
      <ul class="book-shelf">{list.map((b) => {
        const p = at(b), page = p ? Math.min(p.p, b.pages - 1) : 0;
        return (
          <li key={b.id}><Card class="book-card">
            <Cover book={b} />
            <div class="book-card__text"><strong>{b.title}</strong>{b.author && <span class="muted">{b.author}</span>}
              <span class="muted">{countLabel(b.words, WORD_FORMS)}</span>
              {p && <ProgressBar size="s" value={page + 1} max={b.pages} label="Прочитано" valueText={`Страница ${page + 1} из ${b.pages}`} />}
              <div class="row"><Button onClick={() => onOpen(b.id)}>{p ? `Продолжить · стр. ${page + 1}` : 'Читать'}</Button><Button variant="secondary" onClick={() => onPrepare(b.id)}>Подготовиться</Button>
                <IconButton icon={Trash2} label={`Удалить книгу «${b.title}»`} onClick={() => ask(sure === b.id ? null : b.id)} /></div>
              {sure === b.id && <p role="alert">Удалить книгу с этого устройства? Закладки и цитаты останутся в аккаунте. <Button variant="danger" onClick={() => { ask(null); onRemove(b.id); }}>Удалить</Button></p>}
            </div>
          </Card></li>
        );
      })}</ul>
    </section>
  );
}

/** Volume, share of known words, what fifty words change, and a plan by days. */
export function BookPrep({ id, onRead, onBack }) {
  const [includeBasics, basics] = useState(false);
  const [take, setTake] = useState(10);
  const [showRu, translations] = useState(false);
  const [chapter, choose] = useState(-1);
  const level = settings.value.level || 'A1';
  const data = useAsync(async () => {
    const [book, search, forms] = await Promise.all([getBook(id), getSearch(), getForms().catch(() => null)]);
    if (!book) throw Error('Книги нет на этом устройстве.');
    return { book, search, forms, name: (w) => { const r = search.byId.get(w); return r ? rowObject(r) : null; } };
  }, [id]);
  const [done, finish] = useState(false);
  const selected = useMemo(() => {
    if (!data.data) return null;
    const {book, search, forms} = data.data;
    const start = book.chapters[chapter]?.page;
    const pages = start == null ? book.pages : book.pages.slice(start, book.chapters[chapter+1]?.page);
    const text = pages.flat();
    return {start, pages:pages.length, size:text.join(' ').trim().split(/\s+/).length, rows:wordsOf(text,{search,forms})};
  }, [data.data,chapter]);
  const history = progress.value;
  const plan = useMemo(() => selected && bookPlan(selected.rows, history, level,take,includeBasics ? null : id=>data.data.name(id)?.en), [selected,history,level,take,includeBasics,data.data]);
  if (data.error) return <ErrorState error={data.error} onRetry={data.reload} />;
  if (!plan) return <Skeleton height={220} />;
  const { book, name } = data.data;
  const speed = readingSpeed(theory.value.days, level), days = readingDays(selected.size, speed);
  const words = plan.words.map(([w, , n]) => ({ ...name(w), n })).filter((w) => w.en);
  const last = placeIn(theory.value,book.bookId)?.p ?? 0;
  const next = book.chapters.findIndex(c=>c.page>last);
  const pending = plan.words.filter(([w])=>!history.get('words:'+w)?.queued);
  const learn = () => {
    pending.forEach(([w], i) => updateItem('words', w, (prev) => (prev.queued ? null : { queued: Date.now() + i })));
    finish(true); toastSuccess('Слова книги попадут в ближайшие занятия');
  };
  return (
    <section class="book-prep"><Button variant="ghost" onClick={onBack}>← Мои книги</Button>
      <h2>Подготовка к книге «{book.title}»</h2>
      {book.chapters.length > 0 && <label>Подготовиться к чтению
        <select class="chapter-select" value={chapter} onChange={e=>{ choose(Number(e.currentTarget.value)); finish(false); }}>
          <option value="-1">Вся книга</option>
          {book.chapters.map((c,i)=><option key={i} value={i}>{c.title || 'Глава '+(i+1)}</option>)}
        </select>
      </label>}
      {next >= 0 && chapter !== next && <Button variant="ghost" onClick={()=>{choose(next);finish(false);}}>К следующей главе · {book.chapters[next].title}</Button>}
      <label>Сколько слов подготовить
        <select value={take} onChange={e=>{setTake(Number(e.currentTarget.value));finish(false);}}>
          {[5,10,20,30,50].map(n=><option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <label class="book-basics"><input type="checkbox" checked={includeBasics} onChange={e=>{basics(e.currentTarget.checked);finish(false);}}/> Включить частые короткие слова (the, was, and)</label>
      <dl class="book-prep__facts">
        <div><dt>Объём</dt><dd>{countLabel(selected.size, WORD_FORMS)}, {countLabel(selected.pages, ['страница', 'страницы', 'страниц'])}</dd></div>
        <div><dt>Разных слов в словаре</dt><dd>{plan.unique}</dd></div>
        <div><dt>Для изучения</dt><dd>{plan.unknown}</dd></div>
        <div><dt>Сейчас знакомо</dt><dd>{plan.known}% текста, {fitOf(plan.known)}</dd></div>
        {words.length > 0 && <div><dt>После изучения списка</dt><dd>{plan.after}% текста, {fitOf(plan.after)}</dd></div>}
      </dl>
      <p class="muted">Оценка примерная. Учитываем изучаемые слова и лексику ниже твоего уровня. Имена и слова вне словаря не считаем.</p>
      <h3>План</h3>
      <ol>
        {words.length > 0 && <li>Выучи частые слова книги: по 10 в день это {countLabel(Math.ceil(words.length / 10), DAY_FORMS)}.</li>}
        <li>Читай по 20 минут. При скорости около {speed} слов в минуту чтение займёт {countLabel(days, DAY_FORMS)}.</li>
        <li>{plan.known < 85 ? 'Начни с одной-двух страниц и открывай перевод без стеснения: сложные места можно перечитать позже.' : 'Незнакомое слово угадывай по смыслу и проверяй, только если без него непонятно.'}</li>
      </ol>
      <div class="row">{words.length > 0 && <Button disabled={done || !pending.length} onClick={learn}>{done || !pending.length ? 'Слова добавлены' : `Учить ${countLabel(pending.length, WORD_FORMS)}`}</Button>}<Button variant="secondary" onClick={()=>onRead(selected.start)}>{chapter < 0 ? 'Открыть книгу' : 'Открыть главу'}</Button></div>
      {words.length > 0 && <details open><summary>Частые незнакомые слова</summary><Button variant="ghost" onClick={()=>translations(!showRu)}>{showRu?'Скрыть перевод':'Показать перевод'}</Button><ul class="book-prep__words">{words.map((w) => <li key={w.id}><strong lang="en">{w.en}</strong> {showRu&&<span>{w.ru}</span>} <span class="muted">×{w.n}</span>
        {history.get('words:'+w.id)?.queued ? <span>В плане</span> : <Button variant="secondary" onClick={()=>updateItem('words',w.id,()=>({queued:Date.now()}))}>В план</Button>}</li>)}</ul></details>}
    </section>
  );
}

const selected = () => { const s = globalThis.getSelection?.(); const n = s?.anchorNode?.parentElement; return n?.closest('.reader-book, .reader-line') ? String(s).replace(/\s+/g, ' ').trim().slice(0, 300) : ''; };

/** Bookmark, quotes and chapters of an own book. Quotes open their page. */
export function BookTools({ book, page, go }) {
  const place = placeIn(theory.value, book.bookId);
  const [quote, pick] = useState(''), [note, write] = useState('');
  useEffect(() => {
    const look = () => { const q = selected(); if (q.length > 1) pick(q); };
    document.addEventListener('selectionchange', look);
    return () => document.removeEventListener('selectionchange', look);
  }, []);
  const marks = Object.keys(place?.marks ?? {}).map(Number).sort((a, b) => a - b), notes = place?.notes ?? [], on = marks.includes(page);
  const chapter = [...book.chapters].reverse().find((c) => c.page <= page);
  return (
    <div class="book-tools">
      <div class="desk-row">
        {book.chapters.length > 0 && <label>Глава <select value={chapter?.page ?? 0} onChange={(e) => go(Number(e.currentTarget.value))}>{book.chapters.map((c) => <option key={c.page + c.title} value={c.page}>{c.title}</option>)}</select></label>}
        <button type="button" aria-pressed={on} onClick={() => updateTheory((t) => withMark(t, book.bookId, page))}>{on ? <BookmarkCheck aria-hidden="true" /> : <Bookmark aria-hidden="true" />} {on ? 'Закладка стоит' : 'Закладка'}</button>
      </div>
      {quote && <div class="book-quote"><Quote aria-hidden="true" /><q lang="en">{quote}</q><TextInput aria-label="Заметка к цитате" placeholder="Заметка, если нужна" maxLength={300} value={note} onInput={(e) => write(e.currentTarget.value)} />
        <div class="row"><Button onClick={() => { updateTheory((t) => withNote(t, book.bookId, { page, quote, note: note.trim() })); pick(''); write(''); toastSuccess('Цитата сохранена'); }}>Сохранить цитату</Button><Button variant="ghost" onClick={() => { pick(''); write(''); }}>Не нужно</Button></div></div>}
      {(marks.length > 0 || notes.length > 0) && <details><summary>Закладки и цитаты · {marks.length + notes.length}</summary>
        {marks.length > 0 && <div class="desk-row">{marks.map((m) => <button type="button" key={m} onClick={() => go(m)}>стр. {m + 1}</button>)}</div>}
        <ul class="book-notes">{notes.map((n) => <li key={n.id}><q lang="en">{n.q}</q>{n.n && <p>{n.n}</p>}<div class="row"><button type="button" onClick={() => go(n.p)}>стр. {n.p + 1}</button><button type="button" onClick={() => updateTheory((t) => withoutNote(t, book.bookId, n.id))}>Удалить</button></div></li>)}</ul>
      </details>}
      {!quote && !notes.length && <small class="muted">Выдели строку в тексте, чтобы сохранить её как цитату.</small>}
    </div>
  );
}
