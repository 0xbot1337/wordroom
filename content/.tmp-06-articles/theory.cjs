const E = (en, ru) => ({ en, ru, ruAdded: true });
const X = (en, ru) => ({ en, ru });
const U = (title, text, examples, level) => { const o = { title }; if (level) o.level = level; if (text) o.text = text; if (examples) o.examples = examples; return o; };
const S = (title, ...blocks) => ({ title, blocks });
const P = (text) => ({ t: "p", text });
const T = (head, rows) => ({ t: "table", head, rows });
const N = (tone, title, text, items) => { const o = { t: "note", tone, title }; if (text) o.text = text; if (items) o.items = items; return o; };
const USE = (items) => ({ t: "usage", items });

const sections = [
S("Три артикля: общая картина",
  P("В русском артиклей нет — их роль выполняют слова «какой-то, один», «этот, тот самый» или просто контекст"),
  T(["Артикль","Смысл","С какими существительными","Пример"],[
    ["a / an (неопределённый)","«один из, любой, какой-то»; называем впервые","только исчисляемые в ед. ч.","I've got a dog. Give me a pen. (любую)"],
    ["the (определённый)","«тот самый»: понятно, какой именно","любые: ед. ч., мн. ч., неисчисляемые","The dog is black. Pass me the salt."],
    ["— (нулевой артикль)","«вообще, в целом»; имена и многие названия","мн. ч. и неисчисляемые в общем смысле; имена","Dogs are loyal. I like milk. Anna lives in Minsk."],
    ["Сравните","A book (любая) → the book (определённая)","a/an → the при повторе","I bought a book. The book is great."]]),
  N("info","Запомните","Артикль стоит перед всей группой: a very old car, the most beautiful city. Если есть my, this, some, two, Tom's — артикль не нужен.")),
S("Как выбрать артикль: 5 вопросов",
  P("Задавайте вопросы по порядку — первый ответ «да» решает"),
  T(["Вопрос","Если «да» →"],[
    ["1. Перед словом уже есть my / your / this / that / some / any / no / every / число / Tom's?","артикль не нужен: my book, two cats, Tom's car, some juice"],
    ["2. Это имя собственное (человек, город, страна, улица, река…)?","обычно —; но реки, моря, хребты, группы островов, the UK… → the (раздел 4)"],
    ["3. Понятно, КАКОЙ именно? (уже упоминали; единственный; the best / the first / the only)","the: the sun, the best day, Close the door."],
    ["4. Исчисляемое в ед. ч. — «один, какой-то, любой»?","a / an: a cat, an apple, She's a doctor."],
    ["5. Мн. ч. или неисчисляемое в общем смысле?","—: Cats like milk. Knowledge is power."]]),
  N("warn","Запомните","Исчисляемое в ед. ч. НИКОГДА не стоит «голым»: ✗ I have car → I have a car / the car / my car.")),
S("A / An: неопределённый артикль",
  P("«Один, какой-то, любой» — только с исчисляемыми существительными в единственном числе")),
S("A или An? Решает ЗВУК, а не буква",
  P("Смотрим на первый ЗВУК следующего слова (не обязательно существительного)"),
  T(["Правило","Примеры","Почему"],[
    ["a + согласный звук","a cat, a carrot, a big apple, a house, a year","/k/, /b/, /h/, /j/"],
    ["an + гласный звук","an apple, an orange, an egg, an old man, an umbrella","/æ/, /ɒ/, /e/, /əʊ/, /ʌ/"],
    ["Буква u = звук /juː/ → a","a university, a uniform, a useful tip, a European country","начинается с /j/ — согласный"],
    ["Буква o = звук /w/ → a","a one-way ticket, a one-day trip","one /wʌn/"],
    ["Немая h → an","an hour, an honest man, an honour, an heir","h не читается → гласный звук"],
    ["Аббревиатуры: по названию буквы","an MBA, an MP, an FBI agent, an X-ray, an SMS / a UFO, a BBC reporter","M /em/, F /ef/, X /eks/ / U /juː/, B /biː/"],
    ["Решает следующее слово","an apple → a green apple; a car → an old car; an hour → a whole hour","прилагательное меняет звук"]])),
S("A / An: когда употребляем",
  P("Только с исчисляемыми в ед. ч.: a book, но ✗ a books, ✗ a water"),
  USE([
    U("Первое упоминание: «какой-то, один»","Собеседник ещё не знает, о каком предмете речь.",[E("I ate an apple for lunch.","На обед я съел яблоко."),E("There's a man at the door.","У двери стоит какой-то мужчина.")]),
    U("Кто / что это: профессия, характеристика","Именная часть сказуемого: «Я — студент».",[E("I am a student.","Я студент."),E("She is an engineer.","Она инженер."),E("It's a pen.","Это ручка.")]),
    U("There is / have got + ед. ч.","Есть, имеется (один какой-то).",[E("There is a book on the table.","На столе лежит книга."),E("I've got a sister.","У меня есть сестра.")]),
    U("Восклицания what a…!, such a, quite a","Но с неисчисляемыми — без a: What nice weather!",[E("What a day!","Какой день!"),E("She's such a kind person.","Она такой добрый человек."),E("It's quite a long way.","Это довольно долгий путь.")]),
    U("«Один» и «в / за» (per)",null,[X("twice a week","два раза в неделю"),X("60 km an hour","60 км в час"),E("£3 a kilo","3 фунта за килограмм"),X("a hundred","сто"),X("half an hour","полчаса")]),
    U("a + имя = «некий», «произведение», «такой как»",null,[X("A Mr Smith called.","Какой-то мистер Смит."),X("It's a Picasso.","Картина Пикассо."),X("He's a real Einstein.","Настоящий гений.")],"B2–C1")])),
S("A / An в устойчивых выражениях",
  P("Эти выражения учим целиком — в русском артикля нет, поэтому его легко «потерять»"),
  T(["Выражение","Перевод","Выражение","Перевод"],[
    ["a lot of / a few / a little","много / несколько / немного","have a good time","хорошо провести время"],
    ["in a hurry","в спешке","have a cold / a headache","простыть / болит голова"],
    ["it's a pity / a shame","жаль","as a rule","как правило"],
    ["all of a sudden","вдруг","at a loss","в растерянности"],
    ["not much of a singer","неважный певец","at a time","за раз, одновременно"],
    ["twice a week","два раза в неделю","60 km an hour","60 км в час"],
    ["half an hour","полчаса","a hundred / a thousand","сто / тысяча"],
    ["have a look / a rest / a try","взглянуть / отдохнуть / попробовать","in a low voice","тихим голосом"]])),
S("The: определённый артикль",
  P("«Тот самый»: и я, и собеседник понимаем, о каком предмете речь")),
S("The: основные случаи",
  USE([
    U("Второе упоминание: уже говорили","a → the: теперь понятно, о какой машине речь.",[E("I bought a car and a bike. The car is red.","Я купил машину и велосипед. Машина красная.")]),
    U("Ясно из ситуации, какой именно","Единственная дверь в комнате, единственный вокзал.",[E("Close the door, please.","Закройте дверь, пожалуйста."),E("Where's the station?","Где вокзал? (в нашем городе)")]),
    U("Единственные в своём роде","Но с прилагательным-описанием: a full moon, a blue sky.",[E("the sun, the moon, the world, the sky, the Internet","солнце, луна, мир, небо, Интернет")]),
    U("Превосходная степень и порядковые числительные","Самый…, первый, последний — всегда the.",[E("the strongest man in the city","самый сильный человек в городе"),E("the first of September","первое сентября"),E("the last day","последний день")]),
    U("the only / the same / the next (по порядку)","Единственный, тот же самый — всегда the.",[E("She's the only person who knows.","Она единственная, кто знает."),E("We are the same age.","Мы одного возраста.")]),
    U("Уточнение: of-фраза или придаточное","B2: history (вообще) ↔ the history of Russia.",[E("the capital of France","столица Франции"),E("the man who lives next door","мужчина, который живёт по соседству")])])),
S("The: люди, инструменты, время",
  USE([
    U("Музыкальные инструменты","AmE (разг.): play guitar. Спорт — без артикля: play football.",[E("She plays the piano.","Она играет на пианино."),E("He's learning the guitar.","Он учится играть на гитаре.")]),
    U("the + прилагательное = группа людей (мн. ч.)","Глагол во мн. ч.: The rich are… Один человек: a rich man.",[E("the rich, the poor, the young, the elderly, the unemployed","богатые, бедные, молодёжь, пожилые, безработные")]),
    U("the + фамилия во мн. ч. = вся семья","Имя одного человека — без артикля: Franklin Delano Roosevelt.",[E("The Ivanovs, the Smiths are coming to dinner.","Ивановы, Смиты придут на ужин.")]),
    U("the + национальность на -sh, -ch, -ese, -ss = весь народ","Подробнее — в разделе 5.",[E("the British, the French, the Chinese, the Swiss","британцы, французы, китайцы, швейцарцы")]),
    U("Время суток, десятилетия, даты","Но: at night, at noon, on Monday — без артикля.",[E("in the morning","утром"),E("in the evening","вечером"),E("the 1990s","1990-е годы"),E("the 21st century","XXI век")]),
    U("привычные «общие» вещи","Но: watch TV, on TV — без артикля.",[E("go to the cinema","ходить в кино"),E("listen to the radio","слушать радио"),E("call the police","вызвать полицию")],"B2")])),
S("next, last, only, most: с the или без?",
  P("Одно и то же слово — разный смысл с артиклем и без"),
  T(["Без the / с a","С the","Разница"],[
    ["I'll see you next week.","We arrived on Monday. The next day it snowed.","next от «сейчас» — без the; следующий по порядку — the"],
    ["I was in Rome last year.","The last year has been hard. (последние 12 мес.)","last year = прошлый год; the last = последний (из серии)"],
    ["He's an only child.","She's the only doctor here.","an only child = единственный ребёнок в семье"],
    ["Most people like music.","It's the most beautiful city.","most = большинство; the most = самый"],
    ["It was a most interesting talk. (C1)","—","a most = очень (книжное)"],
    ["Give him a second chance.","It's the second time I've seen it.","a second = ещё один; the second = второй по счёту"],
    ["—","the same age, the same book","the same — всегда с the"]])),
S("Zero Article: нулевой артикль (артикль не нужен)",
  P("Общее значение, абстракции, имена, приёмы пищи, спорт и «учреждения по назначению»")),
S("Нулевой артикль: общее значение",
  USE([
    U("Мн. ч. в общем смысле","Но конкретные: The books on this shelf are mine.",[E("Cats like milk.","Кошки любят молоко."),E("I love books.","Я люблю книги.")]),
    U("Неисчисляемые в общем смысле","Но конкретные: The water in this lake is cold.",[E("Snow is white.","Снег белый."),E("Water boils at 100°C.","Вода кипит при 100°C.")]),
    U("Абстрактные понятия","С уточнением — артикль: the love of my life, a love of music.",[E("Knowledge is power.","Знание — сила."),E("Time is money.","Время — деньги."),E("Love is blind.","Любовь слепа.")]),
    U("Имена, фамилии, имя + титул","Но вся семья: the Smiths.",[E("Anna","Анна"),E("Franklin Delano Roosevelt","Франклин Делано Рузвельт"),E("Mr Smith","мистер Смит"),E("Doctor Brown","доктор Браун"),E("Queen Victoria","королева Виктория")]),
    U("Есть другой определитель","my / this / some / any / every / no / числа / 's.",[E("her book","её книга"),E("this pen","эта ручка"),E("some juice","немного сока"),E("no money","нет денег"),E("3 books","3 книги"),E("Tom's car","машина Тома")]),
    U("единственная должность после be, become, elect, appoint","Должность, которая бывает только у одного.",[E("He was elected president.","Его избрали президентом."),E("She became head of the department.","Она стала заведующей отделом.")],"C1")])),
S("Нулевой артикль: устойчивые случаи",
  USE([
    U("Приёмы пищи","Но с прилагательным: a lovely dinner; конкретный: The dinner was great.",[E("have breakfast / lunch / dinner","завтракать / обедать / ужинать")]),
    U("Спорт и игры","Сравните: play the piano (инструмент).",[E("play football, tennis, chess","играть в футбол, теннис, шахматы")]),
    U("Языки и школьные предметы","Но: the English language.",[E("speak English","говорить по-английски"),E("study maths and history","изучать математику и историю")]),
    U("Дни, месяцы, праздники","Времена года — с the и без: in (the) winter.",[E("on Monday","в понедельник"),E("in May","в мае"),E("at Christmas","на Рождество"),E("in (the) summer","летом")]),
    U("Транспорт с by","Но: in the car, on the 8:15 train, take a taxi.",[E("by bus, by car, by train, on foot","на автобусе, на машине, на поезде, пешком")]),
    U("Устойчивые сочетания","✗ go to the home, ✗ at the night.",[E("at home","дома"),E("at work","на работе"),E("go home","идти домой"),E("at night","ночью"),E("next week","на следующей неделе"),E("last year","в прошлом году")])])),
S("Без артикля: учреждение «по назначению»",
  P("Человек идёт туда за тем, для чего это место существует: учиться, лечиться, спать, молиться"),
  T(["Выражение","Значение","Пример"],[
    ["to go to school / be at school","идти в школу / быть в школе (учиться)","My son is seven, so he goes to school."],
    ["to go to university / college","учиться в университете / колледже","She went to university in Minsk."],
    ["to be in hospital","лежать в больнице (лечиться)","Grandad is in hospital. (AmE: in the hospital)"],
    ["to go to bed / be in bed","идти спать / лежать в постели","I usually go to bed at 11."],
    ["to be in prison / go to prison","сидеть в тюрьме (заключённый)","He went to prison for five years."],
    ["to be in / go to church","быть в церкви (на службе, молиться)","They go to church every Sunday."],
    ["at home, at work, go home","дома, на работе, домой","Mum is at work; Dad is at home."]])),
S("С артиклем the: здание, конкретное место",
  P("Человек приходит туда по другому делу — речь о здании или о предмете мебели"),
  T(["Выражение","Значение (зачем?)","Пример"],[
    ["to go to the school","прийти в школу по делу (родительское собрание)","Mum went to the school to meet my teacher."],
    ["to go to the university","прийти в университет, не учиться (обсудить экзамены сына)","He went to the university to see the dean."],
    ["to go to / be in the hospital","навестить больного, работать там","We went to the hospital to visit Grandad."],
    ["sit on the bed","кровать как мебель","Don't sit on the bed in your jeans!"],
    ["to go to the prison","на свидание с заключённым, по работе","She went to the prison to visit her brother."],
    ["to be in the church","в здании церкви: купить свечу, посмотреть фрески","We were in the church to see the frescoes."],
    ["to go to the college","прийти в колледж (например, встретить дочь)","I went to the college to pick up my daughter."]]),
  N("info","Запомните","Возможен и a: They built a new school. Is there a hospital near here? — просто «одно из зданий».")),
S("Исчисляемые и неисчисляемые: какой артикль?",
  P("Артикль зависит от типа существительного"),
  T(["Тип","Возможные артикли","Примеры"],[
    ["Исчисляемое, ед. ч.","a/an или the; «голым» — нельзя","I need a pen. The pen is blue. (✗ I need pen.)"],
    ["Исчисляемое, мн. ч.","— (вообще), some (несколько), the (конкретные)","Books are expensive. I bought some books. The books are on the shelf."],
    ["Неисчисляемое","—, some, the; никогда a/an","Water is vital. Can I have some water? The water is cold."],
    ["Неисчисляемые-«ловушки»","всегда без a/an; одна штука — a piece of","advice, information, news, furniture, luggage, money, homework, weather → a piece of advice"],
    ["Слова «двойного типа»","исчисл. = порция, вещь; неисчисл. = вещество","a coffee (чашка) / coffee; a paper (газета) / paper; a chicken / chicken (мясо)"],
    ["Абстрактное + прилагательное (B2–C1)","a/an = «какой-то вид, разновидность»","a good education, a wonderful time, a good knowledge of French"]])),
S("Names & Places: имена собственные — география, здания, газеты",
  P("Большинство названий — без артикля, но у многих групп есть «вечный» the")),
S("География: всегда THE",
  T(["Что называем","Примеры"],[
    ["Океаны","the Pacific (Ocean), the Atlantic (Ocean), the Arctic Ocean"],
    ["Моря","the Black Sea, the Baltic (Sea), the Mediterranean, the Caspian Sea"],
    ["Реки и каналы","the Nile, the Volga, the Thames, the Mississippi, the Suez Canal"],
    ["Проливы; заливы с of","the English Channel, the Bosporus, the Gulf of Mexico, the Bay of Biscay"],
    ["Пустыни","the Sahara, the Gobi, the Kalahari"],
    ["Горные хребты (мн. ч.)","the Alps, the Urals, the Himalayas, the Andes"],
    ["Группы островов (мн. ч.)","the Canary Islands (the Canaries), the British Isles, the Maldives"],
    ["Страны: мн. ч., Republic, Kingdom, States","the USA, the UK, the Netherlands, the Czech Republic, the Russian Federation"],
    ["Стороны света, регионы, полюса","the north, the south of Italy, the Far East, the North Pole"]])),
S("География: без артикля",
  T(["Что называем","Примеры"],[
    ["Континенты","Africa, Europe, Asia, North America (но the Arctic, the Antarctic)"],
    ["Страны (без Republic и мн. ч.)","Russia, Belarus, France, Holland, Great Britain"],
    ["Штаты, области, регионы","Texas, California, Siberia, Bavaria"],
    ["Города","New York, Minsk, Abakan (исключение: The Hague — Гаага)"],
    ["Улицы, площади, парки","Sovetskaya Street, Oxford Street, Red Square, Hyde Park"],
    ["Отдельные горы","Mount Everest, (Mount) Elbrus, Kilimanjaro, Mont Blanc"],
    ["Озёра (со словом Lake)","Lake Baikal, Lake Geneva, Lake Ladoga (но the Great Lakes — группа)"],
    ["Отдельные острова","Sicily, Cyprus, Madagascar"],
    ["Сторона света в имени / с -ern","North America, South Africa, northern Italy, western Siberia"]])),
S("Особые случаи: пары «без артикля — с the»",
  P("Одно и то же место — разные названия"),
  T(["Без артикля","С the","Комментарий"],[
    ["Lake Baikal / Baikal","the Great Lakes, the Caspian","Озеро — без артикля (✗ the Baikal); группа озёр или «море» — the"],
    ["Mount Everest, Elbrus","the Alps, the Himalayas","Одна гора — без артикля, горная цепь — the"],
    ["Russia","the Russian Federation","Federation / Republic / Kingdom / Union → the"],
    ["Holland","the Netherlands","Название во мн. ч. → the"],
    ["America, Great Britain","the USA, the UK, the States","States / Kingdom → the"],
    ["Moscow, London","The Hague","Гаага — исключение; The пишут с заглавной"],
    ["North America, northern Italy","the North, the north of Italy","Регион / сторона света — the; часть имени или -ern — без"],
    ["Sicily, Cyprus","the Canaries, the Maldives","Один остров — без, группа — the"]])),
S("Здания, достопримечательности, газеты",
  T(["Тип","С the","Без артикля"],[
    ["Музеи, галереи","the British Museum, the Tretyakov Gallery, the Hermitage, the Louvre","—"],
    ["Театры, кино, отели","the Bolshoi Theatre, the Odeon, the Ritz, the Hilton","—"],
    ["Газеты","The Times, The Guardian, The New York Times","журналы часто без: Time, Vogue"],
    ["Сооружения, памятники, корабли","the Kremlin, the Tsar Cannon, the Tsar Bell, the Eiffel Tower, the Titanic","Big Ben"],
    ["Структура «the … of …»","the Tower of London, the University of Oxford","Oxford University, Moscow University"],
    ["Место / имя + здание","—","Heathrow Airport, Victoria Station, Buckingham Palace, St Basil's Cathedral"],
    ["Притяжательное 's","—","St Paul's Cathedral, McDonald's"],
    ["Площади, улицы, парки","(исключения: the Mall, the High Street)","Red Square, Oxford Street, Hyde Park"]])),
S("C1 Nuances: тонкие случаи для продвинутых",
  P("Обобщение, имена с артиклем, болезни, национальности")),
S("Обобщение: tigers, a tiger, the tiger",
  P("Три способа сказать о целом классе — но они не всегда взаимозаменяемы"),
  USE([
    U("Tigers are dangerous. — мн. ч. без артикля","Самый частый и нейтральный способ.",[E("Computers make life easier.","Компьютеры облегчают жизнь.")]),
    U("A tiger is a dangerous animal. — «любой представитель»","Определения. ✗ A tiger is in danger of extinction (вид целиком).",[E("A good teacher listens to students.","Хороший учитель слушает учеников.")]),
    U("The tiger is in danger of extinction. — вид как целое","Книжный, научный стиль; виды, изобретения, органы тела.",[E("The computer changed the world.","Компьютер изменил мир."),E("Who invented the wheel?","Кто изобрёл колесо?")]),
    U("the + прилагательное = абстракция","«Неизвестное», «невозможное».",[E("fear of the unknown","страх перед неизвестным"),E("to do the impossible","сделать невозможное")]),
    U("Общее ↔ уточнённое of-фразой","life ↔ the life of Pushkin; history ↔ the history of Belarus.",[E("I love music. ↔ I love the music of Mozart.","Я люблю музыку. ↔ Я люблю музыку Моцарта.")]),
    U("man / people в общем смысле — без артикля","man = человечество (книжн.); нейтрально: people, humans.",[E("Man has always wanted to fly.","Человечество всегда хотело летать."),E("People are curious.","Люди любопытны.")])])),
S("Имена, болезни, национальности",
  USE([
    U("a + имя = «некий, какой-то»","Звонил какой-то мистер Смит (я его не знаю).",[E("A Mr Smith phoned while you were out.","Пока вас не было, звонил какой-то мистер Смит.")]),
    U("the + имя с уточнением = «тот самый / тот, который»","the /ðiː/ под ударением = «тот самый, знаменитый».",[E("She isn't the Anna I knew.","Она не та Анна, которую я знал."),E("Is that the Tom Hanks?","Это тот самый Том Хэнкс?")]),
    U("a + имя = произведение, марка, «такой как»","Картина Пикассо; автомобиль марки Ford.",[E("It's a Picasso.","Это картина Пикассо."),E("He drives a Ford.","Он ездит на «Форде»."),E("He's a real Einstein.","Он настоящий Эйнштейн.")]),
    U("Болезни — обычно без артикля; недомогания — с a","flu и the flu — оба верны (в AmE чаще the flu). ✗ a flu.",[E("flu / the flu","грипп"),E("measles","корь"),E("diabetes","диабет"),E("a cold","простуда"),E("a headache","головная боль"),E("a sore throat","больное горло")]),
    U("Национальность на -sh, -ch, -ese, -ss: the = весь народ","Один человек: a Frenchman, a Chinese person.",[E("The French love cheese.","Французы любят сыр."),E("The Chinese invented paper.","Китайцы изобрели бумагу.")]),
    U("Национальность на -s: с the и без","the Russians = народ как целое; Russians = русские вообще.",[E("(The) Russians, (the) Americans","русские, американцы"),E("a Russian","русский (один человек)")])])),
S("Шпаргалка: a / an, the или —",
  T(["","a / an","the","— (без артикля)"],[
    ["Смысл","один из, любой, какой-то","тот самый, известный","вообще, в целом"],
    ["С чем","исчисляемые в ед. ч.","любые существительные","мн. ч., неисчисляемые, имена"],
    ["Упоминание","первое","второе, ясно из контекста","общее утверждение"],
    ["Уникальное","—","the sun, the best, the first, the only","—"],
    ["Люди","профессия: a doctor","семья: the Smiths; группа: the rich","имя: Anna, Mr Smith"],
    ["География","—","реки, моря, океаны, хребты, группы островов, the UK","континенты, страны, города, улицы, одна гора, озеро, остров"],
    ["Время и быт","twice a week, half an hour","in the morning, the 1990s, play the piano","on Monday, at night, have lunch, by bus, play chess"],
    ["Учреждения","a new school (одно из)","the school (здание, по делу)","at school, in hospital (по назначению)"]])),
S("Обратите внимание!",
  USE([
    U("Решает звук, а не буква — a university, an hour, an MBA, a one-way ticket",null,[E("a European city","европейский город"),E("an honest answer","честный ответ")]),
    U("Прилагательное не «съедает» артикль — артикль стоит перед всей группой","но What lovely weather! (неисчисл.)",[E("a very big house","очень большой дом"),E("What a lovely day!","Какой чудесный день!")]),
    U("Только один определитель — артикль не ставим вместе с my, this, Tom's","✗ the my book → my book; ✗ a my friend → a friend of mine"),
    U("Порядок слов: such a, quite a, half an — артикль после such, quite, what, half","(C1: so big a house)",[E("such a nice man","такой приятный человек"),E("quite a long way","довольно долгий путь"),E("half an hour","полчаса")]),
    U("BrE ↔ AmE — в больнице, в университете, на гитаре","BrE in hospital / AmE in the hospital; BrE at university / AmE in college"),
    U("next / last без the — от «сейчас» — с the — от другого момента","next Monday, last year ↔ the next day, the last time")])),
S("Типичные ошибки",
  T(["✗  Неправильно","✓  Правильно","Почему"],[
    ["I am student.","I am a student.","профессия / кто — a/an"],
    ["She wears an uniform.","She wears a uniform.","uniform /juː/ — согласный звук"],
    ["The life is hard.","Life is hard.","абстрактное в общем смысле — без артикля"],
    ["He gave me an advice.","He gave me some advice / a piece of advice.","advice — неисчисляемое"],
    ["He plays guitar and the football.","He plays the guitar and football.","инструмент — the, спорт — без"],
    ["We live in the Moscow on the Tverskaya Street.","We live in Moscow on Tverskaya Street.","город, улица — без артикля"],
    ["I climbed the Everest and swam in the Baikal.","I climbed Mount Everest and swam in Lake Baikal.","одна гора, озеро — без артикля"],
    ["She goes to the bed at 11.","She goes to bed at 11.","идти спать — без артикля"]])),
];

