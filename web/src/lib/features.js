// Everything the site can do, in one list: the guide prints it, the search finds in it, and «Показать, где это»
// walks the menu to it. `hub` and `section` are ids of shell/nav.js; `path` is the page when it is not the
// section's own; `target` is a CSS selector of the thing itself on that page; `keys` are other words people search by.
import { route, navigate } from './router.js';
import { headerV2, hubsAtHome, styleV2 } from '../say/state.js';
import { startTour } from '../views/guide/tour.js';

export const FEATURES = [
  // ---------------------------------------------------------------- Сегодня
  { id: 'lesson', hub: 'today', title: 'Занятие дня', target: '.today-plan', keys: 'урок план начать учить слова каждый день', text: 'Сначала повторение, потом новые слова. Занятие можно прервать и продолжить с того же места.' },
  { id: 'lesson-size', hub: 'today', title: 'Сколько слов в занятии', target: '[data-feature="lesson-size"]', fallback: '.today-plan', keys: 'время минуты количество новых повторений лимит больше меньше', text: 'Кнопки «−» и «+» задают, сколько новых слов и повторений будет в день. Число можно и напечатать.' },
  { id: 'lesson-listening', hub: 'today', title: 'Убрать аудирование из занятия', target: '[data-feature="lesson-listening"]', fallback: '.today-plan', keys: 'задания на слух звук отключить выключить аудио диктант без наушников', text: 'Выключи «Задания на слух», и в занятии останутся выбор, ввод слова и предложения. Сами слова по-прежнему можно послушать.' },
  { id: 'lesson-content', hub: 'today', title: 'Что учить нового', target: '.today-pick__what', fallback: '.today-plan', keys: 'фразовые глаголы коллокации картинки свои слова состав занятия', text: 'Выбери, откуда брать новое: слова, фразовые глаголы, коллокации, свои слова или картинки.' },
  { id: 'review-only', hub: 'today', title: 'Только повторение', path: '/', target: '.today-plan__actions', keys: 'повторить без новых слов', text: 'Когда есть что повторить, рядом с кнопкой занятия появляется повторение без новых слов.' },
  { id: 'level', hub: 'today', title: 'Сменить уровень', target: '[data-feature="today-level"]', keys: 'a1 a2 b1 b2 c1 c2 сложнее легче', text: 'Новые слова берутся из выбранного уровня. Поменять его можно в любой момент, прогресс останется.' },
  { id: 'streak', hub: 'today', title: 'Серия дней', target: '.today-streak', keys: 'дни подряд огонь засчитан', text: 'День засчитывается, когда занятие закончено или сделано десять повторений.' },
  { id: 'route', hub: 'today', title: 'План на день по навыкам', target: '.route-card', keys: 'маршрут цель время минуты сегодня что делать', text: 'Сайт делит твоё время между словами, грамматикой, чтением, слухом и речью. Цель и минуты меняются прямо в карточке.' },
  { id: 'quick', hub: 'today', title: 'Есть только 3 минуты', target: '.route-card__actions', keys: 'быстро коротко мало времени', text: 'Одно короткое занятие: несколько слов к повторению или пять заданий на твоё слабое место.' },
  { id: 'path', hub: 'today', title: 'Практика по цели', path: '/path', keys: 'маршрут общение путешествия работа учеба цель', text: 'Короткие чтение, диалоги и письмо под твою цель. Можно включить их в занятие дня.' },
  // ---------------------------------------------------------------- Учиться
  { id: 'themes', hub: 'study', section: 'themes', title: 'Занятия по темам', keys: 'тема покупки поездка школа работа здоровье город', text: 'Одна ситуация на всё занятие: слова, правило, текст, диалог, разговор и письмо. Через три дня те же слова придут в новой ситуации.' },
  { id: 'practice', hub: 'study', section: 'practice', title: 'Упражнения со словами', target: '.practice__modes', keys: 'карточки тест выбор ответа написание предложения микс тренировка', text: 'Карточки, выбор ответа, написание, предложения или всё вперемешку. Для любого уровня и списка.' },
  { id: 'grammar-route', hub: 'study', section: 'grammar', title: 'Грамматика по шагам', path: '/grammar/route', keys: 'маршрут правила времена', text: 'Маршрут от A1 до C2 сам находит, с чего начать, и даёт по одному короткому шагу.' },
  { id: 'grammar', hub: 'study', section: 'grammar', title: 'Все уроки грамматики', keys: 'правила артикли времена упражнения темы', text: 'Уроки по темам с примерами и упражнениями. Можно выбрать уровень.' },
  { id: 'reading', hub: 'study', section: 'reading', title: 'Тексты с вопросами', target: '.reader-modes', keys: 'чтение рассказы книги статьи читать тексты понимание', text: 'Рассказы, письма, статьи и диалоги от A1 до C2. После текста вопросы с пояснениями и список слов, которые стоит выучить.' },
  { id: 'own-text', hub: 'study', section: 'reading', title: 'Свой текст', target: '.reader-modes', keys: 'вставить загрузить файл книга перевод слов epub pdf', text: 'Вставь текст или открой файл и нажимай на незнакомые слова, чтобы увидеть перевод и добавить их.' },
  { id: 'my-books', hub: 'study', section: 'reading', title: 'Мои книги: EPUB и PDF', target: '.reader-modes', keys: 'библиотека полка закладки цитаты главы обложка синхронизация', text: 'На вкладке «Свой текст» собери полку книг. Закладки, цитаты и место чтения видны на всех твоих устройствах.' },
  { id: 'book-prep', hub: 'study', section: 'reading', title: 'Подготовиться к книге', target: '.reader-modes', keys: 'частые слова книги сложность процент план', text: 'Сайт покажет, сколько слов книги уже знакомо, какие 50 выучить сначала и за сколько дней получится её прочесть.' },
  { id: 'text-size', hub: 'study', section: 'reading', title: 'Размер текста и интервал', target: '.shelf', fallback: '.reader-modes', keys: 'шрифт крупнее мельче строки читать', text: 'Открой любой текст и нажми «Размер текста». Настройка общая для всех текстов.' },
  { id: 'known-words', hub: 'study', section: 'reading', title: 'Сколько слов в тексте знакомо', target: '.shelf', fallback: '.reader-modes', keys: 'процент незнакомых сложность выбрать текст', text: 'На карточке каждого текста видно, какую часть слов ты, скорее всего, уже знаешь.' },
  { id: 'listening', hub: 'study', section: 'listening', title: 'Аудирование и диктант', keys: 'слух аудио звук', text: 'Слушай слова и фразы, выбирай или записывай услышанное.' },
  { id: 'speaking', hub: 'study', section: 'speaking', title: 'Темы для разговора', keys: 'говорить вопросы диалог устная речь', text: 'Вопросы, полезные фразы, диалоги и роли. Таймер подскажет, сколько говорить.' },
  { id: 'dialogs', hub: 'study', section: 'speaking', title: 'Свободный диалог', path: '/dialogs', keys: 'собеседование аэропорт гостиница звонок small talk ielts говорить', text: 'Отвечай своими словами, письменно или вслух. После каждой реплики видны частые ошибки и правила к ним.' },
  { id: 'shadow', hub: 'study', section: 'speaking', title: 'Повтор за диктором', path: '/shadow', keys: 'shadowing произношение запись голос интонация', text: 'Говори вместе с образцом, запиши себя и сравни темп.' },
  { id: 'writing', hub: 'study', section: 'writing', title: 'Письмо', keys: 'эссе сочинение письмо отзыв проверка текста ошибки', text: 'Задания от пяти предложений о себе до эссе. Ошибки разобраны по видам, к ним сразу есть упражнение.' },
  { id: 'rephrase', hub: 'study', section: 'writing', title: 'Сказать иначе', path: '/writing?tab=rephrase', keys: 'перефразировать синонимы very tired exhausted стиль', text: 'Одна мысль в разговорном, нейтральном и формальном варианте.' },
  { id: 'history', hub: 'study', section: 'history', title: 'История английского языка', keys: 'викинги норманны шекспир древнеанглийский', text: 'Короткие главы на английском с переводом каждого абзаца.' },
  { id: 'origins', hub: 'study', section: 'history', title: 'Откуда взялись слова', target: '[data-feature="origins"]', keys: 'этимология происхождение fun fact интересный факт', text: 'Истории слов вроде sandwich и robot. Они есть и на странице самого слова.' },
  { id: 'mistakes', hub: 'study', section: 'coach', title: 'Работа над ошибками', keys: 'слабые слова трудные мои тренировки память', text: 'Собраны слова и темы, где были ошибки. Два верных ответа подряд убирают слово из списка.' },
  { id: 'weak', hub: 'study', section: 'coach', title: 'Потренировать слабые места', path: '/weak', keys: 'ошибки пять минут артикли предлоги времена', text: 'Десять заданий на те виды ошибок, которые чаще всего встречались за месяц.' },
  // ---------------------------------------------------------------- Словарь
  { id: 'search-word', hub: 'words', section: 'library', title: 'Найти слово', target: '.lib-search', keys: 'поиск перевод словарь', text: 'Ищи по-английски или по-русски. Форма слова тоже найдётся: went приведёт к go.' },
  { id: 'filters', hub: 'words', section: 'library', title: 'Фильтры и сортировка', target: '.lib-tools__row', keys: 'уровень тема часть речи порядок перемешать', text: 'Отбери слова по уровню, теме, части речи и по тому, знаешь ли ты их.' },
  { id: 'only-new', hub: 'words', section: 'library', title: 'Только новые слова', target: '.lib-levels__chips', keys: 'не начатые не изученные фильтр', text: 'Показывает слова, которые ты ещё не начинал учить.' },
  { id: 'favorites', hub: 'words', section: 'library', title: 'Избранное и трудные слова', target: '.lib-nav', keys: 'звездочка сохраненные списки', text: 'Нажми звёздочку у слова, и оно попадёт в «Избранное». Трудные собираются сами по ошибкам.' },
  { id: 'own-words', hub: 'words', section: 'library', title: 'Добавить своё слово', path: '/library/mine', target: '.page-head__actions', keys: 'мои слова новое создать', text: 'Слово с твоим переводом будет учиться вместе с остальными.' },
  { id: 'export', hub: 'words', section: 'library', title: 'Экспорт и импорт слов', target: '.page-head__actions', keys: 'файл anki csv резервная копия выгрузить', text: 'Слова и прогресс можно сохранить в файл и загрузить обратно.' },
  { id: 'anki', hub: 'words', section: 'library', title: 'Выгрузить в Anki', target: '.page-head__actions', keys: 'apkg колода карточки экспорт анки', text: 'Готовая колода или текст для вставки, в «Экспорт и импорт».' },
  { id: 'word-page', hub: 'words', section: 'library', title: 'Страница слова', target: '.lib-row', keys: 'примеры озвучка произношение транскрипция синонимы заметки значения', text: 'Нажми на любое слово: примеры, звук, формы, похожие слова, твои заметки и кнопка «Учить это слово».' },
  { id: 'folders', hub: 'words', section: 'folders', title: 'Подборки', keys: 'папки списки друзья поделиться темы', text: 'Собери свой список слов, поделись ссылкой или возьми чужой.' },
  { id: 'confusing', hub: 'words', section: 'confusing', title: 'Похожие слова', keys: 'разница borrow lend say tell do make look see watch', text: 'Группы слов, которые по-русски звучат одинаково: в чём разница и какое подходит к предложению.' },
  { id: 'collocations', hub: 'words', section: 'collocations', title: 'Коллокации', keys: 'сочетания слов вместе make do heavy rain', text: 'Слова, которые принято ставить вместе: make a decision, heavy rain.' },
  { id: 'prepositions', hub: 'words', section: 'prepositions', title: 'Слова с предлогами', keys: 'предлог good at depend on interested in', text: 'Какой предлог идёт после слова и как он меняет смысл: good at, good for, good with.' },
  { id: 'phrasal', hub: 'words', section: 'phrasal', title: 'Фразовые глаголы', keys: 'give up look after частица', text: 'Группы по глаголу и по частице, с примерами и упражнениями.' },
  { id: 'images', hub: 'words', section: 'images', title: 'Слова по картинкам', keys: 'иллюстрации фото визуально', text: 'Картинка и слово связываются напрямую, без перевода.' },
  { id: 'map', hub: 'words', section: 'map', title: 'Карта слов', keys: 'связи синонимы антонимы граф созвездия', text: 'Близкие слова стоят рядом. Выбери слово, чтобы увидеть его связи.' },
  // ---------------------------------------------------------------- Экзамены
  { id: 'ct', hub: 'exams', title: 'ЦТ и ЦЭ', path: '/exams/ct', keys: 'централизованное тестирование экзамен вариант беларусь', text: 'Разбор каждого задания и полные варианты: строгий режим как на экзамене или свободный, бланк ответов, отметки и возврат к начатому варианту.' },
  { id: 'ct-plan', hub: 'exams', title: 'План подготовки', path: '/exams/ct/plan', keys: 'расписание дата экзамена календарь цель балл диагностика', text: 'План до даты экзамена по твоим ответам. Дни можно переносить, а пропущенное не копится. Экзамен и обычное занятие делят одно время.' },
  { id: 'ct-map', hub: 'exams', title: 'Карта готовности', path: '/exams/ct/map', keys: 'прогноз балл навыки слабые темы статистика', text: 'Что уже держится, где слабо и чего пока не видно. Прогноз даётся диапазоном, а не одним числом.' },
  { id: 'ct-train', hub: 'exams', title: 'Только слабые темы', path: '/exams/ct/train', keys: 'тренировка повторение диагностика', text: 'Задания на то, что получается хуже всего, и повторение ошибок в новых предложениях.' },
  { id: 'ct-words', hub: 'exams', title: 'Слова экзамена', path: '/exams/ct/words', keys: 'лексика фразовые глаголы сочетания предлоги', text: 'Слова и выражения, которые чаще всего встречаются в заданиях. Учатся в тех же карточках.' },
  { id: 'ielts', hub: 'exams', title: 'IELTS', path: '/exams/ielts', keys: 'айлтс speaking writing reading listening диаграммы эссе', text: 'Все части экзамена: устная с ответами на разные баллы, диаграммы, эссе, чтение и аудирование.' },
  { id: 'exam-notebook', hub: 'exams', title: 'Мои ошибки и варианты', path: '/exams/ct/errors', keys: 'тетрадь ошибок попытки сравнение пробные тесты экзамен', text: 'Ошибки по правилам, заданиям и важности. Правило считается исправленным после новых предложений, а не после того же ответа.' },
  { id: 'exam-list', hub: 'exams', title: 'Другие экзамены', keys: 'олимпиада выпускной toefl oge ege', text: 'Выбери экзамен, и шаг подготовки появится на странице «Сегодня».' },
  // ---------------------------------------------------------------- Профиль
  { id: 'account', hub: 'profile', section: 'account', title: 'Вход и синхронизация', keys: 'аккаунт регистрация почта google telegram телефон компьютер облако', text: 'С аккаунтом прогресс одинаковый на всех устройствах. Учиться можно и без него.' },
  { id: 'my-words', hub: 'profile', section: 'account', title: 'Мои слова', path: '/account?tab=words', keys: 'списки выученные начатые', text: 'Недавно начатые, выученные, трудные, избранные и свои слова.' },
  { id: 'password', hub: 'profile', section: 'settings', title: 'Вход, пароль и удаление аккаунта', path: '/account?tab=settings', keys: 'сменить пароль почта выйти удалить', text: 'Имя, почта, пароль, Google, Telegram, выход и удаление аккаунта.' },
  { id: 'telegram', hub: 'profile', section: 'settings', title: 'Напоминания в Telegram', path: '/account?tab=settings', keys: 'бот слово дня уведомления', text: 'Бот присылает слово дня и напоминает о занятии. Включается в настройках аккаунта.' },
  { id: 'stats', hub: 'profile', section: 'stats', title: 'Статистика', keys: 'прогресс график точность сколько слов выучено', text: 'Повторения по дням, точность ответов, слова по уровням и последние 12 недель.' },
  { id: 'report', hub: 'profile', section: 'stats', title: 'Отчёт за неделю', path: '/report', keys: 'итоги недели результат эффективность', text: 'Время по навыкам, что стало лучше и одно главное дело на следующую неделю.' },
  { id: 'month-results', hub: 'profile', section: 'stats', title: 'Итоги месяца', target: '[data-feature="month-results"]', keys: 'отчет за месяц сравнение прошлый', text: 'Повторения, новые слова, время и лучшие дни месяца. 1-го числа итоги приходят в Telegram или на почту.' },
  { id: 'habits', hub: 'profile', section: 'stats', title: 'Когда ты занимаешься', target: '[data-feature="habits"]', keys: 'часы время дня день недели привычки', text: 'Графики по часам и дням недели, рекорд за день и среднее время на ответ.' },
  { id: 'visits', hub: 'profile', section: 'stats', title: 'Устройства и посещения', target: '[data-feature="visits"]', keys: 'ip айпи устройство браузер вход история', text: 'С каких устройств и когда открывали твой аккаунт, с IP-адресами.' },
  { id: 'forecast', hub: 'profile', section: 'stats', title: 'Повторения на неделю вперёд', target: '[data-feature="forecast"]', keys: 'прогноз сколько завтра', text: 'Сколько слов вернётся на повторение в каждый из ближайших семи дней.' },
  { id: 'settings-lesson', hub: 'profile', section: 'settings', title: 'Слова и повторения в день', target: '[data-feature="new-words"]', keys: 'настройка количество лимит время минуты', text: 'Те же числа, что и на странице «Сегодня»: сколько нового и сколько повторений.' },
  { id: 'cards', hub: 'profile', section: 'settings', title: 'Карточки и запоминание', target: '[data-feature="cards"]', keys: 'направление русский английский надежность интервалы', text: 'В какую сторону показывать карточки и насколько крепко помнить слова.' },
  { id: 'voice', hub: 'profile', section: 'settings', title: 'Голос и скорость речи', target: '[data-feature="voice"]', keys: 'озвучка звук произношение медленнее', text: 'Выбери голос, скорость и нужно ли озвучивать слово само.' },
  { id: 'translations', hub: 'profile', section: 'settings', title: 'Скрывать или показывать перевод', target: '[data-feature="translations"]', keys: 'размытый подсказки русский три языка немецкий', text: 'По умолчанию перевод скрыт, чтобы сначала вспомнить самому. Здесь это можно отключить.' },
  { id: 'immersion', hub: 'profile', section: 'settings', title: 'Подписи на изучаемом языке', target: '[data-feature="immersion"]', keys: 'погружение интерфейс английский немецкий язык сайта меню', text: 'Меню и кнопки на английском или немецком: сразу, частично или постепенно, по мере роста словаря.' },
  { id: 'recall-first', hub: 'profile', section: 'settings', title: 'Сначала вспомнить самому', target: '[data-feature="translations"]', keys: 'скрыть перевод по умолчанию варианты определение', text: 'Варианты и значения в упражнениях открываются только по нажатию.' },
  { id: 'hide-sentence', hub: 'profile', section: 'settings', title: 'Скрывать текст предложения', target: '[data-feature="translations"]', keys: 'пропуск clozemaster вспомнить фразу целиком', text: 'В заданиях с пропуском сначала вспоминаешь всю фразу по переводу, потом открываешь её.' },
  { id: 'adult', hub: 'profile', section: 'settings', title: 'Режим 18+', target: '[data-feature="adult"]', keys: 'мат ругательства взрослые слова сленг', text: 'Раздел о грубой лексике: значение, сила и чем заменить. Нужно подтвердить возраст.' },
  { id: 'reminders', hub: 'profile', section: 'settings', title: 'Режим погружения', path: '/account?tab=settings', keys: 'напоминания частота выходные тишина почта telegram уведомления', text: 'Как часто напоминать о занятиях, в какие дни и куда писать. Доступно после входа.' },
  { id: 'offline', hub: 'profile', section: 'settings', title: 'Учить без интернета', path: '/settings/offline', keys: 'офлайн скачать загрузить уровни', text: 'Скачай уровни и озвучку, и занятие откроется без связи.' },
  { id: 'data', hub: 'profile', section: 'settings', title: 'Резервная копия и сброс', target: '[data-feature="data"]', keys: 'сохранить файл начать заново удалить прогресс', text: 'Сохрани прогресс в файл, верни его из файла или начни с нуля.' },
  { id: 'look', hub: 'profile', section: 'look', title: 'Готовые варианты оформления', target: '[data-feature="look-presets"]', keys: 'дизайн тема премиум стиль внешний вид красиво wordroom 2.0 новый', text: 'Двенадцать готовых сочетаний стиля, цвета и меню. Среди них «Wordroom 2.0» со своей главной страницей и «Старое оформление» с длинным меню.' },
  { id: 'look-theme', hub: 'profile', section: 'look', title: 'Тёмная и светлая тема', target: '[data-feature="look-theme"]', keys: 'ночь день черный белый', text: 'Светлая, тёмная или как в системе. Работает с любым стилем.' },
  { id: 'look-color', hub: 'profile', section: 'look', title: 'Цвет сайта', target: '[data-feature="look-color"]', keys: 'палитра синий зеленый розовый фиолетовый', text: 'Девять цветов, каждый подходит к любому стилю.' },
  { id: 'look-layout', hub: 'profile', section: 'look', title: 'Где стоит меню', target: '[data-feature="look-layout"]', keys: 'раскладка старое оформление расположение сбоку сверху снизу док', text: 'Сбоку, узкой полосой, сверху, плавающим доком снизу, старым длинным списком или шапкой с таймером и музыкой.' },
  { id: 'look-size', hub: 'profile', section: 'look', title: 'Размер текста и анимация', target: '[data-feature="look-size"]', keys: 'шрифт крупнее мельче ширина движение', text: 'Крупнее или мельче, шире или уже, с движением или без.' },
  { id: 'placement', hub: 'profile', section: 'placement', title: 'Тест уровня', keys: 'проверить узнать уровень словарный запас', text: 'За несколько минут покажет уровень и примерный размер словаря.' },
  { id: 'plus', hub: 'profile', section: 'plus', title: 'Подписка и промокод', keys: 'оплата ерип цена код', text: 'Срок подписки, тарифы и поле для промокода. Все разделы открыты и без неё.' },
  { id: 'groups', hub: 'profile', section: 'account', title: 'Группы с преподавателем', path: '/groups', keys: 'класс код учитель ученики задания группа', text: 'Преподаватель создаёт группу и даёт код, ученик вступает по желанию. Общие задания видны на странице «Сегодня».' },
  { id: 'partner', hub: 'profile', section: 'plus', title: 'Репетиторам', path: '/partner', keys: 'ученики приглашение ссылка процент учитель', text: 'Приглашай учеников по своей ссылке и получай часть от их подписки.' },
  { id: 'guide', hub: 'profile', section: 'guide', title: 'Гайд', keys: 'помощь справка инструкция как пользоваться', text: 'Все функции сайта. Кнопка «Показать» проводит к нужному месту.' },
  { id: 'sources', hub: 'profile', section: 'sources', title: 'Источники и лицензии', keys: 'откуда слова авторы', text: 'Откуда взяты слова, примеры, тексты, картинки и звук.' },
  // ---------------------------------------------------------------- в меню на любой странице
  { id: 'find', tool: 'find', title: 'Поиск по сайту', keys: 'найти функцию где находится ctrl k', text: 'Лупа в меню или Ctrl+K. Находит функцию и показывает, где она.' },
  { id: 'focus', tool: 'focus', title: 'Музыка, таймер и заметки', keys: 'фокус помодоро наушники звук фон', text: 'Кнопка с наушниками. На широком экране панель можно держать рядом со страницей. В «Wordroom 2.0» это кнопка «Музыка», а заметки лежат на главной.' },
  { id: 'course', tool: 'course', title: 'Сменить язык курса', keys: 'немецкий английский deutsch german французский испанский итальянский польский китайский японский корейский турецкий арабский иврит португальский', text: 'Английский и немецкий учатся отдельно: у каждого свой уровень, словарь и повторения. Остальные языки в разработке, там пока первые слова.' },
];

