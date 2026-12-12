// Original Wordroom entries for gaps in content/{speaking,grammar,practice} and related vocabulary.
// Each row has an estimated group, two bilingual examples, and links to other headwords.
export const supplement = [];
function section(topic) {
  return (level, en, pos, ru, def, ex, exRu, second, secondRu, links, options = {}) => {
    supplement.push({ topic, level, en, pos, ru, def, examples: [{ en: ex, ru: exRu }, { en: second, ru: secondRu }],
      related: links.split(', '), ...options });
  };
}

const geo = section('Страны и языки');
// Keep adjective, person and language meanings on one card. Only count nouns take a plural.
function origin(en, place, adj, person, language, ex, exRu, second, secondRu, plural) {
  const senses = [];
  if (person) senses.push({ pos: 'noun', ru: person, def: 'a person from ' + place });
  if (language) senses.push({ pos: 'noun', ru: language, def: 'a language widely spoken in ' + place });
  geo('A2', en, 'adj', adj, 'from or connected with ' + place + ' or its people',
    ex, exRu, second, secondRu, place.replace(/^the /, '') + ', nationality' + (language ? ', language' : ''),
    { senses, ...(person && { forms: { plural: plural || en + 's' } }) });
}
origin('African', 'Africa', 'африканский', 'африканец; африканка', null,
  'We read stories by African writers.', 'Мы читали рассказы африканских писателей.',
  'She was the first African to win the prize.', 'Она стала первой африканкой, получившей эту премию.');
origin('Asian', 'Asia', 'азиатский', 'азиат; азиатка', null,
  'Which Asian countries have you visited?', 'В каких странах Азии ты побывал?',
  'The museum has a new wing for Asian art.', 'В музее открылось новое крыло азиатского искусства.');
origin('European', 'Europe', 'европейский', 'европеец; европейка', null,
  'We visited three European capitals.', 'Мы побывали в трёх европейских столицах.',
  'He was the only European on the team.', 'Он был единственным европейцем в команде.');
origin('American', 'the United States', 'американский', 'американец; американка', null,
  'Do you prefer British or American spelling?', 'Какое написание тебе привычнее, британское или американское?',
  'My aunt married an American.', 'Моя тётя вышла замуж за американца.');
origin('English', 'England', 'английский', null, 'английский язык',
  'Can you say that in English?', 'Ты можешь сказать это по-английски?',
  'We stayed in a small English village.', 'Мы остановились в маленькой английской деревне.');
origin('British', 'the United Kingdom', 'британский', null, null,
  'My son has a British passport.', 'У моего сына британский паспорт.',
  'We both love British comedy.', 'Мы оба любим британские комедии.');
origin('Russian', 'Russia', 'русский; российский', 'россиянин; россиянка', 'русский язык',
  'Do you speak Russian at home?', 'Вы дома говорите по-русски?',
  'She teaches Russian literature.', 'Она преподаёт русскую литературу.');
origin('French', 'France', 'французский', null, 'французский язык',
  'I can read French quite well.', 'Я довольно хорошо читаю по-французски.',
  'They showed a French film last night.', 'Вчера вечером показывали французский фильм.');
origin('German', 'Germany', 'немецкий', 'немец; немка', 'немецкий язык',
  'My sister is learning German.', 'Моя сестра учит немецкий язык.',
  'We bought a German car.', 'Мы купили немецкую машину.');
origin('Spanish', 'Spain', 'испанский', null, 'испанский язык',
  'I asked for directions in Spanish.', 'Я спросил дорогу по-испански.',
  'We spent a week on the Spanish coast.', 'Мы провели неделю на побережье Испании.');
origin('Italian', 'Italy', 'итальянский', 'итальянец; итальянка', 'итальянский язык',
  'There is an Italian café downstairs.', 'Внизу есть итальянское кафе.',
  'She sings in Italian.', 'Она поёт по-итальянски.');
origin('Chinese', 'China', 'китайский', null, 'китайский язык',
  'I take Chinese lessons on Fridays.', 'По пятницам у меня уроки китайского.',
  'This shop sells Chinese tea.', 'В этом магазине продают китайский чай.');
origin('Japanese', 'Japan', 'японский', 'японец; японка', 'японский язык',
  'Can you read Japanese?', 'Ты умеешь читать по-японски?',
  'We walked through a Japanese garden.', 'Мы прогулялись по японскому саду.', 'Japanese');
origin('Indian', 'India', 'индийский', 'индиец; индианка', null,
  'Would you like Indian food tonight?', 'Хочешь сегодня на ужин что-нибудь из индийской кухни?',
  'The festival opened with an Indian film.', 'Фестиваль открылся показом индийского фильма.');
origin('Canadian', 'Canada', 'канадский', 'канадец; канадка', null,
  'Can I pay in Canadian dollars?', 'Можно заплатить канадскими долларами?',
  'Our guide was a Canadian from Ottawa.', 'Нашим гидом был канадец из Оттавы.');
origin('Australian', 'Australia', 'австралийский', 'австралиец; австралийка', null,
  'I recognised her Australian accent.', 'Я узнал её австралийский акцент.',
  'Two Australians joined us for lunch.', 'За обедом к нам присоединились двое австралийцев.');
origin('Brazilian', 'Brazil', 'бразильский', 'бразилец; бразильянка', null,
  'My dad loves Brazilian music.', 'Мой папа любит бразильскую музыку.',
  'The Brazilian team scored first.', 'Сборная Бразилии первой забила гол.');