// ---------------- exercises ----------------
const ex = [];
const EX = (title, level, instr, example, items, keys) => ex.push({ title, level, instr, example, items, keys });

EX("Exercise 1. a или an?","A1","Вставьте a или an. Слушайте первый звук!  Write a or an.","___ apple → an apple",
["___ hour","___ university","___ umbrella","___ MBA","___ European country","___ honest man","___ one-way ticket","___ uniform","___ egg","___ year","___ X-ray","___ useful tip","___ elephant","___ house","___ FBI agent","___ old car"],
["an hour","a university","an umbrella","an MBA","a European country","an honest man","a one-way ticket","a uniform","an egg","a year","an X-ray","a useful tip","an elephant","a house","an FBI agent","an old car"]);
EX("Exercise 2. a / an или ничего","A1","Вставьте a / an или «—», если артикль не нужен.  Fill in a / an or — (no article).",null,
["This is ___ book. It is my ___ book.","Is this your ___ pencil? — No, it isn't my ___ pencil, it's my sister's ___ pencil.","I have ___ sister. My ___ sister is ___ engineer.","My sister's ___ husband is ___ doctor.","I have no ___ handbag.","She has got ___ headache.","Have they got ___ car? — Yes. Their ___ car is expensive but reliable.","Have you got ___ calculator? — No, I haven't.","Is this ___ watch? — No, it isn't ___ watch, it's ___ pen.","This ___ pen is good, and that ___ pen is bad.","I can see ___ pencil on your ___ table, but I can see no ___ paper."],
["a · —","— · — · —","a · — · an","— · a","—","a","a · —","a","a · a · a","— · —","a · — · —"]);
EX("Exercise 3. a / an, the или ничего","A1–A2","Вставьте a / an, the или «—».  Fill in a / an, the or —.",null,
["Give me ___ chair, please.","They have ___ dog and two cats.","I have ___ spoon, but there is no ___ soup in my ___ bowl.","My ___ friend says he is going to be ___ millionaire one ___ day.","Would you like ___ orange?","Mr Smith is ___ artist, and Mrs Smith is ___ writer.","This ___ pencil is broken. Give me that ___ pencil, please.","She has ___ ball. ___ ball is big.","I got ___ letter from my ___ friend yesterday. ___ letter was interesting.","When they were in ___ Geneva, they stayed at ___ hotel near ___ lake."],
["a (the — если ясно, какой именно стул)","a","a · — · —","— · a · —","an","an · a","— · —","a · The","a · — · The","— · a · the (озеро известно — Женевское)"]);
EX("Exercise 4. Первое и второе упоминание","A2","Вставьте a / an, the или «—». Помните: сначала a, потом the.  First mention a, second mention the.","I have ___ cat. ___ cat is black. → a · The",
["He hasn't got ___ car, but he's got ___ computer. ___ computer is new.","My ___ friends have got ___ cat and ___ dog.","This is ___ tree. ___ tree is green.","I can see three ___ boys. ___ boys are playing football.","I have ___ bicycle. ___ bicycle is black. My friend has no ___ bicycle.","We wrote ___ dictation yesterday. ___ dictation was long.","She has two ___ daughters and one son. Her son is ___ pupil.","Last year I gave my mother ___ bracelet. She liked ___ bracelet.","There's ___ cat in our garden. ___ cat is very friendly.","I bought ___ shirt and ___ jacket. ___ jacket was cheap, but ___ shirt wasn't."],
["a · a · The","— · a · a","a · The","— · The","a · The · —","a · The","— · a","a · the","a · The","a · a · The · the"]);
EX("Exercise 5. Исчисляемые и неисчисляемые","A2","Вставьте a / an, the или «—».  Countable or uncountable? Fill in a / an, the or —.",null,
["In the morning I eat ___ sandwich and drink ___ tea.","She gave me ___ cup of coffee and ___ piece of cake. ___ coffee was hot.","Do you like ___ ice cream?","He never eats ___ meat. He's ___ vegetarian.","He eats ___ vegetables, ___ fruit and ___ nuts every day.","Do you need ___ camera? — Yes, mine is broken.","Can you give me ___ piece of advice?","I'd like ___ apple and ___ glass of water.","This is ___ pineapple. ___ pineapple is delicious.","There's ___ milk in the fridge, but there are no ___ eggs.","___ money isn't everything.","We need ___ information about the trains."],
["a · —","a · a · The","—","— · a","— · — · —","a","a","an · a","a · The","— (или some) · —","—","— (или some)"]);
EX("Exercise 6. at home, at work, at school","A1–A2","Вставьте a / an или «—». Помните: at home, at work, at school — без артикля.  Fill in a / an or —.",null,
["I have two ___ sisters. My sisters are ___ students.","We are at ___ home.","My brother is not at ___ home, he is at ___ school.","My mother is at ___ work.","I am not ___ doctor.","I have no ___ sister.","He is not ___ pilot.","I have thirty-two ___ teeth.","He has ___ child.","She has two children. Her children are at ___ school.","Is your father at ___ home? — No, he is at ___ work.","Where is your brother? — He is at ___ home."],
["— · —","—","— · —","—","a","—","a","—","a","—","— · —","—"]);
EX("Exercise 7. Текст: My family","B1","Вставьте a / an, the или «—».  Fill in the gaps with a / an, the or —.",null,
"We have (1) ___ large family. My granny often tells us (2) ___ long interesting stories. My father is (3) ___ engineer. He works at (4) ___ factory. (5) ___ factory is large. My mother is (6) ___ doctor. She works at (7) ___ large hospital. She is at (8) ___ work now. My aunt is (9) ___ teacher. She works at (10) ___ school in our town. (11) ___ school is good. Now she is at (12) ___ home. She is drinking (13) ___ tea and eating (14) ___ jam. (15) ___ jam is sweet. My cousin has (16) ___ big black cat. (17) ___ cat likes (18) ___ milk.",
"1 a · 2 — · 3 an · 4 a · 5 The · 6 a · 7 a · 8 — · 9 a · 10 a (одна из школ города) · 11 The · 12 — · 13 — · 14 — (или some) · 15 The · 16 a · 17 The · 18 —");
EX("Exercise 8. a / an, the или ничего","B1","Вставьте a / an, the или «—».  Fill in a / an, the or —.",null,
["I see ___ bottle of ___ pineapple juice on ___ kitchen table.","Her son has ___ great sense of ___ humour.","We have ___ big dog. ___ dog is very clever.","This is ___ tree and that is not ___ tree. It's ___ bush.","I am ___ boy. I am ___ pupil. I study at ___ school.","My sister is at ___ work. She is ___ secretary. She works in ___ large office.","This is ___ very difficult question. I don't know ___ answer to it.","Do you see ___ little girl with ___ big ball? She is ___ pupil at our school.","There was ___ beautiful flower in this vase yesterday. Where is ___ flower now?","He is ___ best student in ___ class."],
["a · — · the","a · —","a · The","a · a · a","a · a · —","— · a · a","a · the","the (a — тоже возможно) · a · a","a · the","the · the (или his)"]);
EX("Exercise 9. Текст: There is / There are","B1","Вставьте a / an, the или «—».  Fill in the gaps with a / an, the or —.",null,
"Look into (1) ___ fridge. What can you see on (2) ___ shelves? — There is (3) ___ butter in (4) ___ butter dish. There is some sausage, but there is no (5) ___ cheese. There are (6) ___ eggs and (7) ___ apples. There is (8) ___ orange, (9) ___ lemon and some jam in (10) ___ little jar. There is (11) ___ juice in this cup. May I drink (12) ___ juice? … There is (13) ___ park behind (14) ___ hospital. There are (15) ___ beautiful trees in (16) ___ park. There are (17) ___ girls in (18) ___ yard, but I can see no (19) ___ boys. Where are (20) ___ boys? — Oh, all (21) ___ boys are playing (22) ___ football at (23) ___ stadium.",
"1 the · 2 the · 3 — (или some) · 4 the · 5 — · 6 — (или some) · 7 — (или some) · 8 an · 9 a · 10 a · 11 — (или some) · 12 the · 13 a · 14 the (наша, известная больница) · 15 — · 16 the · 17 — (или some) · 18 the · 19 — · 20 the · 21 the · 22 — · 23 the");
EX("Exercise 10. География: the или ничего?","B1","Вставьте the или «—».  Fill in the or —.",null,
["___ Volga flows into ___ Caspian Sea.","___ Mount Elbrus is the highest mountain in ___ Europe.","We sailed across ___ Atlantic Ocean.","___ Lake Baikal is the deepest lake in the world.","They crossed ___ Sahara on camels.","___ Alps are in ___ Switzerland, ___ France and ___ Italy.","I'd love to visit ___ Canary Islands.","She lives in ___ Netherlands, not far from ___ Hague.","___ United Kingdom includes ___ England and ___ Scotland.","___ Minsk is the capital of ___ Belarus.","Have you ever been to ___ USA or ___ Canada?","___ English Channel separates ___ England from ___ France.","___ Sicily is the largest island in ___ Mediterranean.","We walked along ___ Oxford Street to ___ Hyde Park."],
["The · the","— · —","the","—","the","The · — · — · —","the","the · The (The Hague)","The · — · —","— · —","the · —","The · — · —","— · the","— · —"]);
EX("Exercise 11. Текст: New Zealand","B1","Вставьте a / an, the или «—».  Fill in the gaps with a / an, the or —.",null,
"(1) ___ New Zealand is (2) ___ small country. It is situated south-east of (3) ___ Australia. Over five million (4) ___ people live in (5) ___ country. (6) ___ capital of (7) ___ New Zealand is (8) ___ Wellington. (9) ___ main language is (10) ___ English, but (11) ___ Maori is also an official language. (12) ___ climate of (13) ___ New Zealand is mild and moist. There are (14) ___ many rivers in (15) ___ country. (16) ___ longest rivers are (17) ___ Waikato and (18) ___ Clutha.",
"1 — · 2 a · 3 — · 4 — · 5 the · 6 The · 7 — · 8 — · 9 The · 10 — · 11 — · 12 The · 13 — · 14 — · 15 the · 16 The · 17 the · 18 the");
EX("Exercise 12. Текст: The USA","B1","Вставьте a / an, the или «—».  Fill in the gaps with a / an, the or —.",null,
"(1) ___ United States is (2) ___ big country. It consists of (3) ___ 50 states. (4) ___ Hawaii is (5) ___ 50th state. (6) ___ Rhode Island is (7) ___ smallest. (8) ___ capital of (9) ___ USA is (10) ___ Washington, DC. There are (11) ___ mountains in (12) ___ west and (13) ___ Great Lakes in (14) ___ north. (15) ___ most famous American river, (16) ___ Mississippi, begins in (17) ___ Minnesota and flows into (18) ___ Gulf of Mexico.",
"1 The · 2 a · 3 — · 4 — · 5 the · 6 — · 7 the · 8 The · 9 the · 10 — · 11 — · 12 the · 13 the · 14 the · 15 The · 16 the · 17 — · 18 the");
EX("Exercise 13. Особые случаи","B1–B2","Вставьте a / an, the или «—».  Fill in a / an, the or —.",null,
["She plays ___ piano and ___ tennis.","We have ___ breakfast at 8 and ___ lunch at 1.","Thank you! That was ___ delicious dinner!","___ rich should help ___ poor.","___ Smiths have invited us to dinner on ___ Saturday.","He speaks ___ Italian very well.","I'll call you ___ next week.","We arrived on Monday and ___ next day it started to snow.","This is ___ first time I've been abroad.","She is ___ only person who understands me.","We go to the swimming pool twice ___ week.","He usually goes to work by ___ bus, but today he took ___ taxi.","___ Moon goes round ___ Earth.","What ___ beautiful day! What ___ awful weather!"],
["the · —","— · —","a (прилагательное + приём пищи)","The · the","The · —","—","—","the","the","the","a","— · a","The · the","a · — (weather — неисчисляемое)"]);
EX("Exercise 14. school или the school?","B2","Вставьте the или «—». Подумайте: ЗАЧЕМ человек туда идёт?  Institution (no article) or building (the)?",null,
["My son is seven, so he goes to ___ school now.","Yesterday I went to ___ school to talk to my son's teacher.","Grandad is in ___ hospital with a broken leg. (BrE)","We went to ___ hospital to visit him.","It's late — I'm going to ___ bed.","Don't sit on ___ bed in your jeans!","He was sent to ___ prison for five years.","His wife goes to ___ prison every month to visit him.","They go to ___ church every Sunday.","Tourists came to ___ church to see its famous frescoes.","After ___ school she wants to go to ___ university.","My mum went to ___ university to discuss my exams with the dean.","What time do you usually get ___ home from ___ work?"],
["—","the","— (AmE: the)","the","—","the","—","the","—","the","— · —","the","— · —"]);
EX("Exercise 15. Достопримечательности и здания","B2","Вставьте the или «—».  Fill in the or —.",null,
["We visited ___ British Museum and ___ National Gallery.","___ St Basil's Cathedral stands in ___ Red Square.","___ Kremlin is the oldest part of ___ Moscow.","Have you seen ___ Tsar Bell?","We saw Swan Lake at ___ Bolshoi Theatre.","She always stays at ___ Ritz when she's in ___ London.","My dad reads ___ Times every morning.","Our plane lands at ___ Heathrow Airport.","___ Buckingham Palace is open to visitors in summer.","His paintings hang in ___ Tretyakov Gallery.","He studied at ___ Oxford University.","She works at ___ University of Oxford.","___ Eiffel Tower is in ___ Paris.","Let's meet outside ___ Victoria Station."],
["the · the","— · —","The · —","the","the","the · —","The","—","—","the","—","the","The · —","—"]);
EX("Exercise 16. Найдите и исправьте ошибки","B2","В каждом предложении одна ошибка с артиклем. Исправьте её.  Find and correct the mistake.",null,
["My sister is doctor.","I need an information about the trains.","The life is beautiful.","She plays a guitar in a band.","We went to the Lake Baikal last summer.","He is the most talented student in a group.","What a nice weather!","I usually have a breakfast at seven.","The Mount Everest is in the Himalayas.","I'll be back in a half an hour.","Children like the sweets.","Poor need our help.","He went to the bed at midnight.","She has a long dark hair."],
["is a doctor","some information / information","Life is beautiful.","plays the guitar","went to Lake Baikal","in the group","What nice weather!","have breakfast","Mount Everest","in half an hour (AmE also: a half hour)","like sweets","The poor need","went to bed","has long dark hair (hair — неисчисл.)"]);
EX("Exercise 17. Текст: A week in London","B2","Вставьте a / an, the или «—».  Fill in the gaps with a / an, the or —.",null,
"Last year I spent (1) ___ week in (2) ___ London. I stayed in (3) ___ small hotel near (4) ___ Thames. On (5) ___ first day I visited (6) ___ Tower of London and walked across (7) ___ Tower Bridge. (8) ___ weather was terrible, but I didn't care. In (9) ___ evening I went to (10) ___ theatre to see (11) ___ musical. (12) ___ musical was (13) ___ best I have ever seen. (14) ___ next morning I had (15) ___ breakfast in (16) ___ café in (17) ___ Covent Garden and then went shopping in (18) ___ Oxford Street. I bought (19) ___ umbrella, of course — it rained twice (20) ___ day!",
"1 a · 2 — · 3 a · 4 the · 5 the · 6 the · 7 — · 8 The · 9 the · 10 the (a — тоже возможно) · 11 a · 12 The · 13 the · 14 The · 15 — · 16 a · 17 — · 18 — · 19 an · 20 a");
EX("Exercise 18. Имена собственные: the или ничего?","B2–C1","Вставьте the или «—».  Fill in the or —.",null,
["___ University of Cambridge / ___ Cambridge University","___ Great Lakes / ___ Lake Superior","___ Himalayas / ___ Mount Kilimanjaro","___ Bahamas / ___ Jamaica","___ Czech Republic / ___ Czechia","___ North Pole / ___ Arctic","___ South America / ___ south of France","___ Middle East / ___ East Asia","___ Amazon (river) / ___ Suez Canal","___ Tower of London / ___ Tower Bridge","___ Titanic / ___ Mayflower (ships)","___ Louvre / ___ Westminster Abbey","___ Gulf Stream / ___ Hudson Bay","___ Hague / ___ Hanover"],
["the · —","the · —","the · —","the · —","the · —","the · the","— · the","the · —","the · the","the · —","the · the","the · —","the · —","The · —"]);
EX("Exercise 19. Выберите и объясните","C1","Выберите вариант и объясните выбор. Где возможны оба — объясните разницу.  Choose and explain.",null,
["(A / The) tiger is an endangered species.","Who invented (a / the) telephone?","(A / The) good teacher always listens to students.","(— / The) French are proud of their cuisine.","He's off work with (a / —) bad cold.","My uncle has (a / —) diabetes.","(A / The) Mr Jones phoned while you were out.","She's not (a / the) Anna I used to know.","They say it's (a / the) genuine Picasso.","She teaches (— / the) history, but her book is about (— / the) history of Minsk.","(— / The) unemployed often find it hard to get loans.","They elected him (a / —) captain of the team.","(— / The) children need love, but (— / the) children upstairs are asleep now.","(— / The) Russians drink a lot of tea."],
["The — вид целиком (a tiger — невозможно)","the — изобретение как класс","A — «любой хороший учитель»","The — народ целиком (-ch)","a — недомогание: a cold","— — болезнь: diabetes","A — «некий» мистер Джонс","the — «та самая» Анна","a — одна из картин Пикассо","— · the (уточнение of-фразой)","The — группа людей (the + прилаг.)","— — единственная должность после elect","— (дети вообще) · the (конкретные дети)","оба: Russians = русские вообще; the Russians = народ как целое"]);
EX("Exercise 20. Переведите на английский","C1","Переведите, обращая внимание на артикли.  Translate into English.",null,
["Жизнь — сложная штука, но жизнь моего деда была особенно трудной.","Мой брат — инженер, он работает на заводе в Минске.","Богатые становятся богаче, а бедные — беднее.","Она играет на скрипке и говорит на трёх языках.","Летом мы ездили на Байкал и поднимались на Эльбрус.","Бабушка в больнице — завтра мы навестим её в больнице.","Какая прекрасная погода! Какой прекрасный день!","Вам звонил некий мистер Браун.","Смирновы переехали в Нидерланды.","Это лучший фильм, который я когда-либо видел."],
["Life is complicated, but my grandfather's life (the life of my grandfather) was especially hard.","My brother is an engineer; he works at a factory in Minsk.","The rich get richer and the poor get poorer.","She plays the violin and speaks three languages.","In the summer we went to Lake Baikal and climbed (Mount) Elbrus.","Granny is in hospital — we'll visit her at the hospital (in hospital) tomorrow. (AmE: in the hospital)","What lovely weather! What a lovely day!","A Mr Brown phoned (called) you / for you.","The Smirnovs have moved (moved) to the Netherlands.","This is the best film I have ever seen."]);
EX("Exercise 21. Speaking","A1–C1","Ответьте развёрнуто (3–4 предложения), следя за артиклями.  Answer in full sentences.",null,
["Describe your home town: its main street, square, river and famous buildings.","Which countries, seas and mountains have you seen? Where would you like to go?","What do you do? What did you want to be as a child?","Do you play a musical instrument or a sport? How often?","What do you usually have for breakfast? Describe the best meal you've ever had.","Should the rich pay more taxes? How can we help the elderly?","What is the best film you have ever seen? What is it about?","Tell us about your school: when did you start school? Have you been back to the school since?"],
["Ответы свободные. Проверяем: улицы, площади, города — без артикля; реки и музеи — the.","география: the USA / the Alps / the Black Sea, но France / Mount Elbrus / Lake Baikal.","I'm a/an …; I wanted to be an astronaut (a/an по звуку).","play the piano / play football; twice a week.","have breakfast (без артикля), но a delicious meal / the best meal.","the rich, the elderly + глагол во мн. ч.","the best …, a film about a …, the main character.","start school (учиться) ↔ go back to the school (здание)."]);