export const GERMAN_FEATURES = [
  { id: 'lesson', hub: 'today', title: 'Занятие дня', target: '.de-hero', keys: 'урок план начать слова количество', text: 'Выбери уровень и число слов. Сначала повторение, потом новые слова; занятие можно прервать и продолжить.' },
  { id: 'themes', hub: 'study', section: 'de-themes', title: 'Занятия по темам', keys: 'тема покупки школа день', text: 'Слова, правило, текст, диалог, разговор и письмо вокруг одной ситуации.' },
  { id: 'writing', hub: 'study', section: 'de-writing', title: 'Письмо', keys: 'сочинение письмо проверка ошибок', text: 'Задания от A1 до B2 с проверкой частых ошибок: место глагола, haben и sein, род.' },
  { id: 'near', hub: 'words', section: 'de-near', title: 'Похожие слова', keys: 'wissen kennen als wenn разница', text: 'Wissen и kennen, als и wenn, liegen и legen: правило и примеры на выбор.' },
  { id: 'practice', hub: 'study', section: 'de-practice', title: 'Упражнения', keys: 'перевод написание артикли', text: 'Перевод в обе стороны, написание, слова в предложениях, артикли и множественное число.' },
  { id: 'grammar', hub: 'study', section: 'de-grammar', title: 'Грамматика', keys: 'правила род падеж', text: 'Выбери тему и открой «Правило и пример». После ответа появится разбор.' },
  { id: 'reading', hub: 'study', section: 'de-read', title: 'Чтение и свой текст', keys: 'рассказы вставить', text: 'Выбери рассказ или вставь свой текст. Нажатие на слово показывает его словарную форму.' },
  { id: 'listening', hub: 'study', section: 'de-listen', title: 'Аудирование', keys: 'слух звук скорость', text: 'Начни со скорости 0,7 и попробуй ответить без расшифровки.' },
  { id: 'dialog', hub: 'study', section: 'de-dialog', title: 'Диалоги', keys: 'разговор роли', text: 'Слушай реплики и отвечай за собеседника. В конце проверь понимание вопросом.' },
  { id: 'search-word', hub: 'words', section: 'de-dictionary', title: 'Немецкий словарь', keys: 'поиск найти слово избранное заметки', text: 'Ищи по слову или переводу, сохраняй в избранное и пиши заметки.' },
  { id: 'phrases', hub: 'words', section: 'de-phrases', title: 'Выражения', keys: 'фразы', text: 'Готовые выражения с примерами и тренировкой.' },
  { id: 'folders', hub: 'words', section: 'folders', title: 'Подборки', keys: 'папки списки друзья', text: 'Собери список слов и поделись ссылкой.' },
  { id: 'mistakes', hub: 'study', section: 'de-coach', title: 'Работа над ошибками', keys: 'слабые трудные слова', text: 'Слова с неверными ответами, самые слабые сверху.' },
  { id: 'prepositions', hub: 'words', section: 'de-prepositions', title: 'Глаголы с предлогами', keys: 'управление падеж auf an', text: 'Глагол, его предлог и падеж с примером и переводом.' },
  { id: 'verbs', hub: 'words', section: 'de-verbs', title: 'Глаголы с приставками', keys: 'отделяемые приставки фразовые', text: 'Глаголы, у которых приставка уходит в конец предложения.' },
  { id: 'history', hub: 'study', section: 'de-history', title: 'История немецкого языка', keys: 'происхождение слов', text: 'Раздел в разработке: как появился немецкий и откуда взялись слова.' },
  { id: 'images', hub: 'words', section: 'de-images', title: 'Слова с картинок', keys: 'иллюстрации', text: 'Раздел в разработке: слова по картинкам без перевода.' },
  { id: 'map', hub: 'words', section: 'de-map', title: 'Карта слов', keys: 'связи', text: 'Раздел в разработке: как слова связаны между собой.' },
  { id: 'exams', hub: 'exams', title: 'Экзамены по немецкому', keys: 'цт цэ goethe testdaf', text: 'Раздел в разработке: ЦТ, Goethe-Zertifikat и другие.' },
  { id: 'stats', hub: 'profile', section: 'de-stats', title: 'Статистика немецкого', keys: 'прогресс', text: 'Верные ответы, пройденные материалы и слова в работе.' },
  { id: 'placement', hub: 'profile', section: 'de-test', title: 'Тест немецкого', keys: 'уровень проверить', text: '30 вопросов от A1 до C2 подскажут, с какого уровня начать.' },
  ...FEATURES.filter((f) => f.tool || (f.hub === 'profile' && !['stats', 'report', 'month-results', 'habits', 'visits', 'forecast', 'placement', 'my-words', 'settings-lesson', 'cards'].includes(f.id))),
];

