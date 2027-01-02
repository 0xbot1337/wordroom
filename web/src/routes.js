// Route table. Every view is code-split (ARCHITECTURE.md §9): `load` returns a module whose
// default export is the view component. The view receives { params, query, route }.
//
// meta.session — study session route: the rail / tab bar / focus panel stay (v3); the shell shows
// the optional «Фокус-режим» button. Views that run a session on another route (listening run,
// placement test run) call useSessionMode(true) from lib/router.js.
// meta.bare    — no chrome at all (first-run onboarding calls useBareMode instead).
// meta.wide    — the page wants the full width (map); the shell drops the 960 px limit.
// meta.hideBack — no Telegram Back button on this route.
// v2           — the page in the style «Wordroom 2.0» (say/), when it has one of its own; see loaderOf.

import { loadV2, styleV2 } from './say/state.js';

const Today = () => import('./views/today/Today.jsx');
const Learn = () => import('./views/learn/Learn.jsx');
const Practice = () => import('./views/practice/Practice.jsx');
const PracticeRun = () => import('./views/practice/PracticeRun.jsx');
const Listening = () => import('./views/listening/Listening.jsx');
import {germanSections,germanPath} from './lib/courses.js';
const Library = () => import('./views/library/Library.jsx');
const Word = () => import('./views/word/Word.jsx');
const WordMap = () => import('./views/map/Map.jsx');
const Phrasal = () => import('./views/phrasal/Phrasal.jsx');
const Images = () => import('./views/images/Images.jsx');
const Placement = () => import('./views/placement/Placement.jsx');
const Onboarding = () => import('./views/onboarding/Onboarding.jsx');
const Account = () => import('./views/account/Account.jsx');
const Settings = () => import('./views/settings/Settings.jsx');
const OfflineSettings = () => import('./views/settings/OfflineSettings.jsx');
const Sources = () => import('./views/sources/Sources.jsx');
const Stats = () => import('./views/stats/Stats.jsx');
const Collocations = () => import('./views/collocations/Collocations.jsx');
const Grammar = () => import('./views/grammar/Grammar.jsx');
const GrammarLesson = () => import('./views/grammar/GrammarLesson.jsx');
const GrammarPractice = () => import('./views/grammar/GrammarPractice.jsx');
const Speaking = () => import('./views/speaking/Speaking.jsx');
const SpeakingTopic = () => import('./views/speaking/SpeakingTopic.jsx');
const Guide = () => import('./views/guide/Guide.jsx');
const NotFound = () => import('./views/NotFound.jsx');

export const PRACTICE_MODES = ['cards', 'quiz', 'spelling', 'sentences', 'mix'];
export const LIBRARY_LISTS = ['favorites', 'difficult', 'mine'];