origin('Scottish', 'Scotland', 'шотландский', null, null,
  'We rented a cottage in the Scottish Highlands.', 'Мы сняли коттедж в горах Шотландии.',
  'My grandfather was Scottish.', 'Мой дедушка был шотландцем.');
origin('Irish', 'Ireland', 'ирландский', null, 'ирландский язык',
  'The signs are in Irish and English.', 'Надписи на указателях на ирландском и английском языках.',
  'She plays traditional Irish music.', 'Она исполняет традиционную ирландскую музыку.');
origin('Dutch', 'the Netherlands', 'голландский; нидерландский', null, 'нидерландский язык',
  'Our neighbours speak Dutch.', 'Наши соседи говорят по-нидерландски.',
  'I bought a Dutch bike.', 'Я купил голландский велосипед.');
origin('Greek', 'Greece', 'греческий', 'грек; гречанка', 'греческий язык',
  'We took a ferry to a Greek island.', 'Мы добрались до одного из греческих островов на пароме.',
  'My mum taught me Greek.', 'Мама научила меня греческому языку.');
origin('Portuguese', 'Portugal', 'португальский', 'португалец; португалка', 'португальский язык',
  'They speak Portuguese in Brazil.', 'В Бразилии говорят по-португальски.',
  'I brought home some Portuguese cheese.', 'Я привёз домой португальский сыр.', 'Portuguese');
origin('Belarusian', 'Belarus', 'белорусский', 'белорус; белоруска', 'белорусский язык',
  'We read a poem in Belarusian.', 'Мы прочитали стихотворение на белорусском языке.',
  'She collects Belarusian folk songs.', 'Она собирает белорусские народные песни.');
origin('Georgian', 'Georgia', 'грузинский', 'грузин; грузинка', 'грузинский язык',
  'We found a Georgian bakery nearby.', 'Мы нашли поблизости грузинскую пекарню.',
  'He can write his name in Georgian.', 'Он умеет писать своё имя по-грузински.');
origin('Thai', 'Thailand', 'тайский', 'таец; тайка', 'тайский язык',
  'We ordered Thai food.', 'Мы заказали тайскую еду.',
  'She taught me to count in Thai.', 'Она научила меня считать по-тайски.');
origin('Czech', 'the Czech Republic', 'чешский', 'чех; чешка', 'чешский язык',
  'He translated the book into Czech.', 'Он перевёл книгу на чешский язык.',
  'I like Czech glass.', 'Мне нравится чешское стекло.');
origin('Swiss', 'Switzerland', 'швейцарский', 'швейцарец; швейцарка', null,
  'How much is that in Swiss francs?', 'Сколько это в швейцарских франках?',
  'We went hiking in the Swiss Alps.', 'Мы ходили в поход в Швейцарских Альпах.', 'Swiss');
origin('Korean', 'Korea', 'корейский', 'кореец; кореянка', 'корейский язык',
  'She watches Korean dramas.', 'Она смотрит корейские сериалы.',
  'I know a few words of Korean.', 'Я знаю несколько слов по-корейски.');
origin('Danish', 'Denmark', 'датский', null, 'датский язык',
  'My cousin studies Danish.', 'Мой двоюродный брат изучает датский язык.',
  'The exhibition features Danish furniture.', 'На выставке представлена датская мебель.');
geo('A2', 'Arabic', 'noun', 'арабский язык', 'a language spoken in many parts of North Africa and the Middle East',
  'Can you read Arabic?', 'Ты умеешь читать по-арабски?',
  'I love Arabic poetry.', 'Я люблю арабскую поэзию.', 'language, Africa',
  { senses: [{ pos: 'adj', ru: 'арабский', def: 'connected with the Arabic language or its literature' }] });

const travel = section('Путешествия и транспорт');
travel('B2', 'off-peak', 'adj', 'внепиковый; действующий вне часов пик', 'available or happening when fewer people travel or use a service',
  'Are off-peak tickets cheaper?', 'Билеты на поезда вне часов пик стоят дешевле?',
  'We save money by travelling off-peak.', 'Мы экономим, когда ездим не в часы пик.', 'peak, fare, rush hour, ticket',
  { ipa: 'ˌɒfˈpiːk', variants: ['off peak'], senses: [{ pos: 'adv', ru: 'не в часы пик', def: 'at a time when demand is low' }] });
travel('A2', 'check-in', 'noun', 'регистрация на рейс; заселение в отель', 'the process of registering for a flight or a stay at a hotel',
  'What time does check-in close?', 'Во сколько заканчивается регистрация на рейс?',
  'The hotel offers early check-in.', 'В отеле можно заселиться пораньше.', 'airport, hotel, flight', { forms: { plural: 'check-ins' } });
travel('A2', 'one-way', 'adj', 'в одну сторону; с односторонним движением', 'allowing travel in only one direction',
  'I need a one-way ticket to Leeds.', 'Мне нужен билет до Лидса в одну сторону.',
  'This is a one-way street.', 'На этой улице одностороннее движение.', 'ticket, return ticket, street');
travel('B1', 'carry-on', 'noun', 'ручная кладь', 'a bag you can take into the passenger area of a plane',
  'My laptop is in my carry-on.', 'Ноутбук у меня в ручной клади.',
  'Does this bag count as a carry-on?', 'Эта сумка считается ручной кладью?', 'luggage, baggage, flight', { forms: { plural: 'carry-ons' } });
travel('B1', 'all-inclusive', 'adj', 'по системе «всё включено»', 'including meals, drinks and other services in the price',
  'We booked an all-inclusive holiday.', 'Мы забронировали тур по системе «всё включено».',
  'Is the price all-inclusive?', 'В эту цену всё входит?', 'hotel, holiday, price');
