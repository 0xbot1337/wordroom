import { useMemo, useState } from 'preact/hooks';
import { BookOpen, Check, ChevronDown, Flame, Clock3, ArrowUpRight } from 'lucide-preact';
import { CountStepper } from '../components/CountStepper.jsx';
import { settings, daily, theory, progress, reviews, saveLesson, updateSettings } from '../lib/store.js';
import { loadCandidates, todayPlan, goalOf, reviewsByDay, streakDays, visibleStreak } from '../views/learn/plan.js';
import { schedule, duration } from '../views/path/plan.js';
import { useAsync } from '../lib/hooks.js';
import { wordProgress } from '../lib/session.js';
import { draftForToday } from '../study/checkpoint.js';
import { LEVELS, LEVEL_NAMES, countLabel, DAY_FORMS, formatNumber, WORD_FORMS } from '../lib/labels.js';
import { parseDay } from '../lib/date.js';
import { BASE_CONTENT, CONTENT_KEYS, CONTENT_LABELS, resolveContent, toggleContent, NEW_STEPS, REVIEW_STEPS, ALL_REVIEWS, limitsOf, EXTRA_NEW } from '../lib/daily-plan.js';

export function materialTitle(list) {
  const {all,set} = resolveContent(list);
  if (all) return 'Всё вместе';
  if (set.size === 1) return CONTENT_LABELS[[...set][0]];
  return set.size + ' категории';
}

function Presets({s, patch, minutes}) {
  const [open, setOpen] = useState('');
  const level = s.level || 'A1';
  const {all,set} = resolveContent(s.dailyContent);
  const toggle = name => setOpen(open === name ? '' : name);
  const pick = key => patch({dailyContent:key ? toggleContent(s.dailyContent,key) : [...BASE_CONTENT]});
  // The list disappears with the button in focus: hand the focus back to the one that opened it.
  const close = e => {
    e.currentTarget.closest('.sb-pickers').querySelector('[aria-expanded=true]')?.focus();
    setOpen('');
  };
  return <div class="sb-pickers" onKeyDown={e => {
    if(e.key==='Escape' && open) {
      e.currentTarget.querySelector('[aria-expanded=true]')?.focus();
      setOpen('');
    }
  }}>
    <div class="sb-presets">
      <button class="sb-quick-level" data-feature="today-level" aria-label={'Уровень английского · '+level}
        aria-expanded={open==='level'} onClick={()=>toggle('level')}>{level}<ChevronDown size={15}/></button>
      <button class="sb-category" aria-label={'Что учить · '+materialTitle(s.dailyContent)}
        aria-expanded={open==='material'} onClick={()=>toggle('material')}>
        <span>{materialTitle(s.dailyContent)}</span><ChevronDown size={15}/>
      </button>
      {minutes>0 && <span class="sb-minutes"><Clock3 size={15}/>≈ {minutes} мин</span>}
    </div>
    {open==='level' && <div role="group" aria-label="Уровень английского" class="sb-options sb-levels">
      {LEVELS.map(value=><button key={value} aria-pressed={value===level} title={LEVEL_NAMES[value]}
        aria-label={value+' · '+LEVEL_NAMES[value]}
        onClick={e=>{close(e);patch({level:value})}}>{value}</button>)}
    </div>}
    {open==='material' && <div role="group" aria-label="Что учить" class="sb-options">
      <button aria-pressed={all} onClick={()=>pick(null)}>{all&&<Check size={14}/>}Всё вместе</button>
      {CONTENT_KEYS.map(key=>{
        const selected=!all && set.has(key);
        return <button key={key} aria-pressed={selected} onClick={()=>pick(key)}>
          {selected&&<Check size={14}/>}{CONTENT_LABELS[key]}
        </button>;
      })}
      <button class="sb-picked" onClick={close}>Готово</button>
    </div>}
  </div>;
}

function Switch({name, title, checked, onChange}) {
  return <button role="switch" aria-checked={checked} aria-label={title} title={title} onClick={()=>onChange(!checked)}>
    <span aria-hidden="true"/>{name}
  </button>;
}