/** Order matters: the first match wins; the catch-all stays last. */
export const routes = [
  ...germanSections.map(([id,title])=>({path:germanPath(id),name:id==='home'?'german':'de-'+id,title,load:()=>import('./views/german/German.jsx')})),
  { path:'/c/:lang', name:'language', title:'Новый язык', load:()=>import('./views/languages/Language.jsx') },
  { path:'/c/:lang/:section', name:'language-section', title:'Новый язык', load:()=>import('./views/languages/Language.jsx') },
  { path:'/history', name:'history', title:'История языка', load:()=>import('./views/history/History.jsx') },
  { path:'/history/:chapter', name:'history-chapter', title:'История языка', load:()=>import('./views/history/History.jsx') },
  { path:'/adult', name:'adult', title:'Раздел 18+', load:()=>import('./views/adult/Adult.jsx') },
  { path:'/reading', name:'reading', title:'Чтение', load:()=>import('./views/reading/Reading.jsx') },
  { path:'/admin', name:'admin', title:'Управление', load:()=>import('./views/admin/Admin.jsx') },
  { path: '/', name: 'today', title: 'Сегодня', load: Today, v2: () => loadV2().then(() => import('./say/Dashboard.jsx')), meta: { hideBack: true } },
  { path: '/plan', name: 'plan', title: 'Подробный план', load: Today },
  { path: '/learn', name: 'learn', title: 'Занятие дня', load: Learn, meta: { session: true } },
  { path: '/review', name: 'review', title: 'Повторение', load: Learn, meta: { session: true } },
  { path: '/study', name: 'study', title: 'Учиться', load: () => import('./views/study/Study.jsx') },
  { path: '/themes', name: 'themes', title: 'Занятия по темам', load: () => import('./views/themes/Themes.jsx') },
  { path: '/themes/:id', name: 'theme', title: 'Занятие по теме', load: () => import('./views/themes/Theme.jsx') },
  { path: '/writing', name: 'writing', title: 'Письмо', load: () => import('./views/writing/Writing.jsx') },
  { path: '/dialogs', name: 'dialogs', title: 'Свободный диалог', load: () => import('./views/dialogs/Dialogs.jsx') },
  { path: '/shadow', name: 'shadow', title: 'Повтор за диктором', load: () => import('./views/shadow/Shadow.jsx') },
  { path: '/confusing', name: 'confusing', title: 'Похожие слова', load: () => import('./views/confusing/Confusing.jsx') },
  { path: '/weak', name: 'weak', title: 'Слабые места', load: () => import('./views/weak/Weak.jsx') },
  { path: '/quick', name: 'quick', title: 'Три минуты', load: () => import('./views/quick/Quick.jsx') },
  { path: '/report', name: 'report', title: 'Отчёт за неделю', load: () => import('./views/report/Report.jsx') },
  { path: '/practice', name: 'practice', title: 'Упражнения', load: Practice },
  {
    path: `/practice/:mode(${PRACTICE_MODES.join('|')})`,
    name: 'practice-run',
    title: 'Упражнение',
    load: PracticeRun,
    meta: { session: true },
  },
  { path: '/listening', name: 'listening', title: 'Аудирование', load: Listening },
  { path:'/folders', name:'folders', title:'Подборки', load:()=>import('./community/Folders.jsx') },
  { path: '/library', name: 'library', title: 'Словарь', load: Library },
  { path: `/library/:list(${LIBRARY_LISTS.join('|')})`, name: 'library-list', title: 'Словарь', load: Library },
  { path: '/word/:id', name: 'word', title: 'Слово', load: Word },
  { path: '/map', name: 'map', title: 'Карта слов', load: WordMap, meta: { wide: true } },
  { path: '/map/:id', name: 'map-word', title: 'Карта слов', load: WordMap, meta: { wide: true } },
  { path: '/phrasal', name: 'phrasal', title: 'Фразовые глаголы', load: Phrasal },
  { path: '/phrasal/:group', name: 'phrasal-group', title: 'Фразовые глаголы', load: Phrasal },
  { path: '/images', name: 'images', title: 'С картинок', load: Images },
  { path: '/images/:deck', name: 'images-deck', title: 'С картинок', load: Images },
  { path: '/placement', name: 'placement', title: 'Тест уровня', load: Placement },
  { path: '/collocations', name: 'collocations', title: 'Коллокации', load: Collocations },
  { path: '/collocations/:group', name: 'collocations-group', title: 'Коллокации', load: Collocations },
  { path: '/prepositions', name: 'prepositions', title: 'Слова с предлогами', load: () => import('./views/prepositions/Prepositions.jsx') },
  { path: '/grammar', name: 'grammar', title: 'Грамматика', load: Grammar },
  { path: '/grammar/route', name: 'grammar-route', title: 'Маршрут по грамматике', load: () => import('./views/grammar/GrammarRoute.jsx') },
  { path: '/grammar/route/go', name: 'grammar-step', title: 'Шаг маршрута', load: () => import('./views/grammar/RouteSession.jsx') },
  { path: '/grammar/:id/practice', name: 'grammar-practice', title: 'Практика', load: GrammarPractice },
  { path: '/grammar/:id', name: 'grammar-lesson', title: 'Грамматика', load: GrammarLesson },
  { path: '/speaking', name: 'speaking', title: 'Разговор', load: Speaking },
  { path: '/speaking/:id', name: 'speaking-topic', title: 'Разговор', load: SpeakingTopic },
  { path: '/exams', name: 'exams', title: 'Экзамены', load: () => import('./views/exams/Exams.jsx') },
  { path: '/exams/:exam', name: 'exam', title: 'Экзамен', load: () => import('./views/exams/Exam.jsx') },
  { path: '/exams/:exam/notebook', name: 'exam-notebook', title: 'Тетрадь ошибок', load: () => import('./views/exams/Notebook.jsx') },
  { path: '/exams/:exam/plan', name: 'exam-plan', title: 'План подготовки', load: () => import('./views/exams/prep/Plan.jsx') },
  { path: '/exams/:exam/map', name: 'exam-map', title: 'Карта готовности', load: () => import('./views/exams/prep/Map.jsx') },
  { path: '/exams/:exam/errors', name: 'exam-errors', title: 'Мои ошибки', load: () => import('./views/exams/prep/Errors.jsx') },
  { path: '/exams/:exam/train', name: 'exam-train', title: 'Тренировка', load: () => import('./views/exams/prep/Train.jsx') },
  { path: '/exams/:exam/words', name: 'exam-words', title: 'Слова экзамена', load: () => import('./views/exams/prep/Words.jsx') },
  { path: '/exams/:exam/tries', name: 'exam-tries', title: 'Мои варианты', load: () => import('./views/exams/prep/Tries.jsx') },
  { path: '/exams/:exam/test/:test', name: 'exam-test', title: 'Пробный тест', load: () => import('./views/exams/ExamTest.jsx') },
  { path: '/exams/:exam/:topic', name: 'exam-topic', title: 'Задание экзамена', load: () => import('./views/exams/ExamTopic.jsx') },
  { path: '/groups', name: 'groups', title: 'Группы', load: () => import('./views/groups/Groups.jsx') },
  { path: '/partner', name: 'partner', title: 'Репетиторам', load: () => import('./views/partner/Partner.jsx') },
  { path: '/plus', name: 'plus', title: 'Подписка', load: () => import('./views/plus/Plus.jsx'), v2: () => loadV2().then(() => import('./say/Subscription.jsx')) },
  { path: '/path', name: 'path', title: 'Мой маршрут', load: () => import('./views/path/Path.jsx') },
  { path: '/coach', name: 'coach', title: 'Мои ошибки', load: () => import('./views/Coach.jsx') },
  { path: '/guide', name: 'guide', title: 'Гайд', load: Guide },
  { path: '/onboarding', name: 'onboarding', title: 'Знакомство', load: Onboarding, meta: { hideBack: true } },
  { path: '/account', name: 'account', title: 'Профиль', load: Account },
  { path: '/reset', name: 'reset', title: 'Новый пароль', load: Account, meta: { hideBack: true } },
  { path: '/verify', name: 'verify', title: 'Подтверждение почты', load: Account, meta: { hideBack: true } },
  { path: '/settings', name: 'settings', title: 'Настройки', load: Settings },
  { path: '/settings/look', name: 'look', title: 'Оформление', load: () => import('./views/settings/Look.jsx') },
  { path: '/settings/offline', name: 'settings-offline', title: 'Офлайн-режим', load: OfflineSettings },
  { path: '/sources', name: 'sources', title: 'Источники', load: Sources },
  { path: '/stats', name: 'stats', title: 'Статистика', load: Stats },
  { path: '/:rest(.*)', name: 'not-found', title: 'Страница не найдена', load: NotFound },
];

/** The module of a route in the look that is on now. */
export const loaderOf = (def) => (def.v2 && styleV2.value ? def.v2 : def.load);

/** Warms the code-split chunk of a route (e.g. on hover over a nav link). */
export function preloadRoute(name) {
  const def = routes.find((r) => r.name === name);
  return def && loaderOf(def)().catch(() => null);
}
