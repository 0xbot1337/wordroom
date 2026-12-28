// «/grammar/:id/practice» — interactive workbook: typed gaps, choice, text gap-fill and self-check
// exercises. Scores go to the synced kv `theory` (grammar[id].practice[exerciseId] = { ok, total, at }).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ChevronLeft, ChevronDown, Check, X, Lightbulb, Star, Eye, RotateCcw, Dumbbell, BookText } from 'lucide-preact';
import { Button, Card, Chip, EmptyState, ErrorState, ProgressBar, Skeleton, cx } from '../../components/index.js';
import { theory, updateTheory, user } from '../../lib/store.js';
import { recordActivity } from '../../lib/study.js';
import { getLessonsIndex, getLessonFile } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { href } from '../../lib/router.js';
import { pageTitle } from '../../lib/ui.js';
import Report from '../../components/Report.jsx';
import { diagnose, drills } from '../path/plan.js';
import { ruleFor } from './rules.js';
import { Md } from './blocks.jsx';
import {
  checkGaps, hasKey, inputCount, isCorrectOption, isFreeform, isSelfCheck, itemLayout, lessonProgress,
  levelMatches, optionLetter, optionText, parseTextGaps, practiceSummary, presentLevels, scorableItems, setScore,
} from './model.js';
import './grammar.css';

const freshState = () => ({ vals: {}, picks: {}, checked: false, marks: {}, manual: {}, shown: false, self: {}, free: false });

const stripBulb = (s) => String(s ?? '').replace(/^\s*\u{1F4A1}️?\s*/u, '');

/** Key shown to the learner: «a / b»; for choice items the option text. */
export function keyText(item) {
  if (item.options?.length) {
    return (item.answers ?? []).map((a) => {
      const i = item.options.findIndex((o, ix) => optionLetter(o, ix) === String(a).trim().toLowerCase());
      return i >= 0 ? item.options[i] : a;
    }).join(' / ');
  }
  return (item.answers ?? []).join(' / ');
}

/** Pure: which scorable items are right and the totals { marks, ok, total } for a state. */
export function tally(ex, st) {
  if (isFreeform(ex)) return { ok: st.free ? 1 : 0, total: 1 };
  const self = isSelfCheck(ex);
  let ok = 0; let total = 0;
  (ex.items ?? []).forEach((item, i) => {
    if (!hasKey(item)) return;
    total++;
    const right = self ? st.self[i] === true : (st.marks[i] === true || st.manual[i] === true);
    if (right) ok++;
  });
  return { ok, total };
}

/** Pure: grades every keyed item of a (non-self-check) exercise from the typed / picked values. */
export function gradeExercise(ex, st) {
  const marks = {};
  (ex.items ?? []).forEach((item, i) => {
    if (!hasKey(item)) return;
    const choice = ex.kind === 'choice' || item.options?.length;
    const values=st.vals[i] || [];
    if (choice ? st.picks[i]==null : Array.from({length:inputCount(item)},(_,j)=>values[j]).some(v=>!v?.trim())) return;
    marks[i] = ex.kind === 'choice' || item.options?.length
      ? st.picks[i] != null && isCorrectOption(item, st.picks[i])
      : checkGaps(st.vals[i] ?? [], item.answers);
  });
  return marks;
}

function gapWidth(item, g) {
  const parts = hasKey(item) ? item.answers.map((a) => String(a).split(/\s*…\s*/)[g] ?? '') : [];
  const len = Math.max(0, ...parts.map((p) => p.length));
  return len > 14 ? 22 : len > 8 ? 15 : 10;
}

