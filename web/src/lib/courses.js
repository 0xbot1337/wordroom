// Future languages only have metadata. No route, data fetch or progress until enabled.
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
].map(([id,title,native,locale,home])=>({id,title,native,locale,home,dir:['he','ar'].includes(id)?'rtl':'ltr'}));
export const activeCourses=courses.filter(c=>c.home);
export const germanSections=[
 ['home','Сегодня','today'],['learn','Занятие дня','learn'],['practice','Упражнения','practice'],
 ['read','Чтение','reading'],['listen','Аудирование','listening'],['dictionary','Словарь','library'],
 ['phrases','Выражения','collocations'],['grammar','Грамматика','grammar'],['dialog','Диалоги','speaking'],
 ['test','Тест уровня','placement'],['stats','Статистика','stats']
];
export const germanPath=id=>id==='home'?'/de':'/de/'+id;
export function isGerman(route,settings){
 if(route.path==='/folders')return route.query?.course==='de';
 if(route.path==='/de'||route.path.startsWith('/de/'))return true;
 return settings.course==='de'&&['/guide','/settings','/account','/sources','/admin'].includes(route.path);
}