travel('B2', 'non-refundable', 'adj', 'невозвратный', 'paid on the condition that you cannot get your money back',
  'The cheapest tickets are non-refundable.', 'Самые дешёвые билеты невозвратные.',
  'They asked for a non-refundable deposit.', 'Они попросили внести невозвратный задаток.', 'refund, deposit, ticket', { variants: ['nonrefundable'] });
travel('B1', 'self-catering', 'adj', 'с возможностью готовить самостоятельно', 'providing a kitchen so holiday guests can cook their own meals',
  'We rented a self-catering flat.', 'Мы сняли квартиру с кухней, чтобы готовить самим.',
  'Are the cottages self-catering?', 'В этих домиках можно готовить самим?', 'kitchen, holiday, cottage');
travel('B1', 'off-season', 'noun', 'низкий сезон; межсезонье', 'the time of year when a place gets fewer visitors or a sport takes a break',
  'Rooms cost less in the off-season.', 'В низкий сезон номера стоят дешевле.',
  'The team trains here in the off-season.', 'В межсезонье команда тренируется здесь.', 'season, holiday, tourist');
travel('B1', 'must-see', 'noun', 'то, что стоит увидеть', 'a place or show that is especially worth seeing',
  'The old town is a must-see.', 'Старый город обязательно стоит увидеть.',
  'This film is a must-see for jazz fans.', 'Поклонникам джаза обязательно стоит посмотреть этот фильм.', 'sight, attraction, visit');
travel('B2', 'touristy', 'adj', 'переполненный туристами; рассчитанный на туристов', 'attracting lots of tourists, often in a way that spoils the atmosphere',
  'The beach was too touristy for us.', 'На пляже для нас было слишком много туристов.',
  'Can we eat somewhere less touristy?', 'Может, поедим там, где поменьше туристов?', 'tourist, tourism, resort');
travel('B2', 'staycation', 'noun', 'отпуск дома или рядом с домом', 'a holiday spent at home or close to where you live',
  'We had a staycation this summer.', 'Этим летом мы провели отпуск дома.',
  'A staycation gave us time to explore our town.', 'За отпуск дома мы успели получше узнать свой город.', 'holiday, vacation, home', { forms: { plural: 'staycations' } });
travel('B1', 'satnav', 'noun', 'навигатор', 'a device or app that uses satellites to show you the way',
  'Our satnav took us down a narrow lane.', 'Навигатор завёл нас в узкий переулок.',
  'Put the address into the satnav.', 'Введи адрес в навигатор.', 'map, route, satellite', { variants: ['sat nav', 'sat-nav'] });
travel('B1', 'car-free', 'adj', 'закрытый для автомобилей; без машин', 'free of cars or closed to car traffic',
  'The city centre is car-free on Sundays.', 'По воскресеньям центр города закрыт для машин.',
  'We spent a week on a car-free island.', 'Мы провели неделю на острове без машин.', 'traffic, pedestrian, car');
travel('B2', 'bumper-to-bumper', 'adj', 'плотный, машина к машине', 'with cars so close together that they can hardly move',
  'We got stuck in bumper-to-bumper traffic.', 'Мы застряли в плотном потоке машин.',
  'There was bumper-to-bumper traffic all the way home.', 'Всю дорогу домой машины еле ползли одна за другой.', 'traffic, car, rush hour');
travel('B1', 'door-to-door', 'adj', 'от двери до двери', 'going directly from one address to another',
  'The hotel offers a door-to-door service.', 'Отель предлагает трансфер от двери до двери.',
  'How much is door-to-door delivery?', 'Сколько стоит доставка до двери?', 'delivery, transport, service');
travel('A2', 'five-star', 'adj', 'пятизвёздочный', 'given five stars as a sign of excellent quality',
  'We stayed at a five-star hotel.', 'Мы остановились в пятизвёздочном отеле.',
  'The tour got a five-star review.', 'В отзыве экскурсии поставили пять звёзд.', 'hotel, rating, star');
travel('B2', 'rip-off', 'noun', 'обдираловка; обман', 'something that costs far more than it is worth',
  'Ten pounds for a coffee is a rip-off.', 'Десять фунтов за кофе — это обдираловка.',
  'That tour was a complete rip-off.', 'На этой экскурсии нас просто ободрали.', 'price, expensive, cheat', { forms: { plural: 'rip-offs' }, variants: ['ripoff'] });

const daily = section('Повседневная жизнь');
daily('A2', 'surname', 'noun', 'фамилия', 'the part of your name that you usually share with your family',
  'How do you spell your surname?', 'Как пишется твоя фамилия?',
  'We have the same surname.', 'У нас одинаковая фамилия.', 'name, family', { forms: { plural: 'surnames' } });
daily('A2', 'starter', 'noun', 'закуска; первое блюдо', 'a small dish served before the main course',
  'I had soup as a starter.', 'На первое я взял суп.',
  'Shall we share a starter?', 'Возьмём одну закуску на двоих?', 'meal, menu, restaurant', { forms: { plural: 'starters' } });
daily('B1', 'gluten-free', 'adj', 'безглютеновый; без глютена', 'made without gluten, a protein found in wheat and some other grains',
  'Do you have gluten-free bread?', 'У вас есть безглютеновый хлеб?',
  'Is this cake gluten-free?', 'Этот торт без глютена?', 'bread, wheat, diet');
