import { germanCount } from './count.js';
import { useEffect, useState, useRef, useLayoutEffect } from 'preact/hooks';
import { german, updateGerman, settings, updateSettings, user } from '../../lib/store.js';
import { Rating, applyRating, isDue } from '../../lib/srs.js';
import { currentScope, useHotkeys } from '../../lib/hotkeys.js';
import { dayKey } from '../../lib/date.js';
import { FolderButton } from '../../community/FolderButton.jsx';
import { NotesEditor } from '../../study/WordDetails.jsx';
import { label, levels, shuffle } from './lex.js';
import { answerError, channelFor, countAnswer, eligible, evaluate, question, wordIndex } from './questions.js';
import { placementPlan, placementQuestion, placementResult } from './placement.js';

const skills = { recognition: 'Понимание', recall: 'По памяти', form: 'Грамматическая форма' };

export function speak(text,rate=.88,onError){
 if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return false;
 const s=new SpeechSynthesisUtterance(text);
 s.lang='de-DE';s.onerror=e=>{if(!['interrupted','canceled'].includes(e.error))onError?.()};s.rate=rate;
 window.speechSynthesis.cancel();window.speechSynthesis.speak(s);
 return true;
}
export function Entry({w}){
 const [notesOpen,setNotes]=useState(false);
 const record=german.value.get(w.id);
 const saved=record?.saved;
 const known=record?.status==='known';
 return <div class="de-entry">
 <div class="de-row"><strong lang="de">{label(w)}</strong>
 {window.speechSynthesis&&<button onClick={()=>speak(label(w))}>Слушать</button>}
 <button aria-pressed={!!saved} onClick={()=>updateGerman(w.id,{saved:!saved})}>{saved?'★ В избранном':'☆ Сохранить'}</button>
 {known&&<button onClick={()=>updateGerman(w.id,{status:'new'})}>Вернуть в обучение</button>}
 <FolderButton itemKey={'de:'+w.id} name={label(w)}/></div>
 <small>{w.level} ≈ {w.ipa} {w.pl&&' · Pl. die '+w.pl}</small>
 {w.de!=='Wendung'&&<p lang="de">{w.de}</p>}<p>RU · {w.ru}</p>{settings.value.trilingual&&<p lang="en">EN · {w.en}</p>}
 {w.ex&&<blockquote><span lang="de">{w.ex}</span>{w.exRu&&<div>{w.exRu}</div>}{settings.value.trilingual&&w.exEn&&<div lang="en">{w.exEn}</div>}</blockquote>}
 <div class="de-row">{Object.entries(skills).map(([skill,title])=>{
   const counts=record?.channels?.[skill];
   return <small key={skill}>{title} — {counts?.tries ? counts.right+' из '+counts.tries : 'нет попыток'}</small>;
 })}</div>
 <details onToggle={e=>setNotes(e.currentTarget.open)}><summary>Мои заметки и подсказки учеников</summary>
 {notesOpen&&<NotesEditor key={w.id} c="de" id={w.id} notes={german.value.get(w.id)?.notes}/>}</details>
 </div>
}

export function plan(words, progress, level, count, mode) {
  const index = wordIndex(words);
  if (mode === 'test') return placementPlan(index);
  const local = index.byLevel.get(level) || [];
  if (mode !== 'daily') {
    const pool = shuffle(local.filter(w => eligible(w, mode, index)));
    // Revisit a missed form without moving the word's meaning review.
    const channel = channelFor(mode);
    const missed = w => Number(progress.get(w.id)?.channels?.[channel]?.last === false);
    return pool.sort((a, b) => missed(b) - missed(a)).slice(0, count);
  }

  const due = [];
  for (const [id, record] of progress) {
    const w = index.byId.get(id);
    if (w && isDue(record) && eligible(w, mode, index)) due.push(w);
  }
  due.sort((a, b) => progress.get(a.id).card.due.localeCompare(progress.get(b.id).card.due));
  const fresh = local.filter(w => {
    const record = progress.get(w.id);
    return !record?.card && !['known', 'paused'].includes(record?.status) && eligible(w, mode, index);
  });
  fresh.sort((a, b) => Number(!!progress.get(b.id)?.saved) - Number(!!progress.get(a.id)?.saved));
  const single = fresh.filter(w => w.p !== 'phrase'), expressions = fresh.filter(w => w.p === 'phrase');
  const mixed = due.slice(0, count);
  let a = 0, b = 0;
  while (mixed.length < count && (a < single.length || b < expressions.length)) {
    mixed.push(b < expressions.length && (a >= single.length || mixed.length % 5 === 4) ? expressions[b++] : single[a++]);
  }
  return mixed;
}

