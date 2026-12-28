import { useMemo, useState } from 'preact/hooks';
import { ArrowRight, BookOpen, BookUser, Check, ChevronDown, Clock3, Flame, Image, Layers, Link2, MessageSquare, Signal, SlidersHorizontal } from 'lucide-preact';
import { Icon, Numeral } from './Dials.jsx';
import { Button, Dialog, Field, Select, Toggle } from '../components/index.js';
import { DAILY_NEW_CHOICES, REVIEW_CAP_CHOICES, withCurrent } from '../views/settings/prefs.js';
import { settings, daily, theory, progress, reviews, saveLesson, updateSettings } from '../lib/store.js';
import { loadCandidates, todayPlan, goalOf, reviewsByDay, streakDays, visibleStreak } from '../views/learn/plan.js';
import { schedule, duration } from '../views/path/plan.js';
import { useAsync } from '../lib/hooks.js';
import { wordProgress } from '../lib/session.js';
import { draftForToday } from '../study/checkpoint.js';
import { LEVELS, LEVEL_NAMES, countLabel, DAY_FORMS, formatNumber, WORD_FORMS, plural, MINUTE_FORMS } from '../lib/labels.js';
import { parseDay } from '../lib/date.js';
import { BASE_CONTENT, CONTENT_KEYS, CONTENT_LABELS, resolveContent, toggleContent, minutesOf, DURATIONS } from '../lib/daily-plan.js';

export function materialTitle(list) {
  const {all,set} = resolveContent(list);
  if (all) return 'Всё вместе';
  if (set.size === 1) return CONTENT_LABELS[[...set][0]];
  return set.size + ' категории';
}

const icons={words:BookOpen, phrasal:MessageSquare, colloc:Link2, custom:BookUser, images:Image};

function Tile({ label, icon:Glyph, value, selected=value, children, caption, ...props }) {
  return <label class="sb-tile">
    <span><Glyph size={17} aria-hidden="true"/>{label}</span>
    <span class="sb-setting-number"><Numeral value={value}/><ChevronDown size={16}/></span>
    <small>{caption}</small>
    <select aria-label={label} value={selected} {...props}>{children}</select>
  </label>;
}

function NumberField({label, value, choices, change, suffix=''}) {
  return <Field label={label}><Select value={String(value)} onChange={v=>change(Number(v))}
    options={withCurrent(choices,value).map(n=>({value:String(n),label:n+suffix}))}/></Field>;
}