function LessonProgress({goal, message, ratio, newCount, reviewCount, due, canReview, s}) {
  const percent=Math.round(ratio*100);
  const segments=Math.min(24,Math.max(1,goal.total||10));
  return <div class="sb-goal">
    <div class="sb-results" aria-live="polite">
      <h3>Слова и фразы</h3>
      <div class="sb-count">
        <span class="visually-hidden">Пройдено </span>
        <b>{goal.done}</b> из {goal.total}<strong>{percent}%</strong>
      </div>
      <div class="sb-bars" role="progressbar" aria-label="Выполнено за сегодня"
          aria-valuenow={percent} aria-valuemin="0" aria-valuemax="100">
        {Array.from({length:segments},(_,i)=><i key={i} style={{'--fill':Math.min(100, Math.max(0, (ratio*segments-i)*100))+'%'}}/>)}
      </div>
      {message ? <p class="sb-status">{message}</p> :
        <div class="sb-counts"><span>Новые <b>{newCount}</b></span>
          {canReview ? <a class="sd-review" href={'#/review?n='+due} aria-label="Только повторение">Повтор <b>{reviewCount}</b></a>
            : <span>Повтор <b>{reviewCount}</b></span>}
        </div>}
    </div>
    <div class="sb-switches">
      <Switch name="Маршрут" title="Включать задания из маршрута" checked={s.usePath!==false} onChange={usePath=>updateSettings({usePath})}/>
      <Switch name="Озвучка" title="Озвучивать карточки автоматически" checked={s.autoplay!==false} onChange={autoplay=>updateSettings({autoplay})}/>
    </div>
  </div>;
}

export function learnedWords(items) {
  let n=0;
  for(const item of items.values()) {
    if(item.status==='known' && (item.c==='words' || item.c==='custom')) n++;
  }
  return n;
}

function Activity({today, d, log, items}) {
  const learned=useMemo(()=>learnedWords(items),[items]);
  const {streak,history}=useMemo(()=>{
    const byDay=reviewsByDay(log);
    return {streak:visibleStreak(d,byDay,{today}), history:streakDays(d,byDay,{today,days:28})};
  },[today,d,log]);
  const stateLabel={goal:'цель выполнена',active:'есть занятия',none:'нет занятий'};
  return <a class="sb-activity" href="#/stats" aria-label={'Мой прогресс · '+countLabel(streak,DAY_FORMS)+' подряд · Выучено '+countLabel(learned,WORD_FORMS)}>
    <div class="sb-metrics">
      <div><small><Flame size={16}/>Серия</small><strong>{countLabel(streak,DAY_FORMS)}</strong></div>
      <div><small><BookOpen size={16}/>Выучено слов</small><strong>{formatNumber(learned)}</strong></div>
    </div>
    <div class="sb-activity-grid">
      {history.slice(0,7).map(day=><span key={day.key}>{parseDay(day.key).toLocaleDateString('ru-RU',{weekday:'short'})}</span>)}
      {history.map((day,index)=>{
        const chain=day.state==='goal' && index>=history.length-streak-(history.at(-1).state==='goal'?0:1);
        const label=parseDay(day.key).toLocaleDateString('ru-RU',{day:'numeric',month:'long'})+' · '+stateLabel[day.state];
        return <span key={'dot-'+day.key} title={label} role="img" aria-label={label} class={'sb-dot '+day.state+(chain?' chain':'')+(day.today?' current':'')}><i/></span>;
      })}
    </div>
    <span class="sb-history-link">Последние 28 дней <ArrowUpRight size={15}/></span>
  </a>;
}