daily('B1', 'contactless', 'adj', 'бесконтактный', 'allowing payment by holding a card or phone near a reader',
  'Do you take contactless payments?', 'У вас можно заплатить бесконтактно?',
  'I use a contactless card on the bus.', 'В автобусе я плачу бесконтактной картой.', 'payment, card, bank');
daily('B1', 'self-checkout', 'noun', 'касса самообслуживания', 'a checkout where customers scan and pay for their own shopping',
  'I used the self-checkout.', 'Я воспользовался кассой самообслуживания.',
  'There was a queue at the self-checkout.', 'К кассе самообслуживания выстроилась очередь.', 'shop, supermarket, payment', { forms: { plural: 'self-checkouts' } });
daily('B1', 'lie-in', 'noun', 'возможность поспать подольше', 'a morning when you stay in bed longer than usual',
  'I had a lie-in on Sunday.', 'В воскресенье я поспал подольше.',
  'We rarely get a lie-in now.', 'Теперь нам редко удаётся поспать подольше.', 'sleep, morning, bed', { forms: { plural: 'lie-ins' } });
daily('B1', 'get-together', 'noun', 'встреча; посиделки', 'an informal meeting of friends or relatives',
  'We had a family get-together on Sunday.', 'В воскресенье мы собрались всей семьёй.',
  'Are you coming to the get-together?', 'Ты придёшь на посиделки?', 'meeting, party, family', { forms: { plural: 'get-togethers' } });
daily('B1', 'in-laws', 'noun', 'родственники мужа или жены', 'the family of your husband or wife',
  'My in-laws live nearby.', 'Родители моей жены живут неподалёку.',
  'We spent the weekend with my in-laws.', 'Выходные мы провели у родных мужа.', 'relative, family, marriage');
daily('B1', 'tenant', 'noun', 'арендатор; квартиросъёмщик', 'someone who pays rent to use a flat, building or piece of land',
  'The new tenant moves in tomorrow.', 'Новый жилец въезжает завтра.',
  'Each tenant has a key.', 'У каждого квартиросъёмщика есть ключ.', 'rent, landlord, tenancy', { forms: { plural: 'tenants' } });
daily('B2', 'tenancy', 'noun', 'аренда жилья; срок аренды', 'the right to rent a property or the period you rent it for',
  'Our tenancy ends in June.', 'Срок аренды у нас заканчивается в июне.',
  'Read the tenancy agreement carefully.', 'Внимательно прочитай договор аренды жилья.', 'tenant, rent, landlord', { forms: { plural: 'tenancies' } });
daily('B1', 'high-rise', 'adj', 'высотный; многоэтажный', 'having many floors above ground level',
  'We live in a high-rise building.', 'Мы живём в высотном доме.',
  'High-rise flats line the river.', 'Вдоль реки стоят многоэтажные жилые дома.', 'building, tower, flat');
daily('B1', 'open-plan', 'adj', 'открытой планировки', 'having few or no walls between different areas inside',
  'We have an open-plan kitchen.', 'У нас кухня открытой планировки.',
  'The open-plan office gets noisy.', 'В офисе без перегородок бывает шумно.', 'office, room, space');
daily('B2', 'semi-detached', 'adj', 'с общей стеной с соседним домом', 'joined to one other house by a shared wall',
  'They bought a semi-detached house.', 'Они купили половину дома на две семьи.',
  'Is the house detached or semi-detached?', 'Дом стоит отдельно или у него общая стена с соседним?', 'house, wall, home');
daily('B1', 'built-in', 'adj', 'встроенный', 'included as part of something when it is made',
  'The bedroom has a built-in wardrobe.', 'В спальне есть встроенный шкаф.',
  'My laptop has a built-in camera.', 'В моём ноутбуке есть встроенная камера.', 'furniture, equipment, feature');
daily('B2', 'break-in', 'noun', 'взлом; кража со взломом', 'an act of entering a building by force, usually to steal something',
  'There was a break-in at the shop.', 'В магазин проникли грабители.',
  'Our neighbour reported the break-in.', 'Наш сосед сообщил о взломе.', 'theft, crime, burglary', { forms: { plural: 'break-ins' } });
daily('B1', 'passer-by', 'noun', 'прохожий', 'someone walking past a particular place',
  'A passer-by helped me find the station.', 'Прохожий помог мне найти вокзал.',
  'Two passers-by stopped to help.', 'Двое прохожих остановились, чтобы помочь.', 'pedestrian, street, walk', { forms: { plural: 'passers-by' }, variants: ['passerby'] });

function place(en, ru, def, link, ex, exRu, second, secondRu, variants) {
  geo('A1', en, 'noun', ru, def, ex, exRu, second, secondRu, link, { variants });
}
place('Africa', 'Африка', 'the continent south of Europe across the Mediterranean Sea', 'African, continent, Europe',
  'My aunt works in East Africa.', 'Моя тётя работает в Восточной Африке.',
  'Can you find Africa on the map?', 'Ты можешь найти Африку на карте?');
place('Europe', 'Европа', 'the continent west of Asia and north of Africa', 'European, continent, Asia',
  'We travelled across Europe by train.', 'Мы проехали через Европу на поезде.',
  'Have you ever been to Europe?', 'Ты когда-нибудь был в Европе?');
place('Asia', 'Азия', 'the largest continent, east of Europe', 'Asian, continent, Europe',
  'They spent a month in Asia.', 'Они провели месяц в Азии.',
  'Our next trip is to Central Asia.', 'В следующий раз мы поедем в Центральную Азию.');
