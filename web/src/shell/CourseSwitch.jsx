import {useState} from 'preact/hooks';
import {Languages,ChevronDown,Check} from 'lucide-preact';
import {settings,updateSettings} from '../lib/store.js';
import {route,navigate} from '../lib/router.js';
import {activeCourses,isGerman} from '../lib/courses.js';
import {Dialog} from '../components/Dialog.jsx';

export function CourseSwitch({small=false}){
 const [open,show]=useState(false);
 const current=activeCourses.find(c=>c.id===(isGerman(route.value,settings.value)?'de':'en'));
 return <>
 <button type="button" class="lang-switch" data-nav="course" aria-label={'Язык курса · '+current.title} onClick={()=>show(true)}>
 <Languages size={18}/>{small?current.id.toUpperCase():current.title}{!small&&<ChevronDown size={16}/>}</button>
 {open&&<Dialog open title="Язык обучения" onClose={()=>show(false)} size="s">
 <p>У каждого курса свой уровень, словарь и график повторений.</p>
 {activeCourses.map(c=><button key={c.id} class="comm-course" aria-pressed={current===c} onClick={()=>{
  show(false);updateSettings({course:c.id});navigate(c.home);
 }}><b>{c.title}</b><span lang={c.id}>{c.native}</span>{current===c&&<Check size={18}/>}</button>)}
 </Dialog>}</>
}