function recordAnswer(id, kind, ok, daily) {
  const previous = german.peek().get(id);
  const patch = countAnswer(previous, kind, ok);
  if (channelFor(kind) !== 'form') {
    if (daily || isDue(previous)) {
      Object.assign(patch, applyRating(previous, ok ? Rating.Good : Rating.Again, new Date(),
        { retention: settings.peek().retention }).patch);
    } else if (!ok && previous?.card && previous.status === 'review') {
      patch.card = { ...previous.card, due: new Date().toISOString() };
    }
  }
  updateGerman(id, patch);
}

function dailyKind(w, i, record) {
  const { recognition, recall } = record?.channels || {};
  if (recognition?.last === false) return 'translate';
  if (recall?.last === false || (recognition?.last && !recall)) return 'spell';
  return ['translate', 'reverse', 'listen', 'spell'][(i + (record?.tries || 0)) % 4];
}

function makeQuestion(w, mode, index, state, familiar) {
  if (mode === 'test') return placementQuestion(w);
  const kind = mode === 'daily' ? dailyKind(w, state.results.length, german.peek().get(w.id))
    : mode === 'phrases' ? 'translate' : mode;
  const preferred = kind === 'listen' && state.silent ? 'translate' : kind;
  const q = question(w, preferred, index, familiar);
  if (q) return q;
  if (mode === 'daily' || mode === 'reverse') {
    return question(w, 'spell', index) || question(w, 'translate', index, familiar);
  }
  return null;
}

// Prepare one question at a time. Persist its exact order, including the feedback
// phase, so returning after an answer never submits a second rating.
function prepare(state, mode, index) {
  const next = { ...state, typed: '', picked: null, q: null };
  if (next.preview < next.fresh.length) return next;
  const familiar = new Set(next.fresh);
  for (const [id, p] of german.peek()) {
    if (p.card || p.tries || p.saved || p.status === 'known') familiar.add(id);
  }
  const i = next.results.length;
  while (i < next.ids.length) {
    const w = index.byId.get(next.ids[i]);
    next.q = makeQuestion(w, mode, index, next, familiar);
    if (next.q) break;
    next.ids = next.ids.filter(id => id !== w.id);
    next.omitted++;
  }
  return next;
}

function startRun(mode, index, level, selection) {
  const s = settings.peek();
  const count = mode === 'daily' ? germanCount(s) : Math.min(20, germanCount(s));
  const progress = german.peek();
  const words = selection || plan(index.words, progress, level, count, mode);
  const ids = [...new Set(words.map(w => w.id))].filter(id => index.byId.has(id));
  const fresh = mode === 'daily' ? ids.filter(id => !progress.get(id)?.card) : [];
  return prepare({
    ids, fresh, preview: 0, known: 0, omitted: 0, results: [], followUp: false,
    silent: !window.speechSynthesis || (mode === 'daily' && settings.peek().listening === false),
  }, mode, index);
}

const owner = account => account?.id == null ? 'guest' : 'user-' + account.id;
const activeLevel = () => levels.includes(settings.value.deLevel) ? settings.value.deLevel : 'A1';
function draftKey(account, mode, level, selection) {
  return 'wordroom:de:run:v1:' + JSON.stringify([owner(account), mode, mode === 'test' ? null : level,
    selection?.map(w => w.id)]);
}

function readRun(key, mode, index) {
  try {
    const s = JSON.parse(localStorage.getItem(key));
    if (!s || (mode === 'daily' && s.day !== dayKey()) ||
        !Array.isArray(s.ids) || !s.ids.length || new Set(s.ids).size !== s.ids.length ||
        !Array.isArray(s.results) || s.results.length >= s.ids.length || !s.results.every(x => typeof x === 'boolean') ||
        !Array.isArray(s.fresh) || !Number.isInteger(s.preview) || s.preview < 0 || s.preview > s.fresh.length ||
        typeof s.typed !== 'string' || (index && s.ids.some(id => !index.safe.has(id)))) return null;
    if (s.preview < s.fresh.length) {
      if (s.results.length || !s.fresh.slice(s.preview).every(id => s.ids.includes(id))) return null;
    } else {
      const q = s.q;
      if (!q || typeof q.prompt !== 'string' || !Array.isArray(q.answers) || !q.answers.length ||
          !Array.isArray(q.choices) || ![...q.answers, ...q.choices].every(a => typeof a === 'string') ||
          (s.picked && evaluate(q, s.picked.value)?.ok !== s.picked.ok)) return null;
      if (index) {
        const w = index.byId.get(s.ids[s.results.length]);
        if (mode === 'test' ? !placementQuestion(w) : !eligible(w, q.kind, index)) return null;
      }
    }
    return s;
  } catch {
    return null;
  }
}