function EditLesson({close, draft}) {
  const [s,change] = useState(()=>settings.peek());
  const [custom,showInput] = useState(false);
  const [input,write] = useState('');
  const valid = !custom || (Number.isInteger(+input) && +input>=1 && +input<=240);
  const minutes = minutesOf(s.dailyMinutes);
  const [confirm,ask] = useState(false);
  const patch = obj=>change(old=>({...old,...obj}));
  const {all,set} = resolveContent(s.dailyContent);
  const save = () => {
    if (!valid) return;
    if (draft && draftForToday() && !confirm) { ask(true); return; }
    const {level,dailyMinutes,dailyNew,dailyReviewMax,dailyContent,autoplay,usePath} = s;
    updateSettings({level,dailyMinutes:custom?+input:dailyMinutes,dailyNew,dailyReviewMax,dailyContent,autoplay,usePath});
    if (draft && confirm && draft===draftForToday()) saveLesson(null);
    close();
  };
  return <Dialog open onClose={close} class="sb-settings" title={confirm?'Собрать занятие заново?':'Настроить занятие'}
    footer={<><Button variant="secondary" onClick={close}>Отмена</Button>
      <Button onClick={save} disabled={!valid} iconRight={ArrowRight}>{confirm?'Собрать заново':draft?'Изменить план':'Применить'}</Button></>}>
    {confirm ? <p>Пройденные слова и ответы останутся в истории. Незаконченные задания заменим новым планом.</p> :
      <div class="sd-editor">
        <div class="sb-tiles">
          <Tile label="Уровень" icon={Signal} value={s.level || 'A1'} caption={LEVEL_NAMES[s.level || 'A1']}
            onChange={e=>patch({level:e.currentTarget.value})}>
            {LEVELS.map(l=><option key={l} value={l}>{l} · {LEVEL_NAMES[l]}</option>)}
          </Tile>
          <Tile label="Время" icon={Clock3} value={custom && valid?+input:minutes} selected={custom?'custom':minutes}
            caption={plural(custom && valid?+input:minutes, MINUTE_FORMS)+' в день'}
            onChange={e=>{
              const v=e.currentTarget.value;
              showInput(v==='custom');
              if (v==='custom') write(String(minutes));
              else patch({dailyMinutes:Number(v)});
            }}>
            {withCurrent(DURATIONS,minutes).map(n=><option key={n} value={n}>{n} мин</option>)}
            <option value="custom">Своё время…</option>
          </Tile>
        </div>
        {custom && <label class="sb-custom">Своё время, мин
          <input type="number" min="1" max="240" inputMode="numeric" aria-invalid={!valid}
            value={input} onInput={e=>write(e.currentTarget.value)}/>
          {!valid && <small role="alert">Введи целое число от 1 до 240.</small>}
        </label>}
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
          <summary><SlidersHorizontal size={18}/>Лимиты и озвучка</summary>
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
  const ratio=complete ? 1 : Math.min(1,goal.ratio||0);
  const planned=draft ? Object.values(draft.session.words) : null;
  const settled=d?.date===today?d:{};
  const newCount=planned?planned.filter(w=>w.kind==='new').length:(settled.newDone||0)+(complete?0:fresh);
  const reviewCount=planned?planned.length-newCount:(settled.reviewsDone||0)+(complete?0:due);
  const label=draft?'Изменить план':'Настроить';
  const message=loading?'Подбираем слова…':error&&empty?'Материалы не загрузились':
    empty?'Выбери другую подборку':complete?'План выполнен':draft && goal.done===goal.total?'Закрепляем слова':'слов и фраз';
  return <>
    <section class="sb-panel sb-plan">
      <div class="sb-head">
        <h2>План на сегодня</h2>
        <button class="sb-icon sb-white" aria-label={draft?label:'Настроить занятие'} title={label}
          onClick={()=>edit('setup')}><SlidersHorizontal size={21}/><span class="visually-hidden">{label}</span></button>
      </div>
      {draft ? <div class="sb-presets">
        <span class="visually-hidden">Пройдено {goal.done} из {goal.total}</span>
        {parseDay(today).toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'})}
      </div> :
        <div class="sb-presets">
          <label>{s.level||'A1'}<ChevronDown size={13}/>
            <select aria-label="Уровень английского" value={s.level||'A1'} onChange={e=>updateSettings({level:e.currentTarget.value})}>
              {LEVELS.map(l=><option key={l} value={l}>{l} · {LEVEL_NAMES[l]}</option>)}
            </select>
          </label>
          <label>{minutes} мин<ChevronDown size={13}/>
            <select aria-label="Время занятия" value={minutes} onChange={e=>updateSettings({dailyMinutes:Number(e.currentTarget.value)})}>
              {withCurrent(DURATIONS,minutes).map(n=><option key={n} value={n}>{n} мин</option>)}
            </select>
          </label>
          <button aria-label={'Что учить · '+materialTitle(s.dailyContent)} onClick={()=>edit('setup')}><span>{materialTitle(s.dailyContent)}</span><ChevronDown size={13}/></button>
        </div>}
      <div class="sb-count" aria-live="polite">
        <div><Numeral value={goal.done}/><span>из {goal.total}<small>{message}</small></span></div>
        <div class="sb-counts"><span>Новые · {newCount}</span><span>Повтор · {reviewCount}</span></div>
      </div>
      <Activity today={today} d={d} log={log} items={items}/>
      <div class="sb-tail">
        <div><Numeral value={Math.round(ratio*100)}/>%</div>
        {error&&empty ? <button class="sb-dark" onClick={state.reload}>Загрузить заново</button>
          : empty ? <button class="sb-dark" onClick={()=>edit('setup')}>Что учить</button>
          : <a class="sb-dark sd-start" href={complete?'#/learn?more=5':'#/learn'}>{draft?'Продолжить':complete?'Ещё 5 минут':'Начать занятие'}</a>}
      </div>
    </section>
    {editor && <EditLesson close={()=>edit('')} draft={draft}/>}
  </>;
}
