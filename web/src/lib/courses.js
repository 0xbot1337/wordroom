// Future languages have a menu, first words and «В разработке» pages (/c/<id>, views/languages). No progress until enabled.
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
.map(c=>readyForLaunch(c,approved[c.id])?c:{...c,home:undefined,soon:true});
export const activeCourses=courses.filter(c=>c.home);
export const soonCourses=courses.filter(c=>c.soon);
export const coursePath=(id,section)=>'/c/'+id+(section&&section!=='home'?'/'+section:'');
export const germanSections=[
 ['home','Сегодня','today'],['learn','Занятие дня','learn'],['practice','Упражнения','practice'],
 ['read','Чтение','reading'],['listen','Аудирование','listening'],['dictionary','Словарь','library'],
 ['phrases','Выражения','collocations'],['grammar','Грамматика','grammar'],['dialog','Диалоги','speaking'],
 ['coach','Мои ошибки','coach'],['prepositions','Предлоги','prepositions'],['verbs','Глаголы с приставками','phrasal'],
 ['images','С картинок','images'],['map','Карта слов','map'],['exams','Экзамены','exams'],['history','История языка','history'],
 ['themes','Темы','themes'],['writing','Письмо','writing'],['near','Похожие слова','confusing'],
 ['test','Тест уровня','placement'],['stats','Статистика','stats']
];
export const germanPath=id=>id==='home'?'/de':'/de/'+id;
/** Pages both courses use: they keep the menu of the course that is on. */
export const SHARED_PATHS=['/study','/guide','/settings','/settings/look','/settings/offline','/account','/plus','/groups','/sources','/admin'];
/** The course of the page: 'en', 'de' or a course that is being made. */
export function courseOf(route,settings){
 const own=/^\/c\/([a-z]{2})(?:\/|$)/.exec(route.path)?.[1];
 if(own)return soonCourses.some(c=>c.id===own)?own:'en';
 if(isGerman(route,settings))return 'de';
 return SHARED_PATHS.includes(route.path)&&soonCourses.some(c=>c.id===settings.course)?settings.course:'en';
}
export function isGerman(route,settings){
 if(route.path==='/folders')return route.query?.course==='de';
 if(route.path==='/de'||route.path.startsWith('/de/'))return true;
 return settings.course==='de'&&SHARED_PATHS.includes(route.path);
}
