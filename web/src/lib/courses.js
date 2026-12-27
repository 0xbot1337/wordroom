// Future languages only have metadata. No route, data fetch or progress until enabled.
// Home routes are activated only after an independent course check.
export const courseChecks=['dictionary','morphology','search','direction','voice','review'];
export function readyForLaunch(c,results){
  return !!c.home && results?.locale===c.locale && results.direction===c.dir &&
    courseChecks.every(key=>key==='direction'||results[key]===true);
}
const approved = {
  en:{locale:'en-GB',direction:'ltr',dictionary:true,morphology:true,search:true,voice:true,review:true},
  de:{locale:'de-DE',direction:'ltr',dictionary:true,morphology:true,search:true,voice:true,review:true},
};
export const courses = [
 ['en','Английский','English','en-GB','/'],
 ['de','Немецкий','Deutsch','de-DE','/de'],
 ['fr','Французский','Français','fr-FR'],
 ['it','Итальянский','Italiano','it-IT'],
 ['es','Испанский','Español','es-ES'],
 ['pl','Польский','Polski','pl-PL'],
 ['he','Иврит','עברית','he-IL'],
 ['zh','Китайский','中文','zh-CN'],
 ['ja','Японский','日本語','ja-JP'],
 ['ko','Корейский','한국어','ko-KR'],
 ['pt','Португальский','Português','pt-PT'],
 ['ar','Арабский','العربية','ar-SA'],
 ['tr','Турецкий','Türkçe','tr-TR']
].map(([id,title,native,locale,home])=>({id,title,native,locale,home,dir:['he','ar'].includes(id)?'rtl':'ltr'}))
.map(c=>readyForLaunch(c,approved[c.id])?c:{...c,home:undefined});
export const activeCourses=courses.filter(c=>c.home);
export const germanSections=[
 ['home','Сегодня','today'],['learn','Занятие дня','learn'],['practice','Упражнения','practice'],
 ['read','Чтение','reading'],['listen','Аудирование','listening'],['dictionary','Словарь','library'],
 ['phrases','Выражения','collocations'],['grammar','Грамматика','grammar'],['dialog','Диалоги','speaking'],
 ['test','Тест уровня','placement'],['stats','Статистика','stats']
];
export const germanPath=id=>id==='home'?'/de':'/de/'+id;
/** Pages both courses use: they keep the menu of the course that is on. */
export const SHARED_PATHS=['/study','/guide','/settings','/settings/look','/settings/offline','/account','/plus','/sources','/admin'];
export function isGerman(route,settings){
 if(route.path==='/folders')return route.query?.course==='de';
 if(route.path==='/de'||route.path.startsWith('/de/'))return true;
 return settings.course==='de'&&SHARED_PATHS.includes(route.path);
}