place('England', 'Англия', 'the part of the United Kingdom that includes London', 'English, United Kingdom, London',
  'We live in the north of England.', 'Мы живём на севере Англии.',
  'My brother moved to England.', 'Мой брат переехал в Англию.');
place('Scotland', 'Шотландия', 'the northern part of Great Britain', 'Scottish, United Kingdom, England',
  'Have you been to Scotland?', 'Ты бывал в Шотландии?',
  'It snowed in Scotland last night.', 'Прошлой ночью в Шотландии шёл снег.');
place('United Kingdom', 'Соединённое Королевство; Великобритания', 'the country made up of England, Scotland, Wales and Northern Ireland', 'British, England, Scotland',
  'She studies in the United Kingdom.', 'Она учится в Великобритании.',
  'Is Wales part of the United Kingdom?', 'Уэльс входит в состав Соединённого Королевства?', ['UK', 'the UK', 'the United Kingdom']);
place('United States', 'Соединённые Штаты Америки; США', 'a country in North America made up of fifty states', 'American, Canada, country',
  'He grew up in the United States.', 'Он вырос в США.',
  'They flew to the United States in May.', 'В мае они улетели в Соединённые Штаты.', ['USA', 'the USA', 'the United States', 'United States of America']);
place('London', 'Лондон', 'the capital of the United Kingdom', 'England, capital, city',
  'When does the train leave for London?', 'Когда отправляется поезд в Лондон?',
  'My sister lives in London.', 'Моя сестра живёт в Лондоне.');
place('Paris', 'Париж', 'the capital of France', 'France, capital, city',
  'We spent a weekend in Paris.', 'Мы провели выходные в Париже.',
  'The next train goes to Paris.', 'Следующий поезд идёт в Париж.');
place('Rome', 'Рим', 'the capital of Italy', 'Italy, capital, city',
  'Our flight to Rome was late.', 'Наш рейс в Рим задержали.',
  'What did you see in Rome?', 'Что ты посмотрел в Риме?');
place('Minsk', 'Минск', 'the capital of Belarus', 'Belarus, capital, city',
  'I was born in Minsk.', 'Я родился в Минске.',
  'How far is it from here to Minsk?', 'Сколько отсюда до Минска?');
place('Moscow', 'Москва', 'the capital of Russia', 'Russia, capital, city',
  'My train arrives in Moscow at noon.', 'Мой поезд прибывает в Москву в полдень.',
  'Is it cold in Moscow today?', 'Сегодня в Москве холодно?');
place('Russia', 'Россия', 'a country in Eastern Europe and northern Asia', 'Russian, Moscow, country',
  'She lives in the south of Russia.', 'Она живёт на юге России.',
  'We travelled across Russia by train.', 'Мы проехали через всю Россию на поезде.');
place('Belarus', 'Беларусь; Белоруссия', 'a country in Eastern Europe whose capital is Minsk', 'Belarusian, Minsk, Europe',
  'My grandparents live in Belarus.', 'Мои бабушка и дедушка живут в Беларуси.',
  'We drove across Belarus.', 'Мы проехали через всю Беларусь.');
place('France', 'Франция', 'a country in Western Europe whose capital is Paris', 'French, Paris, Europe',
  'We went camping in France.', 'Мы ездили во Францию отдыхать с палатками.',
  'This cheese comes from France.', 'Этот сыр из Франции.');
place('Germany', 'Германия', 'a country in Central Europe whose capital is Berlin', 'German, country, Europe',
  'Our friends moved to Germany.', 'Наши друзья переехали в Германию.',
  'Was this bike made in Germany?', 'Этот велосипед сделали в Германии?');
place('Italy', 'Италия', 'a country in Southern Europe whose capital is Rome', 'Italian, Rome, Europe',
  'I went to Italy last spring.', 'Прошлой весной я ездил в Италию.',
  'She sent us a postcard from Italy.', 'Она прислала нам открытку из Италии.');
place('Spain', 'Испания', 'a country in southwestern Europe whose capital is Madrid', 'Spanish, Portugal, Europe',
  'They spend every summer in Spain.', 'Они каждое лето проводят в Испании.',
  'These oranges come from Spain.', 'Эти апельсины из Испании.');
place('Portugal', 'Португалия', 'a country on the Atlantic coast of Europe, west of Spain', 'Portuguese, Spain, Europe',
  'We rented a car in Portugal.', 'Мы взяли машину напрокат в Португалии.',
  'Are you flying to Portugal tomorrow?', 'Ты завтра летишь в Португалию?');
place('Ireland', 'Ирландия', 'an island west of Great Britain and the country covering most of it', 'Irish, island, Europe',
  'We took a ferry to Ireland.', 'Мы отправились в Ирландию на пароме.',
  'He grew up in the west of Ireland.', 'Он вырос на западе Ирландии.');
place('Netherlands', 'Нидерланды; Голландия', 'a country in northwestern Europe whose capital is Amsterdam', 'Dutch, Europe, country',
  'We cycled across the Netherlands.', 'Мы проехали через Нидерланды на велосипедах.',
  'She works in the Netherlands.', 'Она работает в Нидерландах.', ['the Netherlands']);
place('Greece', 'Греция', 'a country in southeastern Europe whose capital is Athens', 'Greek, Europe, island',
  'We spent our holiday in Greece.', 'Мы провели отпуск в Греции.',
  'Have you ever sailed around Greece?', 'Ты когда-нибудь плавал вдоль берегов Греции?');
