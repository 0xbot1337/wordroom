import {CustomMinutes} from '../../components/CustomMinutes.jsx';
import { useState } from 'preact/hooks';
import { Button, Card, Select } from '../../components/index.js';
import { theory, settings, updateSettings, updateTheory } from '../../lib/store.js';
import { dayKey } from '../../lib/date.js';
import { DURATIONS } from '../../lib/daily-plan.js';
import { levels, scenes } from './reading.js';
import { scripts } from './dialogues.js';
import { names, goals, drills, schedule, duration } from './plan.js';
import { Activities } from './Practice.jsx';

const months=['Вспоминать слова в контексте','Различать формы и звуки','Отвечать в реальных ситуациях'];
const options=xs=>xs.map(value=>({value,label:value}));

export default function Path({query={}}){
  const data=theory.value.path||{}, config=settings.value;
  const [tasks,setTasks]=useState(()=>Object.hasOwn(names,query.kind)?[query.kind]:null);
  const [picked,setPicked]=useState(null);
  const [library,setLibrary]=useState('read');
  const [theme,setTheme]=useState(data.goal||'life');
  const titles=library==='read'?scenes.filter(s=>s[1]===theme).map(s=>s[0]):scripts.filter(s=>s[0]===theme).map(s=>s[1]);
  const plan=schedule(data,config);
  const cycle=plan.week>=12;
  const [goal,setGoal]=useState(data.goal||'life');
  const [level,setLevel]=useState(config.level);
  const [time,setTime]=useState(config.dailyMinutes);
  const [active,setActive]=useState(config.usePath!==false);
  const [saved,setSaved]=useState(false);
  const [showForm,setForm]=useState(!data.goal);
  const save=()=>{
    updateSettings({level,dailyMinutes:Number(time),usePath:active});
    updateTheory({path:{...data,goal,start:cycle?dayKey():data.start||dayKey(),...(cycle?{activeDates:[]}: {})}});
    setSaved(true);setForm(false);
  };
  if(tasks)return <div class="page path-wrap"><Activities tasks={tasks} picked={picked} topic={query.topic} onDone={()=>{setPicked(null);setTasks(null);if(query.kind)historyReplace();}}/></div>;
  return <div class="page path-wrap">
    <a class="path-link" href="#/">← Сегодня</a>
    <h1>Мой маршрут</h1>
    <Card class="path-stack">
      <div class="row"><strong>{goals[data.goal]||'Выбери цель'} · {config.level} · {config.dailyMinutes} мин в день</strong>
        <button class="path-link" onClick={()=>setForm(!showForm)}>{showForm?'Свернуть':'Настроить'}</button></div>
      {showForm && <>
        <div class="path-grid">
          <label>Цель<Select value={goal} onChange={setGoal} options={Object.entries(goals).map(([value,label])=>({value,label}))}/></label>
          <label>Текущий уровень<Select value={level} onChange={setLevel} options={options(levels)}/></label>
          <label>Время в день<Select value={String(time)} onChange={setTime} options={[...new Set([...DURATIONS,Number(time)])].map(v=>({value:String(v),label:v+' мин'}))}/></label>
          <CustomMinutes choices={DURATIONS} value={time} onChange={setTime}/>
        </div>
        <label><input type="checkbox" checked={active} onChange={e=>setActive(e.currentTarget.checked)}/> Включать практику в занятие дня</label>
        <p class="muted">Уровень и время изменятся и на странице «Сегодня». <a class="path-link" href="#/placement">Пройти тест уровня</a></p>
        <Button onClick={save}>{cycle?'Начать новый цикл':'Сохранить маршрут'}</Button>
      </>}
      {saved && <span role="status">Маршрут сохранён</span>}
    </Card>
    <Card class="path-stack">
      <h2>{cycle?'84 дня практики позади':'Неделя практики '+(plan.week+1)+' из 12'}</h2>
      <p>Дней с выполненными заданиями — {plan.activeDays}. Семь таких дней составляют неделю маршрута.</p>
      {plan.resume && <div class="path-stack">
        <p>После перерыва можно вернуться к последнему навыку.</p>
        <Button variant="secondary" onClick={()=>setTasks([plan.resume])}>Продолжить · {names[plan.resume]}</Button>
      </div>}
      <div class="path-grid">{months.map((label,i)=><div class={'path-phase'+(plan.phase===i&&!cycle?' current':'')} key={i}>
        <strong>Недели {i*4+1}–{i*4+4}</strong><p>{label}</p>
      </div>)}</div>
      <p>Практика сегодня · {plan.tasks.map(k=>names[k]).join(' + ')||'выполнена'}</p>
      <p class="muted">Цель определяет приоритет заданий. Трудные темы возвращаются чаще. {plan.accuracy===null?'Точность появится после задания с проверкой.':'Точность в заданиях с проверкой — '+Math.round(plan.accuracy*100)+'% (блоков — '+plan.assessed+'). Базовая сложность текстов — '+plan.level+'.'}</p>
      {plan.tasks.length>0 && <Button onClick={()=>setTasks(plan.tasks)}>Пройти практику отдельно</Button>}
    </Card>
    <h2>Потренироваться ещё</h2>
    <div class="path-grid">{Object.entries(names).filter(([k])=>k!=='transfer'||plan.transfer).map(([k,label])=><button type="button" class="path-answer" key={k} onClick={()=>setTasks([k])}>
      <strong>{label} ↗</strong><p>{duration[k]} мин · Пройдено {data.counts?.[k]||0}</p>
    </button>)}</div>
    <p class="muted">Через неделю после знакомства с некоторыми словами появится задание «Слово в новой ситуации». Составь свою реплику и сравни её с образцом.</p>
    <Card class="path-stack">
      <h2>Библиотека</h2>
      <div class="path-grid">
        <label>Формат<Select value={library} onChange={setLibrary} options={[
          {value:'read',label:'Сюжеты · '+scenes.length},{value:'talk',label:'Диалоги · '+scripts.length}
        ]}/></label>
        <label>Тема<Select value={theme} onChange={setTheme} options={Object.entries(goals).map(([value,label])=>({value,label}))}/></label>
      </div>
      <div class="path-grid">{titles.map(title=><button type="button" class="path-answer" key={title}
        onClick={()=>{setPicked(title);setTasks([library]);window.scrollTo(0,0);}}>
        <span lang={library==='read'?'en':'ru'}>{title}</span>
        {(library==='read'?data.seen:data.seenTalk)?.includes(title) && <small class="muted"> · пройдено</small>}
      </button>)}</div>
    </Card>
    {!!Object.keys(data.errors||{}).length && <Card class="path-stack">
      <h2>Темы для повторения</h2>
      {Object.entries(data.errors).map(([k,n])=>drills[k]&&<p key={k}>{drills[k][0]} · {n?'повторить':'закреплено'}</p>)}
    </Card>}
  </div>;
}
function historyReplace(){window.location.replace('#/path');}