export default function Lesson({today}) {
  const saved=settings.value, items=progress.value, d=daily.value, log=reviews.value;
  const draft=draftForToday();
  // A changed queue needs a deliberate choice. Keep it local until accepted.
  const [pending, setPending]=useState(null);
  const changes=draft && draft===pending?.draft ? pending.changes : null;
  const s=changes ? {...saved,...changes} : saved;
  const patch=values=>{
    if (!draft) return updateSettings(values);
    const next={...changes,...values};
    const dirty=Object.keys(next).some(key=>String(saved[key])!==String(next[key]));
    setPending(dirty ? {draft, changes:next} : null);
  };
  const rebuild=()=>{
    if(!changes || draftForToday()!==draft) return;
    updateSettings(changes);
    saveLesson(null);
    setPending(null);
  };
  const resume=!!draft && !changes;
  const tasks=s.usePath===false?[]:schedule(theory.value.path,s,today).tasks;
  const {fresh:dailyNew, reviews:dailyReviews}=limitsOf(s);
  const state=useAsync(()=>resume?null:loadCandidates({items,settings:s}),
    [today,s.level,dailyNew,String(s.dailyContent),resume]);
  const plan=todayPlan({items,loaded:state.data,settings:s,daily:d,reviewLog:log});
  const goal=resume?wordProgress(draft.session):goalOf(d,plan,today);
  const {fresh, reviews:due}=plan.counts;
  const complete=!!goal.met;
  const loading=!resume && !complete && state.loading;
  const error=!resume && !complete && (state.error || !!state.data?.errors?.length);
  const empty=!resume && !loading && !complete && !due && !fresh;
  const ratio=complete ? 1 : Math.min(1,goal.ratio||0);
  const planned=resume ? Object.values(draft.session.words) : null;
  const settled=d?.date===today?d:{};
  const newCount=planned?planned.filter(w=>w.kind==='new').length:(settled.newDone||0)+(complete?0:fresh);
  const reviewCount=planned?planned.length-newCount:(settled.reviewsDone||0)+(complete?0:due);
  const {newMs,reviewMs}=plan.estimate.model;
  const minutes=resume ? Math.max(1, Math.round((newCount*newMs+reviewCount*reviewMs)*(1-ratio)/60000)) :
    plan.minutes+tasks.reduce((n,k)=>n+duration[k],0);
  const message=loading?'Подбираем слова…':error&&empty?'Материалы не загрузились':
    empty?(dailyNew?'В этой подборке нет новых слов':dailyReviews?'На сегодня нет повторений':'Добавь слова или повторения'):
      complete?'План выполнен':resume && goal.done===goal.total?'Закрепляем слова':'';
  return <section class="sb-plan" aria-labelledby="sb-plan-title">
    <div class="sb-setup">
      <h2 id="sb-plan-title">План на сегодня</h2>
      <Presets s={s} patch={patch} minutes={loading||empty||complete?0:minutes}/>
      <div class="sb-limits" data-feature="lesson-size">
        <CountStepper label="Новых слов" steps={NEW_STEPS} max={500} value={dailyNew} onChange={dailyNew=>patch({dailyNew})}/>
        <CountStepper label="Повторений" steps={REVIEW_STEPS} all={ALL_REVIEWS} value={dailyReviews} onChange={dailyReviews=>patch({dailyReviews})}/>
      </div>
      {changes ? <div class="sb-confirm">
        <p>Заменить оставшиеся задания? Пройденные слова и ответы сохранятся.</p>
        <button onClick={()=>setPending(null)}>Отмена</button>
        {error&&empty ? <button onClick={state.reload}>Загрузить заново</button> :
          <button disabled={loading||empty} onClick={rebuild}>Собрать заново</button>}
      </div> : error&&empty ? <button class="sb-glass" onClick={state.reload}>Загрузить заново</button>
        : empty && !dailyNew ? <button class="sb-glass" onClick={()=>patch({dailyNew:EXTRA_NEW})}>Взять {EXTRA_NEW} новых слов<ArrowUpRight/></button>
        : empty && !plan.estimate.everything ? <button class="sb-glass" onClick={()=>patch({dailyContent:[...BASE_CONTENT]})}>Взять из всех подборок<ArrowUpRight/></button>
        : empty ? <a class="sb-glass" href="#/library/mine?add=1">Добавить своё слово<ArrowUpRight/></a>
        : <a class="sb-glass sd-start" href={complete?'#/learn?more='+EXTRA_NEW:'#/learn'}>
            {complete?'Ещё '+EXTRA_NEW+' слов':resume||goal.started?'Продолжить':'Начать занятие'}<ArrowUpRight aria-hidden="true"/>
          </a>}
    </div>
    <LessonProgress {...{goal,message,ratio,newCount,reviewCount,due,s}}
      canReview={!draft && !complete && due>0}/>
    <Activity today={today} d={d} log={log} items={items}/>
  </section>;
}
