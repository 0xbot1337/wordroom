import {useState} from 'preact/hooks';
import {Languages,ChevronDown,Check} from 'lucide-preact';
import {settings,updateSettings} from '../lib/store.js';
import {route,navigate} from '../lib/router.js';
import {activeCourses,courses,courseOf,coursePath,soonCourses} from '../lib/courses.js';
import {Dialog} from '../components/Dialog.jsx';

export function CourseSwitch({small=false}){
 const [open,show]=useState(false);
 const now=courseOf(route.value,settings.value),current=courses.find(c=>c.id===now);
 const go=c=>{show(false);updateSettings({course:c.id});navigate(c.home??coursePath(c.id));};
 return <>
 <button type="button" class="lang-switch" data-nav="course" aria-label={'Язык курса · '+current.title} onClick={()=>show(true)}>
 <Languages size={18}/>{small?current.id.toUpperCase():current.title}{!small&&<ChevronDown size={16}/>}</button>
 {open&&<Dialog open title="Язык обучения" onClose={()=>show(false)} size="s">
 <p>У каждого курса свой уровень, словарь и график повторений.</p>
 {activeCourses.map(c=><button key={c.id} class="comm-course" aria-pressed={current===c} onClick={()=>go(c)}><b>{c.title}</b><span lang={c.id}>{c.native}</span>{current===c&&<Check size={18}/>}</button>)}
 <h3>В разработке</h3>
 <p class="muted">Первые слова и фразы уже есть, остальное заполняется.</p>
 {soonCourses.map(c=><button key={c.id} class="comm-course" aria-pressed={current===c} onClick={()=>go(c)}><b>{c.title}</b><bdi lang={c.id}>{c.native}</bdi>{current===c&&<Check size={18}/>}</button>)}
 </Dialog>}</>
}