place('Switzerland', 'Швейцария', 'a country in Central Europe known for its mountains and lakes', 'Swiss, Europe, mountain',
  'We went skiing in Switzerland.', 'Мы ездили кататься на лыжах в Швейцарию.',
  'Does this train stop in Switzerland?', 'Этот поезд делает остановки в Швейцарии?');
place('China', 'Китай', 'a country in East Asia whose capital is Beijing', 'Chinese, Asia, country',
  'We ordered tea from China.', 'Мы заказали чай из Китая.',
  'My uncle taught English in China.', 'Мой дядя преподавал английский в Китае.');
place('Japan', 'Япония', 'an island country in East Asia whose capital is Tokyo', 'Japanese, Asia, island',
  'I want to visit Japan in spring.', 'Я хочу побывать в Японии весной.',
  'This camera was made in Japan.', 'Эта камера сделана в Японии.');
place('India', 'Индия', 'a country in South Asia whose capital is New Delhi', 'Indian, Asia, country',
  'Her family comes from India.', 'Её семья родом из Индии.',
  'He spent a year in India.', 'Он провёл год в Индии.');
place('Thailand', 'Таиланд', 'a country in Southeast Asia whose capital is Bangkok', 'Thai, Asia, country',
  'We travelled around Thailand by bus.', 'Мы путешествовали по Таиланду на автобусе.',
  'When did you get back from Thailand?', 'Когда ты вернулся из Таиланда?');
place('Canada', 'Канада', 'a country in North America whose capital is Ottawa', 'Canadian, United States, country',
  'My cousins live in Canada.', 'Мои двоюродные братья живут в Канаде.',
  'We flew to Canada in July.', 'В июле мы полетели в Канаду.');
place('Brazil', 'Бразилия', 'the largest country in South America', 'Brazilian, Portuguese, country',
  'She grew up in Brazil.', 'Она выросла в Бразилии.',
  'This coffee comes from Brazil.', 'Этот кофе из Бразилии.');
place('Australia', 'Австралия', 'a country and continent between the Indian and Pacific oceans', 'Australian, continent, country',
  'December is a summer month in Australia.', 'В Австралии декабрь — летний месяц.',
  'My best friend moved to Australia.', 'Мой лучший друг переехал в Австралию.');

const study = section('Учёба и работа');
study('B1', 'warm-up', 'noun', 'разминка', 'a short activity that prepares you for a lesson, performance or exercise',
  'We started with a quick warm-up.', 'Мы начали с короткой разминки.',
  'This game makes a good warm-up.', 'Эта игра хорошо подходит для разминки.', 'exercise, practice, lesson', { forms: { plural: 'warm-ups' }, variants: ['warmup'] });
study('B1', 'follow-up', 'adj', 'дополнительный; повторный', 'done after something else to get more information or check progress',
  'Can I ask a follow-up question?', 'Можно задать уточняющий вопрос?',
  'We booked a follow-up appointment.', 'Мы записались на повторный приём.', 'question, meeting, appointment',
  { senses: [{ pos: 'noun', ru: 'продолжение; последующая проверка', def: 'a further action or check after an earlier one' }], forms: { plural: 'follow-ups' } });
study('B1', 'problem-solving', 'noun', 'решение проблем; решение задач', 'the process of finding ways to deal with difficulties',
  'This job requires good problem-solving skills.', 'На этой работе важно уметь решать проблемы.',
  'We practised problem-solving in pairs.', 'Мы тренировались решать задачи в парах.', 'problem, solution, skill');
study('B2', 'trade-off', 'noun', 'компромисс; уступка в одном ради другого', 'a choice in which you give up one advantage to gain another',
  'There is a trade-off between speed and accuracy.', 'Приходится искать компромисс между скоростью и точностью.',
  'For me, the shorter commute is worth the trade-off.', 'Ради более короткой дороги на работу я готов на такой компромисс.', 'choice, compromise, balance', { forms: { plural: 'trade-offs' }, variants: ['tradeoff'] });
study('B1', 'hands-on', 'adj', 'практический', 'involving direct experience of doing something yourself',
  'I need more hands-on experience.', 'Мне нужно больше практического опыта.',
  'The course includes hands-on training.', 'В курс входят практические занятия.', 'practice, experience, training');
study('B1', 'self-employed', 'adj', 'работающий на себя', 'working for yourself instead of for an employer',
  'My dad is self-employed.', 'Мой папа работает на себя.',
  'She became self-employed last year.', 'В прошлом году она начала работать на себя.', 'business, employer, work');
study('B1', 'self-taught', 'adj', 'научившийся самостоятельно; самоучка', 'having learned a skill without a teacher',
  'He is a self-taught musician.', 'Он музыкант-самоучка.',
  'Most of our designers are self-taught.', 'Большинство наших дизайнеров учились самостоятельно.', 'learn, skill, teacher');
study('B2', 'all-nighter', 'noun', 'бессонная ночь за работой или учёбой', 'a whole night spent working or studying instead of sleeping',
  'I pulled an all-nighter to finish my essay.', 'Я всю ночь не спал, чтобы дописать эссе.',
  'I need a nap after that all-nighter.', 'После бессонной ночи за работой мне нужно вздремнуть.', 'night, sleep, study', { forms: { plural: 'all-nighters' } });
study('B1', 'double-check', 'verb', 'перепроверять', 'to check something again to make sure it is correct',
  'Please double-check the address.', 'Пожалуйста, перепроверь адрес.',
  'Let me double-check the figures.', 'Дай мне ещё раз проверить цифры.', 'check, verify, mistake',
  { forms: { past: 'double-checked', pp: 'double-checked', ing: 'double-checking', third: 'double-checks' } });
