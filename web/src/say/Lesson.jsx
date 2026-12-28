import { useState } from 'preact/hooks';
import { ArrowRight, CalendarDays, ChevronDown, Clock3, Layers, Signal, SlidersHorizontal } from 'lucide-preact';
import { Button, Dialog, Field, Select, Toggle } from '../components/index.js';
import { CustomMinutes } from '../components/CustomMinutes.jsx';
import { DAILY_NEW_CHOICES, REVIEW_CAP_CHOICES, withCurrent } from '../views/settings/prefs.js';
import { settings, daily, theory, progress, reviews, saveLesson, updateSettings } from '../lib/store.js';
import { loadCandidates, todayPlan, goalOf } from '../views/learn/plan.js';
import { schedule, duration } from '../views/path/plan.js';
import { useAsync } from '../lib/hooks.js';
import { wordProgress } from '../lib/session.js';
import { draftForToday } from '../study/checkpoint.js';
import { LEVELS, LEVEL_NAMES, countLabel, REVIEW_FORMS } from '../lib/labels.js';
import { parseDay } from '../lib/date.js';
import { BASE_CONTENT, CONTENT_KEYS, CONTENT_LABELS, resolveContent, toggleContent, minutesOf, DURATIONS, freshBreakdown } from '../lib/daily-plan.js';

export function materialTitle(list) {
  const {all,set} = resolveContent(list);
  if (all) return 'Всё вместе';
  if (set.size === 1) return CONTENT_LABELS[[...set][0]];
  return set.size + ' категории';
}

function Picker({label, value, choices, icon:Icon, format=String, describe=format, onChange}) {
  return <label class="sd-choice">
    <Icon size={18} aria-hidden="true"/><span>{format(value)}</span><ChevronDown size={16} aria-hidden="true"/>
    <select aria-label={label} value={value} onChange={e=>onChange(e.currentTarget.value)}>
      {choices.map(v=><option key={v} value={v}>{describe(v)}</option>)}
    </select>
  </label>;
}

function NumberField({label, value, choices, change, suffix=''}) {
  return <Field label={label}><Select value={String(value)} onChange={v=>change(Number(v))}
    options={withCurrent(choices,value).map(n=>({value:String(n),label:n+suffix}))}/></Field>;
}

function EditLesson({close, draft, advanced}) {
  const [s,change] = useState(()=>settings.peek());
  const [confirm,ask] = useState(false);
  const patch = obj=>change(old=>({...old,...obj}));
  const {all,set} = resolveContent(s.dailyContent);
  const save = () => {
    if (draft && draftForToday() && !confirm) { ask(true); return; }
    const {level,dailyMinutes,dailyNew,dailyReviewMax,dailyContent,autoplay,usePath} = s;
    updateSettings({level,dailyMinutes,dailyNew,dailyReviewMax,dailyContent,autoplay,usePath});
    if (draft && confirm && draft===draftForToday()) saveLesson(null);
    close();
  };
  return <Dialog open onClose={close} title={confirm?'Собрать занятие заново?':'Настроить занятие'}
    footer={<><Button variant="secondary" onClick={close}>Отмена</Button>
      <Button onClick={save}>{confirm?'Собрать заново':draft?'Изменить план':'Применить'}</Button></>}>
    {confirm ? <p>Пройденные слова и ответы останутся в истории. Незаконченные задания заменим новым планом.</p> :
      <div class="sd-editor">
        <div class="sd-pair">
          <Field label="Уровень"><Select value={s.level} onChange={level=>patch({level})}
            options={LEVELS.map(l=>({value:l,label:l+' · '+LEVEL_NAMES[l]}))}/></Field>
          <NumberField label="Время в день" value={minutesOf(s.dailyMinutes)} choices={DURATIONS} suffix=" мин" change={dailyMinutes=>patch({dailyMinutes})}/>
        </div>
        <CustomMinutes choices={DURATIONS} value={minutesOf(s.dailyMinutes)} onChange={dailyMinutes=>patch({dailyMinutes})}/>
        <fieldset class="sd-material"><legend>Что учить</legend>
          <button aria-pressed={all} onClick={()=>patch({dailyContent:[...BASE_CONTENT]})}>Всё вместе</button>
          {CONTENT_KEYS.map(c=><button key={c} aria-pressed={!all && set.has(c)}
            onClick={()=>patch({dailyContent:toggleContent(s.dailyContent,c)})}>{CONTENT_LABELS[c]}</button>)}
        </fieldset>
        <p class="muted">Можно выбрать несколько категорий. Уже знакомые слова вернутся по расписанию.</p>
        <details class="sd-fold" open={advanced}>
          <summary>Количество слов и другие настройки</summary>
          <div class="sd-editor">
            <div class="sd-pair">
              <NumberField label="Новых слов в день" value={s.dailyNew??10} choices={DAILY_NEW_CHOICES} change={dailyNew=>patch({dailyNew})}/>
              <NumberField label="Лимит повторений" value={s.dailyReviewMax??150} choices={REVIEW_CAP_CHOICES} change={dailyReviewMax=>patch({dailyReviewMax})}/>
            </div>
            <p class="muted">Число новых слов зависит от времени занятия, твоего темпа и числа повторений.</p>
            <Toggle label="Включать задания из маршрута" checked={s.usePath!==false} onChange={usePath=>patch({usePath})}/>
            <Toggle label="Озвучивать карточки автоматически" checked={s.autoplay!==false} onChange={autoplay=>patch({autoplay})}/>
          </div>
        </details>
      </div>}
  </Dialog>;
}

