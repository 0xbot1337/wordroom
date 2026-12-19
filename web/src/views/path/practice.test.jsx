import {it,expect,vi,beforeEach,afterEach} from 'vitest';
import {render} from 'preact';
import {act} from 'preact/test-utils';
import {createStorage} from '../../lib/storage.js';
import * as store from '../../lib/store.js';
import * as speech from '../../lib/speech.js';
import {dayKey,addDays} from '../../lib/date.js';
import {checkpoint,draftForToday} from '../../study/checkpoint.js';
import {Activities} from './Practice.jsx';
import {prompts} from './transfer.js';
import {schedule} from './plan.js';

let root;
beforeEach(async()=>{
  store.__resetStore({storage:createStorage({memory:true})});
  await store.load();
  root=document.createElement('div');
  document.body.appendChild(root);
});
afterEach(async()=>{
  act(()=>render(null,root));
  root.remove();
  vi.restoreAllMocks();
  speech.deviceVoices.value=[];
  await store.flush();
});
const path=()=>store.theory.peek().path;
const mount=(tasks,props={})=>act(()=>render(<Activities tasks={tasks} onDone={()=>{}} {...props}/>,root));
const options=()=>[...root.querySelectorAll('.path-option span')].map(e=>e.textContent);
const button=label=>[...root.querySelectorAll('button')].find(b=>b.textContent===label || [...b.querySelectorAll('span')].some(s=>s.textContent===label));
const click=label=>act(()=>button(label).click());
const type=value=>act(()=>{
  const input=root.querySelector('textarea');
  input.value=value;
  input.dispatchEvent(new Event('input',{bubbles:true}));
});
const rate=(value=2)=>{
  const fields=root.querySelectorAll('.path-rubric');
  expect(fields).toHaveLength(3);
  for(const field of fields)act(()=>field.querySelectorAll('input')[value].click());
};
const hear=()=>act(async()=>{button('Послушать').click();await Promise.resolve();});
const reload=async()=>{
  act(()=>render(null,root));
  await store.flush();
  await store.load();
};

it('hides the D7 model, requires three ratings, retains retries without grading or saving free text',()=>{
  const id='A2:wallet',firstSeen=addDays(dayKey(),-7);
  store.updateItem('words',id,{status:'review',firstSeen});
  const [task,phrase,model]=prompts[id];
  mount(['transfer'],{quiet:true});
  expect(root.textContent).toContain(task);
  expect(root.textContent).not.toContain(phrase);
  expect(options()).toEqual([]);
  type('   ');
  expect(button('Ответ готов').disabled).toBe(true);
  type('I lost my orange wallet.');
  click('Ответ готов');
  expect(root.textContent).toContain(model);
  expect(button('Сохранить самооценку').disabled).toBe(true);
  rate(0);
  click('Попробовать ещё раз');
  expect(root.textContent).not.toContain(model);
  expect(path()).toBeUndefined();
  type('It was an orange wallet with a zip.');
  click('Ответ готов');
  rate();
  click('Сохранить самооценку');
  expect(path().transfers[id]).toMatchObject({firstSeen,attempts:[{ratings:[0,0,0]},{ratings:[2,2,2]}]});
  expect(path().history).toMatchObject([{word:id,score:null}]);
  expect(path().activeDates).toEqual([dayKey()]);
  expect(schedule(path())).toMatchObject({accuracy:null,transfer:null});
  expect(JSON.stringify(path())).not.toContain('orange');
  expect(store.reviews.peek()).toEqual([]);
});

it('does not count missing or skipped transfers as practice',()=>{
  const onDone=vi.fn();
  mount(['transfer'],{onDone});
  expect(root.textContent).toContain('Пока нет слов');
  click('Пропустить задание');
  expect(onDone).toHaveBeenCalledOnce();
  expect(path()).toBeUndefined();
});