/** A course that is being made: its sections and the tools of the menu. */
export const soonFeatures = (hubs) => [
  ...hubs.filter((h) => !['profile', 'today'].includes(h.id)).flatMap((h) => (h.items.length ? h.items.map((i) => ({ ...i, section: i.name })) : [h]).map((i) => ({ id: i.name, hub: h.id, section: i.section, title: i.label, keys: '', text: i.text ?? h.label }))),
  ...FEATURES.filter((f) => f.tool || (f.hub === 'profile' && !['stats', 'report', 'month-results', 'habits', 'visits', 'forecast', 'placement', 'my-words', 'settings-lesson', 'cards'].includes(f.id))),
];

const norm = (s) => String(s ?? '').toLowerCase().replaceAll('ё', 'е').replace(/[^a-zа-я0-9 ]+/g, ' ').trim();
/** A word without its ending: «уровень», «уровня» and «уровни» look for the same thing. */
const stem = (w) => (/[а-я]/.test(w) && w.length > 4 ? w.slice(0, Math.max(4, w.length - 2)) : w);

/** Features for a query, the best first; every word of the query has to be found. */
export function searchFeatures(query, features = FEATURES) {
  const tokens = norm(query).split(' ').filter(Boolean).map(stem);
  if (!tokens.length) return [];
  const scored = [];
  for (const f of features) {
    const fields = [[norm(f.title), 4], [norm(f.keys), 3], [norm(f.text), 1]];
    let score = 0;
    for (const t of tokens) {
      // The first key words of a feature name it best.
      const best = Math.max(0, ...fields.map(([text, weight]) => {
        const at = text.split(' ').findIndex((w) => w.startsWith(t));
        return at < 0 ? 0 : weight - Math.min(at, 15) / 20;
      }));
      if (!best) { score = 0; break; }
      score += best;
    }
    if (score) scored.push([f, score]);
  }
  return scored.sort((a, b) => b[1] - a[1]).map(([f]) => f);
}