// Synchronous for German.jsx. Call from render so profile/level changes are tracked.
export function hasSavedGermanSession(mode = 'daily', level = activeLevel()) {
  return !!readRun(draftKey(user.value, mode, level), mode);
}

export function Session({ words, mode, finish, selection }) {
  const level = activeLevel();
  const storageKey = draftKey(user.value, mode, level, selection);
  return <Run key={storageKey} {...{ storageKey, mode, level, selection, finish }} index={wordIndex(words)} />;
}

const blocked = () => currentScope().id !== 0 || !!document.querySelector('[aria-modal="true"], [role="dialog"], dialog[open]');

function Run({ storageKey, mode, level, selection, finish, index }) {
  const test = mode === 'test';
  const [saved] = useState(() => readRun(storageKey, mode, index));
  const [run, setRun] = useState(() => saved || startRun(mode, index, level, selection));
  const [resumed, setResumed] = useState(!!saved);
  const [error, setError] = useState('');
  const [storageFailed, setStorageFailed] = useState(false);
  const lock = useRef(false), focus = useRef(null);
  const { ids, fresh, preview, results, picked, typed, q, known, omitted } = run;
  const i = results.length, w = index.byId.get(ids[i]);
  const active = () => storageKey === draftKey(user.peek(), mode, level, selection) && !blocked();

  useLayoutEffect(() => {
    try {
      if (w) localStorage.setItem(storageKey, JSON.stringify({ ...run, day: dayKey() }));
      else localStorage.removeItem(storageKey);
      setStorageFailed(false);
    } catch { setStorageFailed(true); }
  }, [run]);

  useLayoutEffect(() => {
    lock.current = !!picked;
    if (!blocked()) focus.current?.focus();
  }, [q, picked, preview]);

  function mute() {
    if (picked || lock.current) return;
    setRun({ ...run, silent: true, q: { ...q, kind: 'translate' } });
  }
  useEffect(() => {
    if (q?.kind !== 'listen' || picked) return;
    let live = true;
    if (!speak(label(w), .88, () => { if (live) mute(); })) mute();
    return () => { live = false; window.speechSynthesis?.cancel(); };
  }, [q, picked]);

  function choose(value) {
    if (!active() || !q || picked || lock.current) return;
    const mark = evaluate(q, value);
    if (!mark) { setError(answerError(q, value)); return; }
    lock.current = true;
    if (!test) recordAnswer(w.id, q.kind, mark.ok, mode === 'daily');
    setError('');
    setRun({ ...run, picked: mark });
  }
  function advance(patch) {
    setError('');
    setResumed(false);
    setRun(prepare({ ...run, ...patch }, mode, index));
  }
  function next() {
    if (active() && picked) advance({ results: [...results, picked.ok] });
  }
  useHotkeys({
    ...Object.fromEntries((q?.choices || []).map((value, j) => [j + 1, () => choose(value)])),
    Enter: picked ? next : undefined,
  });

  const notice = <>
    {storageFailed && <p role="alert">Не удалось сохранить место в занятии. Заверши его до закрытия страницы.</p>}
    {resumed && <div class="de-row"><small>Продолжаем с сохранённого места</small>
      <button onClick={() => {
        if (!active()) return;
        setResumed(false);
        setError('');
        setRun(startRun(mode, index, level, selection));
      }}>Начать заново</button></div>}
  </>;
  if (preview < fresh.length) {
    const id = fresh[preview];
    const last = preview + 1 === fresh.length;
    return <section>{notice}
      <p tabIndex={-1} ref={focus}>Знакомство {preview + 1} из {fresh.length} без оценки</p>
      <Entry key={id} w={index.byId.get(id)} />
      <div class="de-row">
        <button class="de-main" onClick={() => active() && advance({ preview: preview + 1 })}>
          {last ? 'Перейти к практике' : 'Следующее слово'}</button>
        <button onClick={() => {
          if (!active()) return;
          updateGerman(id, { status: 'known' });
          advance({ preview: preview + 1, known: known + 1, ids: ids.filter(x => x !== id) });
        }}>Уже знаю</button>
        {!last && <button onClick={() => active() && advance({
          fresh: fresh.slice(0, preview + 1), preview: preview + 1,
        })}>Сразу к практике</button>}
      </div>
    </section>;
  }
  if (!w) {
    const list = ids.map(id => index.byId.get(id));
    if (test) return <TestResult {...{ list, results, finish, index }} followUp={run.followUp}
      probe={more => advance({ ids: ids.concat(more.map(x => x.id)), followUp: true })} />;
    return <section>
      <h2 tabIndex={-1} ref={focus}>{i ? 'Верно ' + results.filter(Boolean).length + ' из ' + i
        : omitted || mode !== 'daily' ? 'Нет подходящих заданий' : 'На сегодня всё повторено'}</h2>
      {omitted > 0 && <p>Пропущено без оценки из-за неоднозначной подсказки или нехватки вариантов — {omitted}.</p>}
      {mode === 'daily' && <><p>Уже знакомо — {known}</p>
        <div class="de-row"><a href="#/de/read">Чтение</a><a href="#/de/dialog">Диалоги</a><a href="#/de/listen">Аудирование</a></div></>}
      <button class="de-main" onClick={finish}>К занятиям</button>
      {list.filter((_, j) => !results[j]).map(x => <Entry key={x.id} w={x} />)}
    </section>;
  }
  const { kind } = q;
  const total = ids.length + known;
  return <section>{notice}
    <small>{test ? run.followUp ? 'Уточняющая проверка' : 'Словарный тест' : 'Практика'} {i + 1 + known} из {total}</small>
    <progress aria-label="Ход занятия" value={i + 1 + known} max={total} />
    <p tabIndex={-1} ref={!picked && q.choices.length ? focus : null}>{instructions[kind] || 'Выбери перевод'}</p>
    {kind === 'listen' ? <div class="de-row">
      <button onClick={() => speak(label(w), .88, mute)}>Прослушать</button>
      {!picked && <button onClick={mute}>Без звука до конца</button>}
    </div> : <h2 lang={['spell', 'reverse'].includes(kind) ? 'ru' : 'de'}>{q.prompt}</h2>}
    {q.example && <p lang="de">{q.example}</p>}
    {q.clue && <p>{q.clue}</p>}
    {!q.choices.length ? <form onSubmit={e => { e.preventDefault(); choose(typed); }}>
      <label>Ответ
        <input ref={!picked ? focus : null} lang="de" autoComplete="off" autoCapitalize="off" spellCheck={false}
          disabled={!!picked} value={typed} aria-invalid={!!error}
          onInput={e => { setError(''); setRun({ ...run, typed: e.target.value }); }} />
      </label>
      {error && <p role="alert">{error}</p>}
      <div class="de-row"><button disabled={!!picked}>Проверить</button>
        <button type="button" disabled={!!picked} onClick={() => choose(null)}>Не знаю</button></div>
    </form> : <>
      {q.choices.map((s, j) => <button class="de-opt" key={s} disabled={!!picked} aria-pressed={picked?.value === s}
        aria-keyshortcuts={String(j + 1)} onClick={() => choose(s)}>{j + 1}. <span lang={['article', 'reverse'].includes(kind) ? 'de' : 'ru'}>{s}</span></button>)}
      {!picked && <button onClick={() => choose(null)}>Не знаю</button>}
    </>}
    {picked && <>
      <p role="status">{picked.ok ? picked.alternate ? 'Верно. Подходит и «' + q.answers[0] + '».' : 'Верно'
        : 'Правильный ответ — ' + q.answers.join(' или ')}</p>
      <button class="de-main" ref={focus} onClick={next}>Дальше</button>
      {!test && <Entry key={w.id} w={w} />}
    </>}
  </section>;
}