it('keeps dialogue self-ratings separate from the selected answers, including a retry',()=>{
  mount(['talk'],{picked:'В ресторане'});
  expect(button('Записать ответ')).toBeTruthy();
  click('Я ответил вслух');
  click('Does the soup contain nuts?');
  rate(1);
  click('Попробовать ещё раз');
  expect(options()).toEqual([]);
  expect(root.textContent).not.toContain('Does the soup contain nuts?');
  click('Я ответил вслух');
  rate();
  click('Дальше');
  expect(options()).toEqual([]);
  click('Я ответил вслух');
  click('I’ll have the salad instead, please.');
  rate();
  click('Завершить');
  expect(path().history[0]).toMatchObject({kind:'talk',score:null,choices:{ok:2,total:2},
    rubrics:[[{mode:'spoken',ratings:[1,1,1]},{ratings:[2,2,2]}],[{ratings:[2,2,2]}]]});
  expect(schedule(path()).accuracy).toBeNull();
});

it('separates first listening and transcript attempts, including across a daily reload',async()=>{
  const tasks=['listen','fix'];
  checkpoint({queue:[],log:[],words:{}},{activities:tasks,id:'daily'});
  speech.deviceVoices.value=[{key:'device:A',name:'A',lang:'en-US'},{key:'device:B',name:'B',lang:'en-GB'}];
  const play=vi.spyOn(speech,'play').mockResolvedValue(true);
  mount(tasks,{resumeId:'daily'});
  expect(options()).toEqual([]);
  expect(root.textContent).not.toContain('out of milk');
  await hear();
  expect(play).toHaveBeenCalledWith(expect.objectContaining({voice:'device:A'}));
  expect(root.textContent).not.toContain('out of milk');
  const order=options();
  click('Yes, with lots of milk.');
  expect(root.textContent).toContain('out of milk');
  expect(root.querySelector('[data-grade="ok"]')).toBeNull();
  await reload();
  mount(tasks,{resumeId:'daily'});
  expect(options()).toEqual(order);
  expect(root.textContent).toContain('out of milk');
  click('Yes, black is fine.');
  click('Завершить');
  expect(path().history).toMatchObject([{kind:'listen',score:0,listening:{before:false,withText:true,plays:1}}]);
  expect(draftForToday().pathActivity.idx).toBe(1);
  click('an');
  click('Дальше');
  const next=options();
  await reload();
  mount(tasks,{resumeId:'daily'});
  expect(root.textContent).toContain('Шаг 2');
  expect(options()).toEqual(next);
  expect(path().history).toHaveLength(1);
  click('an');
  click('Дальше');
  click('a');
  click('Завершить · 3 из 3');
  await reload();
  mount(tasks,{resumeId:'daily'});
  expect(root.textContent).toContain('Практика завершена');
  expect(path().history).toHaveLength(2);
  expect(path().activeDates).toEqual([dayKey()]);
  expect(draftForToday().session).toEqual({queue:[],log:[],words:{}});
});

it('never scores audio failure or text fallback as listening',async()=>{
  vi.spyOn(speech,'play').mockResolvedValue(false);
  mount(['listen']);
  await hear();
  expect(options()).toEqual([]);
  expect(root.querySelector('[role=alert]')).toBeTruthy();
  click('Без звука');
  click('Yes, black is fine.');
  click('Завершить');
  expect(path().history).toMatchObject([{kind:'read',score:null,listening:{before:null,withText:true,plays:0}}]);
  expect(path().counts.listen).toBeUndefined();
});

it('never exposes a sound key before playback and leaves other session drafts untouched',async()=>{
  checkpoint({queue:[],log:[],words:{}},{id:'other'});
  vi.spyOn(speech,'play').mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  mount(['sound'],{resumeId:'different'});
  await hear();
  expect(options()).toEqual([]);
  expect(root.textContent).not.toMatch(/sip|ship/);
  await hear();
  expect(options()).toHaveLength(2);
  click('/s/');
  click('Завершить');
  expect(root.textContent).toContain('Произношение без оценки');
  expect(draftForToday().pathActivity).toBeUndefined();
});