// An excursion to a word page must not submit or discard an unfinished workbook.
// Hold only the last workbook in this tab, never in a synced learner record.
let lastWorkbook = null;
function Exercise({ ex, lessonId, open, onToggle, rule, targeted, workbook }) {
  const [st, setSt] = useState(()=>workbook.answers.get(ex.id) ?? freshState());
  useLayoutEffect(()=>{
    if (open) workbook.answers.set(ex.id,st);
  },[workbook,open,st]);
  const rootRef = useRef(null);
  const saved = lessonProgress(theory.value, lessonId).practice[ex.id];
  const self = isSelfCheck(ex);
  const free = isFreeform(ex);
  const items = ex.items ?? [];
  const isText = ex.kind === 'text';
  const tokens = useMemo(() => (isText ? parseTextGaps(ex.text, items) : null), [ex]);
  const revealed = st.checked || st.shown;
  const [settled, setSettled] = useState(null);
  useEffect(() => {
    if (!open || self || revealed) return;
    const timer = setTimeout(() => setSettled(st.vals), 650);
    return () => clearTimeout(timer);
  }, [st.vals, open, self, revealed]);
  useEffect(() => {
    if (open && targeted) rootRef.current?.parentElement?.scrollIntoView?.({ block: 'start' });
  }, [targeted, open]);
  const live = useMemo(() => open && !self && !revealed ? gradeExercise(ex, st) : {}, [open, self, revealed, ex, st.vals, st.picks]);

  const cause=(i,s)=>{
    const it=items[i];
    if(self || !it || !hasKey(it))return null;
    const given=it.options?.[s.picks[i]] ?? (s.vals[i]||[]).join(' ');
    return diagnose(given,keyText(it).split(' / ')[0],lessonId+' '+ex.title);
  };
  const lastTopics=useRef(new Set());
  const since = useRef(Date.now()); // time since the last saved answer of this exercise
  const persist = (next) => {
    const { ok, total } = tally(ex, next);
    if (self && !free && items.some((it,i)=>hasKey(it)&&next.self[i]==null)) return;
    if (free && !next.free) return;
    recordActivity(Math.min(Date.now() - since.current, Math.max(1, items.length) * 60_000), { kind: 'grammar', skill: 'grammar', amount: Math.max(1, items.length) });
    since.current = Date.now();
    updateTheory(t=>{
      const score=setScore(t, lessonId, ex.id, ok, total);
      if(self)return score;
      const path=t.path||{},errors={...path.errors};
      const found=new Set(items.map((_,i)=>!next.marks[i]&&!next.manual[i]&&cause(i,next)).filter(Boolean));
      for(const key of lastTopics.current)if(!found.has(key))errors[key]=Math.max(0,(errors[key]||0)-1);
      for(const key of found)if(!lastTopics.current.has(key))errors[key]=Math.min(10,(errors[key]||0)+1);
      lastTopics.current=found;
      return {...score,path:{...path,errors}};
    });
  };
  const commit = (next, save = false) => { setSt(next); if (save) persist(next); };

  const setVal = (i, g, v) => setSt((s) => {
    const cur = [...(s.vals[i] ?? Array(inputCount(items[i])).fill(''))];
    cur[g] = v;
    return { ...s, partial:null, vals: { ...s.vals, [i]: cur } };
  });
  const pick = (i, o) => { if (!st.checked) setSt((s) => ({ ...s, partial:null, picks: { ...s.picks, [i]: o } })); };

  const check = () => {
    const next = { ...st, checked: true, shown: false, manual: {} };
    next.marks = gradeExercise(ex, next);
    const answered=Object.keys(next.marks).length;
    const left=items.filter(hasKey).length-answered;
    if(left>0){
      setSettled(next.vals);
      commit({...next,checked:false,partial:{answered,left,ok:Object.values(next.marks).filter(Boolean).length}});
      return;
    }
    commit({...next,partial:null}, true);
  };
  const reveal = () => commit({ ...st, shown: true });
  const reset = () => {lastTopics.current=new Set();setSt(freshState());};
  const override = (i) => commit({ ...st, manual: { ...st.manual, [i]: !st.manual[i] } }, true);
  const selfMark = (i, v) => commit({ ...st, self: { ...st.self, [i]: st.self[i] === v ? undefined : v } }, true);
  const toggleFree = () => commit({ ...st, free: !st.free }, true);

  const onKeyDown = (e) => {
    if (e.isComposing || e.key !== 'Enter' || !e.target.matches?.('input.gp-input')) return;
    e.preventDefault();
    const inputs = [...rootRef.current.querySelectorAll('input.gp-input:not(:disabled)')];
    const at = inputs.indexOf(e.target);
    if (at >= 0 && at < inputs.length - 1) inputs[at + 1].focus();
    else if (!st.checked && !self) check();
  };

  const itemState = (i) => {
    if (!hasKey(items[i])) return null;
    if (self) return st.self[i] === true ? 'ok' : st.self[i] === false ? 'bad' : null;
    if (!st.checked) {
      if (st.shown) return null;
      if (live[i]) return 'ok';
      const vals = st.vals[i];
      const filled = vals && vals.length >= inputCount(items[i]) && vals.every(v => v?.trim());
      return st.picks[i] != null || (filled && settled?.[i] === vals) ? 'bad' : null;
    }
    return st.marks[i] || st.manual[i] ? 'ok' : 'bad';
  };

  const input = (i, g, { wide = false, inline = false, label } = {}) => {
    const item = items[i];
    const vals = st.vals[i] ?? [];
    const state = itemState(i);
    return (
      <input
        class={cx('input', 'gp-input', wide && 'gp-input--wide', inline && 'gp-input--inline', !self && state && `is-${state}`)}
        style={inline ? { width: `${gapWidth(item, g)}ch` } : undefined}
        value={vals[g] ?? ''}
        onInput={(e) => setVal(i, g, e.currentTarget.value)}
        disabled={st.checked}
        aria-label={label}
        aria-invalid={!self && state === 'bad' ? 'true' : undefined}
        lang="en"
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellcheck={false}
      />
    );
  };

  const verdict = (i) => {
    const item = items[i];
    if (!hasKey(item)) return null;
    const state = itemState(i);
    return (
      <div class="gp-fb" aria-live="polite">
        {state==='bad' && cause(i,st) && <a class="gp-link" href={'#/path?kind=fix&topic='+cause(i,st)} target="_blank" rel="noopener">Возможная причина · {drills[cause(i,st)][0]} · Потренироваться ↗</a>}
        {(state || revealed) && <Report target={lessonId+' · '+ex.id+' · '+(i+1)+' · '+(item.q||ex.title)}/>}
        {!self && !st.checked && state === 'bad' && <span class="gp-fb__bad">Попробуй ещё раз</span>}
        {!self && state === 'ok' && <span class="gp-fb__ok"><Check aria-hidden="true" /> {st.manual[i] ? 'Засчитано' : 'Верно'}</span>}
        {!self && st.checked && state === 'bad' && (
          <>
            <span class="gp-fb__bad"><X aria-hidden="true" /> Неверно</span>
            <span class="gp-fb__key">Правильно: <b lang="en">{keyText(item)}</b></span>
            <button type="button" class="gp-link" onClick={() => override(i)}>Я ответил верно</button>
          </>
        )}
        {!self && st.checked && st.manual[i] && state === 'ok' && <button type="button" class="gp-link" onClick={() => override(i)}>Отменить</button>}
        {!self && !st.checked && st.shown && <span class="gp-fb__key">Ответ: <b lang="en">{keyText(item)}</b></span>}
        {self && st.shown && (
          <>
            <span class="gp-fb__key">Образец: <b lang="en">{keyText(item)}</b></span>
            <span class="gp-self" role="group" aria-label="Сравни со своим ответом">
              <button type="button" class={cx('gp-chip', st.self[i] === true && 'is-on')} aria-pressed={st.self[i] === true} onClick={() => selfMark(i, true)}>Совпало</button>
              <button type="button" class={cx('gp-chip', st.self[i] === false && 'is-off')} aria-pressed={st.self[i] === false} onClick={() => selfMark(i, false)}>Есть отличия</button>
            </span>
          </>
        )}
        {(revealed || state) && item.note && <p class="gp-note"><Lightbulb aria-hidden="true" /> <Md text={stripBulb(item.note)} /></p>}
        {state === 'bad' && !item.note && ex.id === '01-1' && <p class="gp-note">После -ch, -sh, -ss, -x, -z и в глаголах go, do добавь -es. После согласной замени конечную y на -ies. В остальных примерах добавь -s.</p>}
        {state === 'bad' && !item.note && ex.id !== '01-1' && ex.example && <p class="gp-note">Сравни с образцом · <Md text={ex.example} /></p>}
        {(revealed || state) && (
          <a class="gp-link" href={href('/grammar/' + lessonId + (rule ? '?section=' + rule.index : ''))} target="_blank" rel="noopener">
            {rule ? 'Правило · ' + rule.title : 'Открыть теорию урока'} ↗
          </a>
        )}
      </div>
    );
  };

  const choiceItem = (item, i) => (
    <div class="gp-opts" role="group" aria-label={`Вариант ответа к заданию ${item.n}`}>
      {(item.options ?? []).map((o, oi) => {
        const right = isCorrectOption(item, oi);
        const cls = cx('gp-opt', st.picks[i] === oi && 'is-picked', (st.checked || live[i]) && right && 'is-right', !self && st.picks[i] === oi && !right && 'is-wrong', st.shown && right && 'is-right');
        return (
          <button type="button" key={oi} class={cls} aria-pressed={st.picks[i] === oi} disabled={st.checked} onClick={() => pick(i, oi)}>
            <span class="gp-opt__l" aria-hidden="true">{optionLetter(o, oi).toUpperCase()}</span>
            <Md text={optionText(o)} />
          </button>
        );
      })}
    </div>
  );

  const itemBody = (item, i) => {
    if (item.options?.length) {
      return <>{item.q && <Md as="p" class="gp-q" text={item.q} />}{choiceItem(item, i)}</>;
    }
    if (self) {
      return <>{item.q && <Md as="p" class="gp-q" text={item.q} />}{input(i, 0, { wide: true, label: `Твой ответ ${item.n}` })}</>;
    }
    const lay = itemLayout(item);
    if (lay.inline) {
      return (
        <p class="gp-q gp-q--inline">
          {lay.parts.map((p, pi) => (
            <span key={pi}>
              {p && <Md text={p} />}
              {pi < lay.gaps && input(i, pi, { inline: true, label: `Пропуск ${pi + 1} в задании ${item.n}` })}
            </span>
          ))}
        </p>
      );
    }
    return <>{item.q && <Md as="p" class="gp-q" text={item.q} />}{input(i, 0, { wide: true, label: `Ответ к заданию ${item.n}` })}</>;
  };

  const rows = items.map((item, i) => (
    <li class={cx('gp-item', !self && itemState(i) && `is-${itemState(i)}`)} key={item.n ?? i}>
      <span class="gp-item__n" aria-hidden="true">{item.n}</span>
      <div class="gp-item__main">
        {itemBody(item, i)}
        {verdict(i)}
      </div>
    </li>
  ));

  const score = saved ? `${saved.ok}/${saved.total}` : null;
  const ratio = saved && saved.total ? saved.ok / saved.total : 0;
  const nowTally = tally(ex, st);
  const bodyId = `gp-body-${ex.id}`;

  return (
    <Card class={cx('gp-ex', open && 'is-open')} padding="none" as="section" aria-label={ex.title}>
      <button type="button" class="gp-ex__head" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
        <span class="gp-ex__num">{ex.n}</span>
        <span class="gp-ex__title">{ex.title}</span>
        {ex.complex && <span class="gp-ex__star" title="Комплексное упражнение" role="img" aria-label="Комплексное упражнение"><Star aria-hidden="true" /></span>}
        {ex.level && <Chip size="s">{ex.level}</Chip>}
        {score && <span class={cx('gp-ex__score', ratio >= 0.8 ? 'is-good' : ratio >= 0.5 ? 'is-mid' : 'is-low')} title="Последний результат">{score}</span>}
        <ChevronDown class="gp-ex__chev" aria-hidden="true" />
      </button>

      {open && (
        <div class="gp-ex__body" id={bodyId} ref={rootRef} onKeyDown={onKeyDown}>
          {ex.instruction && <Md as="p" class="gp-instr" text={ex.instruction} />}
          {ex.example && <p class="gp-example"><span class="gp-example__label">Пример</span> <Md text={ex.example} /></p>}

          {ex.words?.length > 0 && <p class="gp-example" lang="en">{Array.isArray(ex.words) ? ex.words.join(' · ') : ex.words}</p>}
          {isText && (
            <div class="gp-text">
              {tokens ? tokens.map((t, ti) => {
                if (t.gap == null) return <Md key={ti} text={t.text} />;
                const i = items.findIndex((it) => it.n === t.gap);
                return (
                  <span class="gp-gap" key={ti}>
                    <span class="gp-gap__n" aria-hidden="true">{t.gap}</span>
                    {input(i, 0, { inline: true, label: `Пропуск ${t.gap}` })}
                  </span>
                );
              }) : <Md as="p" text={ex.text} />}
            </div>
          )}

          {free ? (
            <ul class="gp-items">
              {items.map((item, i) => (
                <li class="gp-item" key={item.n ?? i}>
                  <span class="gp-item__n" aria-hidden="true">{item.n}</span>
                  <div class="gp-item__main">{item.q && <Md as="p" class="gp-q" text={item.q} />}</div>
                </li>
              ))}
            </ul>
          ) : isText && tokens ? (
            revealed && (
              <ol class="gp-items gp-items--keys">
                {items.map((item, i) => (
                  <li class={cx('gp-item', itemState(i) && `is-${itemState(i)}`)} key={item.n ?? i}>
                    <span class="gp-item__n" aria-hidden="true">{item.n}</span>
                    <div class="gp-item__main">{verdict(i)}</div>
                  </li>
                ))}
              </ol>
            )
          ) : (
            <ol class="gp-items">{rows}</ol>
          )}

          <div class="gp-actions">
            {free ? (
              <Button variant={st.free ? 'soft' : 'primary'} icon={Check} onClick={toggleFree} aria-pressed={st.free}>{st.free ? 'Выполнено' : 'Я выполнил упражнение'}</Button>
            ) : self ? (
              <>
                {!st.shown && <Button icon={Eye} onClick={reveal}>Показать образец</Button>}
                {st.shown && <span class="gp-result">Совпало {nowTally.ok} из {nowTally.total}</span>}
                {st.shown && <Button variant="ghost" icon={RotateCcw} onClick={reset}>Ещё раз</Button>}
              </>
            ) : (
              <>
                {st.partial && !st.shown && <span class="gp-result" role="status">Проверено {st.partial.answered} · верно {st.partial.ok} · осталось {st.partial.left}. Заполни остальные поля.</span>}
                {!st.checked && <Button icon={Check} onClick={check}>Проверить</Button>}
                {st.checked && <span class={cx('gp-result', nowTally.ok === nowTally.total && 'is-good')} role="status">Верно {nowTally.ok} из {nowTally.total}</span>}
                {st.checked && <Button variant="secondary" icon={RotateCcw} onClick={reset}>Ещё раз</Button>}
                {!st.checked && !st.shown && <Button variant="ghost" icon={Eye} onClick={reveal}>Показать ответы</Button>}
                {!st.checked && st.shown && <Button variant="ghost" icon={RotateCcw} onClick={()=>setSt({...st,shown:false})}>Скрыть ответы</Button>}
              </>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

export default function GrammarPractice({ params = {}, query = {} }) {
  const id = params.id;
  const idx = useAsync(() => getLessonsIndex(), []);
  const entry = idx.data?.grammar?.find((l) => l.id === id) ?? null;
  const reading = useAsync(() => entry?.file ? getLessonFile(entry.file) : null, [entry?.file]);
  const work = useAsync(() => (entry?.practice ? getLessonFile(entry.practice) : null), [entry?.practice]);
  const owner=user.value?.id??'guest';
  const workbook=useMemo(()=>{
    const key=JSON.stringify([owner,id,query.exercise??null,window.history.state?.idx??0]);
    const previous=lastWorkbook;
    lastWorkbook=null;
    return previous?.key===key ? previous : {key,answers:new Map()};
  },[id,owner,query.exercise]);
  const [level, setLevel] = useState(workbook.level??'');
  const [complexOnly, setComplexOnly] = useState(workbook.complexOnly??false);
  const [openId, setOpenId] = useState(workbook.openId??null);
  useLayoutEffect(()=>{
    Object.assign(workbook,{openId,level,complexOnly});
  },[workbook,openId,level,complexOnly]);
  useLayoutEffect(()=>{
    const remember=()=>{workbook.scroll=window.scrollY};
    window.addEventListener('scroll',remember,{passive:true});
    return ()=>{
      window.removeEventListener('scroll',remember);
      if(location.hash.startsWith('#/word/') && (user.peek()?.id??'guest')===owner)lastWorkbook=workbook;
    };
  },[workbook]);
  useEffect(()=>{
    if(!work.data||!workbook.scroll)return;
    const top=workbook.scroll;
    const frame=requestAnimationFrame(()=>window.scrollTo({top,behavior:'instant'}));
    return ()=>cancelAnimationFrame(frame);
  },[work.data,workbook]);
  const th = theory.value;

  useEffect(() => {
    if (!entry) return undefined;
    pageTitle.value = `Практика: ${entry.title}`;
    return () => { pageTitle.value = null; };
  }, [entry?.title]);

  const parts = work.data?.parts ?? [];
  const all = useMemo(() => parts.flatMap((p) => p.exercises ?? []), [work.data]);
  const levels = useMemo(() => presentLevels(all.map((e) => e.level)), [all]);
  const hasComplex = all.some((e) => e.complex);
  const shownParts = useMemo(() => parts
    .map((p) => ({ ...p, exercises: (p.exercises ?? []).filter((e) => levelMatches(e.level, level) && (!complexOnly || e.complex)) }))
    .filter((p) => p.exercises.length), [work.data, level, complexOnly]);

  // The first exercise not done yet opens by itself.
  useEffect(() => {
    if (openId != null || !all.length) return;
    const prog = lessonProgress(theory.peek(), id);
    setOpenId((all.find(e => String(e.id) === query.exercise) ?? all.find((e) => !prog.practice[e.id]) ?? all[0]).id);
  }, [all]);

  const back = <a class="gl-back" href={href(`/grammar/${id}`)}><ChevronLeft aria-hidden="true" /> К уроку</a>;
  if (idx.error) return <div class="page">{back}<ErrorState error={idx.error} onRetry={idx.reload} /></div>;
  if (idx.loading) return <div class="page" aria-busy="true">{back}<Skeleton lines={6} /></div>;
  if (!entry) {
    return <div class="page"><a class="gl-back" href={href('/grammar')}><ChevronLeft aria-hidden="true" /> Все темы</a><EmptyState icon={BookText} title="Упражнения ещё не загружены" text="Выбери тему из списка или загляни позже." action={<Button href={href('/grammar')}>К списку тем</Button>} /></div>;
  }
  if (!entry.practice) {
    return <div class="page">{back}<EmptyState icon={Dumbbell} title="К этой теме упражнений пока нет" text="Прочитай урок: упражнения добавятся позже." action={<Button href={href(`/grammar/${id}`)}>К уроку</Button>} /></div>;
  }
  if (work.error) return <div class="page">{back}<ErrorState error={work.error} onRetry={work.reload} /></div>;

  const prog = lessonProgress(th, id);
  const sum = practiceSummary(prog, all.map((e) => e.id), all.length);

  return (
    <div class="page gp-page">
      {back}
      <header class="page-head">
        <div class="page-head__text">
          <h1>Практика: {entry.title}</h1>
          {work.data?.intro?.length > 0 && <p class="page-head__lead">{work.data.intro[0]}</p>}
        </div>
      </header>

      {work.loading && <div aria-busy="true"><Skeleton height={80} /><Skeleton lines={4} /></div>}

      {all.length > 0 && (
        <>
          <Card class="gp-summary" padding="l">
            <div class="gp-summary__row">
              <p class="gp-summary__big">{sum.done} <span class="muted">из {sum.total} упражнений выполнено</span></p>
              {sum.items > 0 && <p class="gp-summary__score">Верно {sum.ok} из {sum.items} · {Math.round(sum.ratio * 100)}%</p>}
            </div>
            <ProgressBar value={sum.done} max={Math.max(1, sum.total)} label="Выполнено упражнений" valueText={`${sum.done} из ${sum.total}`} tone="good" />
          </Card>

          <div class="gr-filter" role="group" aria-label="Фильтры упражнений">
            <Chip selected={!level} onClick={() => setLevel('')}>Все уровни</Chip>
            {levels.map((l) => <Chip key={l} selected={level === l} onClick={() => setLevel(level === l ? '' : l)}>{l}</Chip>)}
            {hasComplex && <Chip selected={complexOnly} icon={Star} onClick={() => setComplexOnly(!complexOnly)}>Комплексные</Chip>}
          </div>

          {!shownParts.length && <EmptyState icon={Dumbbell} size="s" title="Таких упражнений нет" text="Попробуй другой уровень." action={<Button variant="secondary" onClick={() => { setLevel(''); setComplexOnly(false); }}>Сбросить фильтры</Button>} />}
          {shownParts.map((p) => (
            <section class="section gp-part" key={p.title} aria-label={p.title}>
              <h2 class="section__title">{p.title}</h2>
              {p.text && <p class="muted gp-part__text"><Md text={p.text} /></p>}
              <div class="gp-list">
                {p.exercises.map((e) => (
                  <Exercise key={e.id} workbook={workbook} ex={e} targeted={String(e.id) === query.exercise}
                    rule={openId === e.id ? ruleFor(reading.data?.sections ?? [], p, e) : null} lessonId={id} open={openId === e.id} onToggle={() => setOpenId(openId === e.id ? null : e.id)} />
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
