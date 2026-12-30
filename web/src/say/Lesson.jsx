import { useMemo, useState } from 'preact/hooks';
import { BookOpen, BookUser, Check, ChevronDown, Flame, Image, Layers, Link2, MessageSquare, SlidersHorizontal, ArrowRight } from 'lucide-preact';
import { Numeral } from './Dials.jsx';
import { Button, Dialog, Select, Toggle } from '../components/index.js';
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

const icons={words:BookOpen, phrasal:MessageSquare, colloc:Link2, custom:BookUser, images:Image};

const levels = LEVELS.map(value=>({value, label:value+' · '+LEVEL_NAMES[value]}));
const levelRow = ({value}) => <><Numeral value={value}/>{LEVEL_NAMES[value]}</>;

function LevelMenu({level, onChange, compact=false}) {
  return <Select class={compact?'sb-quick-level':'sd-level'} popupClass="sb-menu sb-level-menu"
    data-feature={compact?'today-level':undefined} minPopupWidth={288}
    aria-label={compact?'Уровень английского':'Уровень'} value={level || 'A1'} onChange={onChange}
    options={levels} renderOption={levelRow}
    renderValue={row=>compact ? row.value : <><span>Уровень</span>{levelRow(row)}</>}/>;
}

function EditLesson({close, draft}) {
  const [s,change] = useState(()=>settings.peek());
  const {fresh, reviews} = limitsOf(s);
  const [confirm,ask] = useState(false);
  const patch = obj=>change(old=>({...old,...obj}));
  const {all,set} = resolveContent(s.dailyContent);
  const save = () => {
    if (draft && draftForToday() && !confirm) { ask(true); return; }
    const {level,dailyContent,autoplay,usePath} = s;
    updateSettings({level,dailyNew:fresh,dailyReviews:reviews,dailyContent,autoplay,usePath});
    if (draft && confirm && draft===draftForToday()) saveLesson(null);
    close();
  };
  return <Dialog open onClose={close} class="sb-settings" title={confirm?'Собрать занятие заново?':'Настроить занятие'}
    footer={<><Button variant="secondary" onClick={close}>Отмена</Button>
      <Button onClick={save}>{confirm?'Собрать заново':draft?'Изменить план':'Применить'}</Button></>}>
    {confirm ? <p>Пройденные слова и ответы останутся в истории. Незаконченные задания заменим новым планом.</p> :
      <div class="sd-editor">
        <div class="sb-tiles">
          <CountStepper label="Новых слов" steps={NEW_STEPS} max={500} value={fresh} onChange={dailyNew=>patch({dailyNew})}/>
          <CountStepper label="Повторений" steps={REVIEW_STEPS} all={ALL_REVIEWS} value={reviews} onChange={dailyReviews=>patch({dailyReviews})}/>
        </div>
        {fresh===0 && reviews===0 && <p role="status">Оба лимита равны нулю. Чтобы заниматься, добавь новые слова или повторения.</p>}
        <LevelMenu level={s.level} onChange={level=>patch({level})}/>
        <fieldset class="sd-material"><legend>Что учить</legend>
          <button aria-pressed={all} onClick={()=>patch({dailyContent:[...BASE_CONTENT]})}>
            {all?<Check size={16}/>:<Layers size={16}/>}Всё вместе
          </button>
          {CONTENT_KEYS.map(c=>{
            const selected=!all && set.has(c);
            const Glyph=selected?Check:icons[c];
            return <button key={c} aria-pressed={selected} onClick={()=>patch({dailyContent:toggleContent(s.dailyContent,c)})}>
              <Glyph size={16}/>{CONTENT_LABELS[c]}
            </button>;
          })}
        </fieldset>
        <details class="sd-fold">
          <summary><SlidersHorizontal size={18}/>Маршрут и озвучка</summary>
          <div class="sd-editor">
            <Toggle label="Включать задания из маршрута" checked={s.usePath!==false} onChange={usePath=>patch({usePath})}/>
            <Toggle label="Озвучивать карточки автоматически" checked={s.autoplay!==false} onChange={autoplay=>patch({autoplay})}/>
          </div>
        </details>
      </div>}
  </Dialog>;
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
      {history.map(day=>{
        const label=parseDay(day.key).toLocaleDateString('ru-RU',{day:'numeric',month:'long'})+' · '+stateLabel[day.state];
        return <span key={'dot-'+day.key} title={label} role="img" aria-label={label} class={'sb-dot '+day.state+(day.today?' current':'')}><i/></span>;
      })}
    </div>
    <span class="sb-history-link">Последние 28 дней <ArrowRight size={15}/></span>
  </a>;
}