study('B1', 'runner-up', 'noun', 'участник, занявший второе место', 'the person or team that finishes second in a competition',
  'The runner-up won a silver medal.', 'Участник, занявший второе место, получил серебряную медаль.',
  'Our team finished as runner-up.', 'Наша команда заняла второе место.', 'winner, competition, prize', { forms: { plural: 'runners-up' } });
study('B1', 'real-life', 'adj', 'из реальной жизни', 'taken from actual events or everyday experience',
  'Can you give a real-life example?', 'Можешь привести пример из жизни?',
  'The film is based on a real-life story.', 'В основу фильма легла реальная история.', 'example, life, reality');
study('B2', 'back-to-back', 'adj', 'идущий подряд; без перерыва', 'happening one after another with no break',
  'I have back-to-back meetings today.', 'У меня сегодня встречи одна за другой.',
  'We played two back-to-back games.', 'Мы сыграли две игры подряд.', 'meeting, schedule, consecutive');
study('B2', 'rota', 'noun', 'график дежурств; график смен', 'a list showing when each person must do a particular job',
  'Who is on the cleaning rota today?', 'Чья сегодня очередь убираться по графику?',
  'The new rota starts on Monday.', 'Новый график смен вступает в силу в понедельник.', 'schedule, shift, duty', { forms: { plural: 'rotas' } });

const grammar = section('Язык и грамматика');
grammar('A2', 'modal', 'adj', 'модальный', 'describing a verb like can or must that expresses ability, possibility or necessity',
  'Can is a modal verb.', 'Can — модальный глагол.',
  'Which modal verb fits here?', 'Какой модальный глагол здесь подходит?', 'verb, grammar, auxiliary',
  { senses: [{ pos: 'noun', ru: 'модальный глагол', def: 'a verb such as can, may or must' }], forms: { plural: 'modals' } });
grammar('B1', 'gerund', 'noun', 'герундий', 'an English verb form ending in -ing that functions like a noun',
  'In “Swimming is fun”, “swimming” is a gerund.', 'В предложении «Swimming is fun» слово «swimming» — герундий.',
  'Use a gerund after “enjoy”.', 'После enjoy ставь герундий.', 'verb, noun, infinitive', { forms: { plural: 'gerunds' } });
grammar('B1', 'phrasal', 'adj', 'фразовый', 'relating to a phrase or a combination of words',
  '“Give up” is a phrasal verb.', 'Give up — фразовый глагол.',
  'We learnt three new phrasal verbs.', 'Мы выучили три новых фразовых глагола.', 'phrase, verb, particle');
grammar('B1', 'uncountable', 'adj', 'неисчисляемый', 'describing a noun that is not usually used with a number or in the plural',
  '“Advice” is uncountable in English.', 'В английском языке advice — неисчисляемое существительное.',
  'Can you find the uncountable noun?', 'Можешь найти неисчисляемое существительное?', 'noun, plural, grammar');
grammar('B2', 'stative', 'adj', 'обозначающий состояние; статический', 'describing a state rather than an action',
  '“Know” is a stative verb.', 'Know — глагол состояния.',
  'Some verbs have both stative and dynamic meanings.', 'Некоторые глаголы могут обозначать и состояние, и действие.', 'verb, state, action');
grammar('B1', 'exclamatory', 'adj', 'восклицательный', 'expressing a strong feeling such as surprise or delight',
  'We read the exclamatory sentences aloud.', 'Мы прочитали восклицательные предложения вслух.',
  'Her tone was exclamatory.', 'Она говорила с восклицательной интонацией.', 'sentence, surprise, tone');
grammar('B2', 'homophone', 'noun', 'омофон', 'a word that sounds the same as another word with a different meaning',
  '“Sea” is a homophone of “see”.', 'Sea и see — омофоны.',
  'Can you think of another homophone of “to”?', 'Можешь придумать ещё одно слово, которое звучит как to?', 'sound, pronunciation, spelling', { forms: { plural: 'homophones' } });
grammar('B2', 'quantifier', 'noun', 'слово, обозначающее количество; квантификатор', 'a word or phrase such as many or a few that shows quantity',
  'Choose a quantifier for each noun.', 'Подбери к каждому существительному слово, обозначающее количество.',
  '“Several” is a quantifier.', 'Several — слово, обозначающее количество.', 'quantity, noun, number', { forms: { plural: 'quantifiers' } });
grammar('B2', 'schwa', 'noun', 'шва; нейтральный гласный звук', 'the weak vowel sound /ə/ at the beginning of the English word about',
  'The first vowel in “about” is a schwa.', 'Первый гласный в слове about — звук шва.',
  'Listen for the schwa in “sofa”.', 'Прислушайся к звуку шва в слове sofa.', 'sound, vowel, pronunciation');
grammar('B1', 'non-defining', 'adj', 'описательный; дающий дополнительную информацию', 'giving extra information without identifying which person or thing is meant',
  'We use commas around a non-defining relative clause.', 'Описательное определительное придаточное мы выделяем запятыми.',
  'Is this clause defining or non-defining?', 'Это придаточное уточняет, о ком идёт речь, или просто добавляет информацию?', 'clause, comma, grammar');
study('B2', 'double-edged', 'adj', 'обоюдоострый; имеющий и плюсы, и минусы', 'having both helpful and harmful effects',
  'Working from home can be a double-edged sword.', 'Работа из дома может оказаться палкой о двух концах.',
  'Fame is a double-edged sword.', 'Слава — палка о двух концах.', 'advantage, disadvantage, effect');