for (const x of ex) {
  const blocks = [];
  blocks.push(P(`**${x.level}.** ${x.instr}` + (x.example ? `  Пример: ${x.example}` : "")));
  const kt = "Keys · " + x.title.split(". ")[0];
  if (Array.isArray(x.items)) {
    blocks.push({ t: "list", ordered: true, items: x.items });
    blocks.push(N("info", kt, null, x.keys.map((k, i) => `${i + 1}. ${k}`)));
  } else {
    blocks.push(P(x.items));
    blocks.push(N("info", kt, x.keys));
  }
  sections.push(S(x.title, ...blocks));
}

sections.push(S("Well done! Самопроверка",
  P("Articles — пройдено"),
  P("Самопроверка — я умею:"),
  { t: "list", ordered: false, items: [
    "выбирать a или an по звуку: a university, an hour, an MBA",
    "объяснить разницу a / the / — («один из», «тот самый», «вообще»)",
    "не ставить a с неисчисляемыми и не оставлять «голым» исчисляемое в ед. ч.",
    "правильно употреблять артикли с географическими названиями и зданиями",
    "различать go to school / go to the school и the tiger / a tiger / tigers"] }));

const out = {
  id: "06-articles", n: 6, title: "Articles", subtitle: "a / an · the · zero article",
  levels: "A1–C1", group: "Существительное и определители",
  summary: "Вы научитесь выбирать между a / an, the и нулевым артиклем: по звуку, по смыслу («один из», «тот самый», «вообще») и с именами собственными, зданиями и устойчивыми выражениями. Разберёте тонкие случаи обобщения, национальностей и болезней и закрепите всё в 21 упражнении с ключами.",
  sections
};
require("fs").writeFileSync(process.argv[2], JSON.stringify(out, null, 2) + "\n", "utf8");
