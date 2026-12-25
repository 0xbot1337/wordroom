// One student: overview, words, folders and assignments, with the words chosen for the lesson kept across them.
import { useEffect, useRef, useState } from 'preact/hooks';
import { formatDay } from '../../lib/date.js';
import { WORD_FORMS, countLabel } from '../../lib/labels.js';
import { getStudent, isGerman, markLesson, nameWords, pickWords } from './StudentData.js';
import { StudentAssign } from './StudentAssign.jsx';
import { StudentFolders } from './StudentFolders.jsx';
import { StudentHomework } from './StudentHomework.jsx';
import { StudentOverview } from './StudentOverview.jsx';
import { StudentSheet } from './StudentSheet.jsx';
import { StudentWordList } from './StudentWordList.jsx';
import { StudentWords } from './StudentWords.jsx';

const TABS = { overview: 'Обзор', words: 'Слова', folders: 'Подборки', homework: 'Домашнее задание', assigned: 'Назначить слова' };
const OWN_FORM = new Set(['homework', 'assigned']); // tabs without the words for the lesson
// Words chosen for the lesson survive a reload of the page: only in this tab, until it is closed.
const draftOf = (id) => `wr-lesson-${id}`;
function readPicked(id) {
  try {
    const list = JSON.parse(sessionStorage.getItem(draftOf(id)) ?? '[]');
    return new Map(list.filter((w) => typeof w?.key === 'string').map((w) => [w.key, w]));
  } catch { return new Map(); }
}
function keepPicked(id, picked) {
  try {
    if (picked.size) sessionStorage.setItem(draftOf(id), JSON.stringify([...picked.values()]));
    else sessionStorage.removeItem(draftOf(id));
  } catch { /* storage blocked: the choice lives as long as the page */ }
}
const LIMIT = 200; // the server marks up to 200 words at a time