const tech = section('Технологии и общение');
tech('A1', 'Wi-Fi', 'noun', 'вайфай; беспроводная сеть', 'a way of connecting devices to a network without wires',
  'What is the Wi-Fi password?', 'Какой пароль от вайфая?',
  'Is there free Wi-Fi on the train?', 'В поезде есть бесплатный вайфай?', 'internet, network, wireless', { ipa: 'ˈwaɪ faɪ', variants: ['wifi'] });
tech('B1', 'tech', 'noun', 'технологии; техника', 'technology, especially computers and electronic equipment',
  'My sister works in tech.', 'Моя сестра работает в сфере технологий.',
  'I need help with the tech side of things.', 'Мне нужна помощь с технической стороной дела.', 'technology, computer, equipment');
tech('B1', 'spam', 'noun', 'спам; нежелательная почта', 'unwanted messages sent to many people at once',
  'Check your spam folder.', 'Проверь папку со спамом.',
  'Most of my email is spam.', 'Большая часть моей почты — спам.', 'email, message, internet');
tech('B1', 'e-book', 'noun', 'электронная книга', 'a book you read on a screen',
  'Can I buy this as an e-book?', 'Можно купить эту книгу в электронном виде?',
  'I downloaded an e-book for the trip.', 'Я скачал электронную книгу в дорогу.', 'book, read, screen', { variants: ['ebook'], forms: { plural: 'e-books' } });
tech('B2', 'clickbait', 'noun', 'кликбейт; заголовок-приманка', 'a headline or picture designed to make people click, often by misleading them',
  'The headline was just clickbait.', 'Заголовок оказался обычным кликбейтом.',
  'I try to avoid clickbait.', 'Я стараюсь не открывать статьи с кликбейтными заголовками.', 'headline, link, news', { ipa: 'ˈklɪkbeɪt' });
tech('B2', 'tech-savvy', 'adj', 'хорошо разбирающийся в технике', 'good at using computers and other modern technology',
  'My grandma is quite tech-savvy.', 'Моя бабушка неплохо разбирается в технике.',
  'You do not need to be tech-savvy to use this app.', 'Чтобы пользоваться этим приложением, не нужно разбираться в технике.', 'tech, computer, skill');
tech('B2', 'binge-watch', 'verb', 'смотреть запоем', 'to watch several episodes of a series one after another',
  'We often binge-watch detective shows.', 'Мы часто смотрим детективные сериалы запоем.',
  'I could binge-watch this series all weekend.', 'Я бы мог все выходные смотреть этот сериал без остановки.', 'series, episode, television',
  { forms: { third: 'binge-watches', past: 'binge-watched', pp: 'binge-watched', ing: 'binge-watching' } });
tech('B1', 'sci-fi', 'noun', 'научная фантастика', 'stories about imaginary worlds, future technology or space travel',
  'Do you read sci-fi?', 'Ты читаешь научную фантастику?',
  'We watched a sci-fi film.', 'Мы посмотрели научно-фантастический фильм.', 'science, fiction, film', { ipa: 'ˈsaɪ faɪ' });
tech('B2', 'page-turner', 'noun', 'увлекательная книга', 'a book so exciting that you want to keep reading',
  'Her new novel is a real page-turner.', 'От её нового романа невозможно оторваться.',
  'I need a good page-turner for the flight.', 'Мне нужна увлекательная книга на время полёта.', 'novel, book, read', { forms: { plural: 'page-turners' } });

const people = section('Люди и отношения');
people('B1', 'laid-back', 'adj', 'спокойный; непринуждённый', 'relaxed and unlikely to worry about small problems',
  'Our new teacher is very laid-back.', 'Наш новый учитель очень спокойный.',
  'I like the laid-back atmosphere here.', 'Мне нравится здешняя непринуждённая атмосфера.', 'calm, relaxed, easy');
people('B1', 'close-knit', 'adj', 'сплочённый; дружный', 'closely connected and ready to help one another',
  'We are a close-knit family.', 'У нас дружная семья.',
  'It is a small, close-knit community.', 'Это небольшое сплочённое сообщество.', 'family, community, friend');
people('B2', 'down-to-earth', 'adj', 'практичный; простой в общении', 'practical, sensible and easy to talk to',
  'She gives down-to-earth advice.', 'Она даёт практичные советы.',
  'He is famous but very down-to-earth.', 'Он знаменит, но с ним очень легко общаться.', 'practical, sensible, friendly');
people('B1', 'open-minded', 'adj', 'открытый новому; непредубеждённый', 'willing to consider unfamiliar ideas and different opinions',
  'Try to stay open-minded.', 'Постарайся сохранять непредвзятость.',
  'My parents are open-minded about my plans.', 'Родители готовы без предубеждений обсудить мои планы.', 'opinion, idea, attitude');
people('B1', 'worn-out', 'adj', 'изнурённый; изношенный', 'very tired or damaged by long use',
  'The worn-out runners sat down on the grass.', 'Обессиленные бегуны сели на траву.',
  'I threw away my worn-out shoes.', 'Я выбросил свои изношенные ботинки.', 'tired, exhausted, wear');
people('B2', 'let-down', 'noun', 'разочарование', 'something that turns out worse than you hoped',
  'The ending was a real let-down.', 'Концовка меня очень разочаровала.',
  'What a let-down after such a great start!', 'Какое разочарование после такого отличного начала!', 'disappointment, hope, expectation', { variants: ['letdown'], forms: { plural: 'let-downs' } });