// A single ribbon of fine lines, drawn at the card's native resolution.
const ribbon = <svg class="sd-ribbon" viewBox="0 0 480 480" fill="none" aria-hidden="true">
  <defs><linearGradient id="sd-silk" x1="0" y1="0" x2="1" y2="1">
    <stop stop-color="white"/><stop offset=".24" stop-color="var(--sd-ice)"/>
    <stop offset=".62" stop-color="var(--sd-electric)"/><stop offset="1" stop-color="white"/>
  </linearGradient></defs>
  {Array.from({length:92},(_,i)=>{
    const t=i/91, a=t*Math.PI*2;
    return <ellipse key={i} cx={240+34*Math.cos(a)} cy={240+35*Math.sin(a)} rx={174+26*Math.sin(a*2)}
      ry={102+28*Math.cos(a)} transform={'rotate('+(195*t-48)+' 240 240)'} stroke="url(#sd-silk)" strokeWidth="1.1" opacity={.28+.35*Math.sin(Math.PI*t)}/>;
  })}
</svg>;

export default function Lesson({today}) {
  const s=settings.value, items=progress.value, d=daily.value, log=reviews.value;
  const [editor,edit]=useState('');
  const draft=draftForToday();
  const tasks=s.usePath===false?[]:schedule(theory.value.path,s,today).tasks;
  const config={...s,pathMinutes:tasks.reduce((n,k)=>n+duration[k],0)};
  const minutes=minutesOf(s.dailyMinutes);
  const state=useAsync(()=>draft?null:loadCandidates({items,settings:config}),
    [today,s.level,s.dailyNew,minutes,String(s.dailyContent),!!draft]);
  const plan=todayPlan({items,loaded:state.data,settings:config,daily:d,reviewLog:log});
  const goal=draft?wordProgress(draft.session):goalOf(d,plan,today);
  const {fresh, reviews:due}=plan.counts;
  const complete=!!goal.met;
  const loading=!draft && !complete && state.loading;
  const error=!draft && !complete && (state.error || !!state.data?.errors?.length);
  const empty=!draft && !loading && !complete && !due && !fresh;
  const desc = draft ? (draft.session.queue.length ? 'Пройдено '+goal.done+' из '+goal.total+' · '+(s.level||'A1') : 'Осталось закрепить материал')
    : complete ? 'План выполнен. Можно позаниматься ещё 5 минут.'
    : loading ? 'Подбираем слова…' : error && empty ? 'Не удалось загрузить материалы.'
    : empty ? (s.dailyContent?.length===1 && s.dailyContent[0]==='custom' ? 'Добавь свои слова в словарь или выбери другую категорию.' : 'В этой подборке на сегодня всё. Попробуй другую категорию.')
    : [fresh && freshBreakdown(plan.estimate), due && countLabel(due,REVIEW_FORMS)].filter(Boolean).join(' · ');
  return <section class="sd-lesson">
    {ribbon}
    <div class="sd-date"><CalendarDays size={17}/><span>{parseDay(today).toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'})}</span></div>
    <div class="sd-title">
      <h1>{complete?'На сегодня всё':draft?'Продолжим занятие?':'Занятие на сегодня'}</h1>
      <p aria-live="polite">{desc}</p>
    </div>
    {draft ? <progress aria-label="Прогресс занятия" max="1" value={goal.ratio}/> :
      <div class="sd-pickers">
        <Picker label="Уровень английского" value={s.level||'A1'} icon={Signal} choices={LEVELS}
          describe={v=>v+' · '+LEVEL_NAMES[v]} onChange={level=>updateSettings({level})}/>
        <Picker label="Время занятия" value={minutes} icon={Clock3} choices={withCurrent(DURATIONS,minutes)}
          format={v=>v+' мин'} onChange={v=>updateSettings({dailyMinutes:Number(v)})}/>
        <button class="sd-choice" onClick={()=>edit('content')} aria-label={'Что учить · '+materialTitle(s.dailyContent)}>
          <Layers size={18}/>{materialTitle(s.dailyContent)}<ChevronDown size={16}/>
        </button>
      </div>}
    <div class="sd-launch">
      {error && empty ? <button class="sd-start" onClick={state.reload}>Загрузить заново</button>
        : empty ? <button class="sd-start" onClick={()=>edit('content')}>Выбрать материал<ArrowRight/></button>
        : <a href={complete?'#/learn?more=5':'#/learn'} class="sd-start">{draft?'Продолжить':complete?'Ещё 5 минут':'Начать занятие'}<ArrowRight/></a>}
      <button class="sd-config" onClick={()=>edit('more')}><SlidersHorizontal size={19}/>{draft?'Изменить план':'Настроить'}</button>
    </div>
    {editor && <EditLesson close={()=>edit('')} advanced={editor==='more'} draft={draft}/>}
  </section>;
}
