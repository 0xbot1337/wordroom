import {it,expect} from 'vitest';
import {activeCourses,courses,courseChecks,readyForLaunch} from './courses.js';
it('requires explicit course checks and the correct script direction',()=>{
  expect(activeCourses.map(c=>c.id)).toEqual(['en','de']);
  const c={...courses.find(c=>c.id==='he'),home:'/he'};
  const valid={locale:c.locale,direction:'rtl',dictionary:true,search:true,morphology:true,voice:true,review:true};
  expect(readyForLaunch(c,valid)).toBe(true);
  for(const key of courseChecks)expect(readyForLaunch(c,{...valid,[key]:false})).toBe(false);
  expect(readyForLaunch(c,{...valid,direction:'ltr'})).toBe(false);
  expect(courses.filter(c=>c.home)).toEqual(activeCourses);
});