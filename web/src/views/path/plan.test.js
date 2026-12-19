import {it,expect} from 'vitest';
import {addDays} from '../../lib/date.js';
import {activeDates,nextTransfer,schedule} from './plan.js';
import {prompts} from './transfer.js';

const today='2026-03-30';
const firstSeen=addDays(today,-7);
const weekAgo={status:'review',firstSeen};

it('offers a new scenario at D7, keeps overdue checks and respects progress resets',()=>{
  const items=new Map([
    ['words:A1:time',{...weekAgo,firstSeen:addDays(today,-8)}],
    ['words:A1:ticket',weekAgo],
    ['words:A1:friend',{...weekAgo,status:'learning'}],
    ['words:A1:book',{...weekAgo,status:'paused'}],
    ['words:A1:have',{status:'known'}],
    ['words:A1:help',{status:'known',firstSeen:addDays(today,-6)}],
  ]);
  const plan=schedule({}, {dailyMinutes:5},today,false,items);
  expect(plan.tasks).toEqual(['transfer']);
  expect(plan.transfer).toEqual({id:'A1:ticket',firstSeen});
  const data={transfers:{'A1:ticket':{firstSeen}}};
  expect(nextTransfer(data,items,today).id).toBe('A1:time');
  items.delete('words:A1:time');
  expect(nextTransfer(data,items,today)).toBeNull();
  expect(nextTransfer(data,items,addDays(today,1)).id).toBe('A1:help');
  expect(nextTransfer({},items,addDays(today,-1))).toBeNull();
});

it('provides a model and a phrase for every transfer across all six bands',()=>{
  expect(new Set(Object.keys(prompts).map(id=>id.split(':')[0])).size).toBe(6);
  for(const [id,[task,phrase,model]] of Object.entries(prompts)){
    expect(task).toMatch(/[а-я]/);
    expect(model.toLowerCase()).toContain(phrase.toLowerCase());
    expect(phrase.toLowerCase().split(' ')).toContain(id.split(':')[1]);
  }
});

it('counts days once, recovers legacy history and offers the last skill after a break',()=>{
  const history=[
    {date:'2025-01-01',kind:'fix',score:1},
    {date:firstSeen,kind:'read',score:0},
    {date:firstSeen,kind:'talk',score:null}
  ];
  const data={start:'2026-01-01',history};
  expect(activeDates(data)).toEqual([firstSeen]);
  const plan=schedule(data,{dailyMinutes:5},today);
  expect(plan).toMatchObject({week:0,activeDays:1,resume:'talk',tasks:['talk'],accuracy:.5,assessed:2});
  expect(schedule(data,{},addDays(firstSeen,1)).resume).toBeNull();
  expect(schedule({...data,activeDates:[]},{},today)).toMatchObject({week:0,activeDays:0,resume:null});
  const activeDates84=Array.from({length:84},(_,i)=>addDays(today,-2*i));
  expect(schedule({activeDates:activeDates84},{},today)).toMatchObject({week:12,activeDays:84});
  expect(schedule({start:'2021-01-01'},{},today).week).toBe(0);
});

it('does not silently substitute an audio test or repeat a completed block',()=>{
  const plan=schedule({activeDates:[firstSeen],history:[{date:firstSeen,kind:'sound'}]},{dailyMinutes:30},today,true);
  expect(plan.tasks).not.toContain('sound');
  expect(plan.tasks).not.toContain('listen');
  const data={history:[{date:today,kind:'read',task:'listen',score:null}],activeDates:[today]};
  expect(schedule(data,{dailyMinutes:30},today).tasks).not.toContain('listen');
  expect(schedule(data,{},today).accuracy).toBeNull();
});