/** Where a feature lives: { hub, section, path, crumbs: ['Профиль', 'Настройки'] }. */
export function placeOf(feature, hubs) {
  if (feature.tool) return { hub: null, section: null, path: null, crumbs: ['Меню'] };
  const hub = hubs.find((h) => h.id === feature.hub);
  const section = hub?.items.find((i) => i.name === feature.section) ?? null;
  const path = feature.path ?? section?.path ?? hub?.path;
  // The home page of «Wordroom 2.0» is its own: the parts of «Сегодня» that the walks show are on «Подробный план».
  return { hub, section, path: path === '/' && styleV2.value ? '/plan' : path, crumbs: [hub?.label, section?.label].filter(Boolean) };
}

const navSelector = (name) => `[data-nav="${name.replace(/^de-/, '')}"]`;

const PAGE = ['.main .page-head', '.main h1'];

/** With «Wordroom 2.0» on, a wide screen has these three hubs only on the home page. */
const AT_HOME = ['study', 'words', 'exams'];
const onHomePage = (id) => headerV2.value && hubsAtHome.value && AT_HOME.includes(id);

/** Steps of the walk to a feature: the hub in the menu, its section, the thing itself. */
export function stepsTo(feature, hubs) {
  if (feature.tool) return [{ id: 'tool', title: feature.title, text: feature.text, selectors: [`[data-nav="${feature.tool}"]`] }];
  const { hub, section, path } = placeOf(feature, hubs);
  const home = hubs[0].path === '/' && onHomePage(hub.id);
  const steps = [{ id: 'hub', title: `Открой «${hub.label}»`, text: home ? 'Этот раздел открывается с главной.' : 'Этот раздел всегда в меню.', selectors: [navSelector(hub.id)], ...(home && { path: '/' }) }];
  if (section && section.path !== hub.path) steps.push({ id: 'section', title: `Выбери «${section.label}»`, text: section.text ? `${section.text}.` : '', selectors: [navSelector(section.name)], path: hub.path });
  steps.push({ id: 'target', title: feature.title, text: feature.text, selectors: feature.target ? [feature.target] : PAGE, fallback: feature.fallback ? [feature.fallback, ...PAGE] : PAGE, path });
  return steps;
}

export const showFeature = (feature, hubs) => startTour(stepsTo(feature, hubs));
export function openFeature(feature, hubs) {
  const { path } = placeOf(feature, hubs);
  if (path && path !== route.peek().path) navigate(path);
}