export function StudentView({ id, onBack, fail }) {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('overview');
  const [picked, setPicked] = useState(() => readPicked(id));
  useEffect(() => { keepPicked(id, picked); }, [id, picked]);
  const [offer, setOffer] = useState(null); // { page, pages, words } of «Подобрать 10 слов»
  const [sheet, setSheet] = useState(false);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const title = useRef(null);

  // Again after a lesson mark or an assignment: the weak words show both.
  useEffect(() => {
    let live = true;
    getStudent(id).then(async (res) => ({ ...res, weak: await nameWords(res.weak) }))
      .then((res) => { if (live) setData(res); }, (err) => { if (live) { fail(err); if (!data) onBack(); } });
    return () => { live = false; };
  }, [id, version]);
  useEffect(() => { if (data && !sheet) title.current?.focus(); }, [Boolean(data), sheet]);

  if (!data) return <p role="status">Открываем ученика…</p>;
  const { student } = data;
  const name = student.name || 'Без имени';
  const words = [...picked.values()];

  const choose = (list, on) => setPicked((prev) => {
    const next = new Map(prev);
    for (const w of list) if (on) next.set(w.key, w); else next.delete(w.key);
    return next;
  });
  const toggle = (w) => choose([w], !picked.has(w.key));

  async function act(run) {
    setBusy(true);
    setMessage('');
    try { await run(); } catch (err) { fail(err); } finally { setBusy(false); }
  }
  const pick = (page) => act(async () => {
    const res = await pickWords(id, page);
    const list = await nameWords(res.words);
    setPicked((prev) => {
      const next = new Map(prev);
      for (const w of offer?.words ?? []) next.delete(w.key);
      for (const w of list) next.set(w.key, w);
      return next;
    });
    setOffer({ page, pages: Math.ceil(res.total / 10), words: list });
  });
  const mark = (date, used) => act(async () => {
    const { changed } = await markLesson(id, words.map((w) => w.key), date, used);
    setVersion((v) => v + 1);
    // The marked words leave the queue of offers, so «другие слова» start again from its beginning.
    setOffer((o) => o && { ...o, page: -1 });
    setMessage(used
      ? (changed ? `Отмечено за ${formatDay(date)}: ${countLabel(changed, WORD_FORMS)}.` : `Эти слова уже отмечены за ${formatDay(date)}.`)
      : (changed ? `Отметка за ${formatDay(date)} снята: ${countLabel(changed, WORD_FORMS)}.` : `За ${formatDay(date)} отметок у этих слов нет.`));
  });

  // Always in the page: a live region that appears together with its text is often not read out.
  const status = <p role="status" class={message ? undefined : 'visually-hidden'}>{message}</p>;
  if (sheet && words.length) {
    return (
      <>
        {status}
        <StudentSheet name={student.name} words={words} busy={busy} onMark={mark} onClose={() => { setSheet(false); setMessage(''); }} />
      </>
    );
  }
  const english = words.filter((w) => !isGerman(w.key));
  return (
    <>
      <button type="button" onClick={onBack}>← Все ученики</button>
      <header class="st-block">
        <h3 tabIndex={-1} ref={title}>{name}</h3>
        <small>
          {[student.email, student.telegram && `Telegram ${student.telegram}`, student.active ? `последняя активность ${formatDay(new Date(student.active))}` : 'на сайт ещё не заходил',
            `регистрация ${formatDay(new Date(student.createdAt))}`].filter(Boolean).join(', ')}
        </small>
      </header>
      <div class="desk-row" role="group" aria-label="Разделы ученика">
        {Object.entries(TABS).map(([key, label]) => <button type="button" key={key} aria-pressed={tab === key} onClick={() => { setTab(key); setMessage(''); }}>{label}</button>)}
      </div>
      {status}
      {!OWN_FORM.has(tab) && (
        <section class="panel st-block">
          <div class="desk-row">
            <button type="button" class="primary" disabled={busy} onClick={() => pick(offer ? (offer.page + 1) % Math.max(1, offer.pages) : 0)}>
              {offer?.words.length ? 'Подобрать другие слова' : 'Подобрать 10 слов на сегодня'}
            </button>
            {offer && <button type="button" onClick={() => setOffer(null)}>Скрыть подбор</button>}
          </div>
          <small>Недавние и слабые слова, которых не было на уроках последние две недели.</small>
          {offer && <StudentWordList words={offer.words} picked={picked} onToggle={toggle} empty="Подходящих слов нет: ученик ещё не учит слова или все они недавно были на уроке." />}
        </section>
      )}
      <div class="st-block">
        {tab === 'overview' && <StudentOverview data={data} weak={data.weak} picked={picked} onToggle={toggle} />}
        {tab === 'words' && <StudentWords student={student} german={Boolean(data.collections.de)} version={version} picked={picked} onToggle={toggle} onPick={choose} fail={fail} />}
        {tab === 'folders' && <StudentFolders student={student} picked={picked} onToggle={toggle} fail={fail} />}
        {tab === 'homework' && <StudentHomework student={student} fail={fail} say={setMessage} />}
        {tab === 'assigned' && <StudentAssign student={student} initial={english} fail={fail} say={setMessage} onDone={() => { setPicked(new Map()); setVersion((v) => v + 1); }} />}
      </div>
      {words.length > 0 && !OWN_FORM.has(tab) && (
        <div class="st-bar" role="region" aria-label="Выбранные слова">
          <div class="st-bar__count">
            <strong role="status">Выбрано: {countLabel(words.length, WORD_FORMS)}</strong>
            <button type="button" onClick={() => setPicked(new Map())}>Снять выбор</button>
          </div>
          <div class="desk-row">
            <button type="button" class="primary" disabled={words.length > LIMIT} onClick={() => { setSheet(true); setMessage(''); }}>Лист урока</button>
            <button type="button" disabled={!english.length} onClick={() => { setTab('assigned'); setMessage(''); }}>Назначить</button>
          </div>
          {words.length > LIMIT && <small>Для листа урока выбери до {LIMIT} слов.</small>}
        </div>
      )}
    </>
  );
}