export default function Lesson({today}) {
  const s=settings.value, items=progress.value, d=daily.value, log=reviews.value;
  const [editor,edit]=useState('');
  const draft=draftForToday();
  const tasks=s.usePath===false?[]:schedule(theory.value.path,s,today).tasks;
  const {fresh: dailyNew}=limitsOf(s);
  const state=useAsync(()=>draft?null:loadCandidates({items,settings:s}),
    [today,s.level,dailyNew,String(s.dailyContent),!!draft]);
  const plan=todayPlan({items,loaded:state.data,settings:s,daily:d,reviewLog:log});
  const minutes=plan.minutes+tasks.reduce((n,k)=>n+duration[k],0);
  const goal=draft?wordProgress(draft.session):goalOf(d,plan,today);
  const {fresh, reviews:due}=plan.counts;
  const complete=!!goal.met;
  const loading=!draft && !complete && state.loading;
  const error=!draft && !complete && (state.error || !!state.data?.errors?.length);
  const empty=!draft && !loading && !complete && !due && !fresh;
  const ratio=complete ? 1 : Math.min(1,goal.ratio||0);
  const planned=draft ? Object.values(draft.session.words) : null;
  const settled=d?.date===today?d:{};
  const newCount=planned?planned.filter(w=>w.kind==='new').length:(settled.newDone||0)+(complete?0:fresh);
  const reviewCount=planned?planned.length-newCount:(settled.reviewsDone||0)+(complete?0:due);
  const label=draft?'Изменить план':'Настроить';
  const message=loading?'Подбираем слова…':error&&empty?'Материалы не загрузились':
    empty?(dailyNew?'Смени подборку':'Нет заданий'):complete?'План выполнен':draft && goal.done===goal.total?'Закрепляем слова':'слов и фраз';
  const percent = Math.round(ratio*100);
  return <>
    <section class="sb-plan" aria-labelledby="sb-plan-title">
      <div class="sb-setup">
        <h2 id="sb-plan-title">План на сегодня</h2>
        {draft ? <div class="sb-presets">
          <span class="visually-hidden">Пройдено {goal.done} из {goal.total}</span>
          {parseDay(today).toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'})}
        </div> :
          <div class="sb-presets">
            <LevelMenu compact level={s.level} onChange={level=>updateSettings({level})}/>
            <button aria-label={'Что учить · '+materialTitle(s.dailyContent)} onClick={()=>edit('setup')}><span>{materialTitle(s.dailyContent)}</span><ChevronDown size={14}/></button>
            {!loading && !empty && !complete && <span>≈ {minutes} мин</span>}
          </div>}
        <div class="sb-actions">
          {error&&empty ? <button class="sb-dark" onClick={state.reload}>Загрузить заново</button>
            : empty ? <button class="sb-dark" onClick={()=>edit('setup')}>Что учить</button>
            : <a class="sb-dark sd-start" href={complete?'#/learn?more='+EXTRA_NEW:'#/learn'}>{complete?'Ещё '+EXTRA_NEW+' слов':draft||goal.started?'Продолжить':'Начать занятие'}</a>}
          <button class="sb-icon sb-white" data-feature="lesson-size" aria-haspopup="dialog" aria-label={draft?label:'Настроить занятие'} title={label}
            onClick={()=>edit('setup')}><SlidersHorizontal size={21}/><span class="visually-hidden">{label}</span></button>
        </div>
      </div>
      <div class="sb-goal" aria-live="polite">
        <div class="sb-count">
          <Numeral value={goal.done}/><span>из {goal.total}<small>{message}</small></span>
          <strong>{percent}%</strong>
        </div>
        <progress aria-label="Выполнено за сегодня" value={ratio} max="1">{percent}%</progress>
        <div class="sb-counts"><span>Новые · {newCount}</span><span>{!draft && !complete && due>0 ?
          <a class="sd-review" href={'#/review?n='+due} aria-label="Только повторение">Повтор · {reviewCount}</a> :
          <>Повтор · {reviewCount}</>}</span></div>
      </div>
      <Activity today={today} d={d} log={log} items={items}/>
    </section>
    {editor && <EditLesson close={()=>edit('')} draft={draft}/>}
  </>;
}