const instructions = {
  test: 'Выбери значение выделенного слова или выражения в этом примере',
  listen: 'Что ты слышишь?',
  article: 'Выбери артикль',
  reverse: 'Как сказать по-немецки?',
  context: 'Заполни пропуски по порядку. Раздели слова пробелом.',
  plural: 'Напиши множественное число без артикля',
  spell: 'Напиши по-немецки. Для существительного артикль не нужен.',
};

function TestResult({ list, results, finish, index, followUp, probe }) {
  const { rows, start, range, supported, uneven, probes } = placementResult(list, results);
  const more = followUp ? [] : placementPlan(index, probes, new Set(list.map(w => w.id)));
  return <section>
    <h2>{range ? 'Ориентир по словарю — ' + range.join('–') : 'Уровень пока неясен'}</h2>
    <p>Это короткая проверка узнавания слов. Она не оценивает речь и грамматику.</p>
    {rows.map(row => <p key={row.level}>{row.level} — {row.right} из {row.total}</p>)}
    {uneven && <p>На одном из ранних уровней ошибок больше, чем на следующем. Учитываем ответы по всем уровням.</p>}
    {start ? <p>Верхняя ступень с устойчивым результатом — {supported}. На ней верны не менее 80 % ответов.
      Для занятий предлагаем {start}.</p> : <p>Пока недостаточно уверенных ответов на соседних уровнях. Уровень в настройках сохранён.</p>}
    <div class="de-row">
      {more.length > 0 && <button class="de-main" onClick={() => probe(more)}>Уточнить результат ({more.length} вопросов)</button>}
      {start && <button onClick={() => { updateSettings({ deLevel: start }); finish(); }}>Выбрать {start}</button>}
      <button onClick={finish}>К занятиям</button>
    </div>
  </section>;
}
