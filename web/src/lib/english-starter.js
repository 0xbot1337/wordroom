// The order is for new cards only. Source rank, CEFR labels, chunk offsets and
// progress keys stay with the original entries. Only the focus example is graded.
export const starter = new Map();
export const contrasts = new Map();

function scene(topic, rows) {
  for (const [en, pos, ru, def, ex, exRu, tag = pos] of rows) {
    const id = 'A1:' + en;
    starter.set(id, { senseId: id + '/' + tag, topic, pos, ru, def, ex, exRu });
  }
}

function contrast(en, tag, pos, ru, def, example, translation) {
  const id = 'A1:' + en;
  if (!contrasts.has(id)) contrasts.set(id, []);
  contrasts.get(id).push({ senseId: id + '/' + tag, pos, ru, def, ex: [{ en: example, ru: translation }] });
}

// The registry contrasts are reference material. Never add them to the rotating cloze pool.
contrast('a', 'vowel', 'det', 'an перед гласным звуком', 'Use an before a vowel sound.', 'I have an apple.', 'У меня есть яблоко.');
contrast('the', 'shared', 'det', 'оба понимают, о каком предмете речь', 'We both know which one.', 'Please close the door.', 'Закрой дверь, пожалуйста.');
contrast('be', 'ongoing', 'verb', 'am, is или are для действия прямо сейчас', 'Use a form of be with a verb ending in -ing.', 'I am reading.', 'Я сейчас читаю.');
contrast('of', 'contents', 'prep', 'что в чашке', 'Shows what a container holds.', 'A cup of tea, please.', 'Чашку чая, пожалуйста.');
contrast('for', 'recipient', 'prep', 'для кого-то', 'Shows who will get something.', 'This is a present for Sam.', 'Это подарок для Сэма.');
contrast('like', 'wish', 'verb', 'хотеть', 'To choose what you want.', 'Come any time you like.', 'Приходи, когда захочешь.');
contrast('like', 'similar', 'prep', 'как, похожий на', 'Similar to someone or something.', 'It looks like a star.', 'Это похоже на звезду.');
contrast('look', 'glance', 'noun', 'взгляд', 'A short time spent looking at something.', 'Take a look at this photo.', 'Взгляни на эту фотографию.');
contrast('open', 'state', 'adj', 'открытый', 'Ready to serve customers.', 'The shop is open.', 'Магазин открыт.');
contrast('well', 'health', 'adj', 'здоровый, в порядке', 'In good health.', 'I feel well today.', 'Сегодня я хорошо себя чувствую.');
contrast('well', 'also', 'phrase', 'as well — тоже', 'Also, in addition.', 'Can I come as well?', 'Можно мне тоже пойти?');
contrast('kind', 'type', 'noun', 'вид, разновидность', 'A type of something.', 'What kind of music do you like?', 'Какая музыка тебе нравится?');

scene('Знакомство', [
  ['hello','interj','здравствуйте; привет','A greeting when you meet someone.','Hello, I am Alex.','Привет, я Алекс.'],
  ['I','pron','я','Use this to talk about yourself.','I am Nina.','Я Нина.'],
  ['am','verb','быть (с I)','The form of be that goes with I.','I am a student.','Я студент.'],
  ['my','det','мой; моя; моё; мои','Belonging to me.','My name is Nina.','Меня зовут Нина.'],
  ['name','noun','имя','What people call you.','My name is Sam.','Меня зовут Сэм.'],
  ['you','pron','ты; вы','The person or people I am talking to.','Are you Sam?','Ты Сэм?'],
  ['here','adv','здесь; тут','In this place.','I am here.','Я здесь.'],
  ['live','verb','жить','To have your home somewhere.','I live here.','Я здесь живу.'],
  ['want','verb','хотеть','To wish to have something.','I want some water.','Я хочу воды.'],
  ['water','noun','вода','A clear liquid you drink.','Water, please.','Воды, пожалуйста.'],
]);

scene('В кафе', [
  ['please','adv','пожалуйста (при просьбе)','A polite way to ask for something.','Tea, please.','Чаю, пожалуйста.'],
  ['tea','noun','чай','A drink made with leaves and hot water.','Can I have some tea?','Можно мне чаю?'],
  ['or','conj','или','Offers a choice.','Tea or coffee?','Чай или кофе?'],
  ['coffee','noun','кофе','A drink made from coffee beans.','Coffee, please.','Кофе, пожалуйста.'],
  ['with','prep','с; вместе с','Together with something else.','Coffee with milk, please.','Кофе с молоком, пожалуйста.'],
  ['milk','noun','молоко','A white drink often added to coffee.','Do you want milk?','Хочешь молока?'],
  ['yes','interj','да','A positive answer.','Yes, please.','Да, пожалуйста.'],
  ['no','interj','нет','A negative answer.','No, thanks.','Нет, спасибо.'],
  ['thanks','interj','спасибо','You say this when someone helps you.','Thanks for the tea.','Спасибо за чай.'],
  ['some','det','немного (о количестве)','An amount that you do not say exactly.','Can I have some milk?','Можно мне немного молока?'],
]);

scene('Встреча во дворе', [
  ['see','verb','видеть','To notice with your eyes.','I see a dog.','Я вижу собаку.'],
  ['a','det','неопределённый артикль (один из многих)','Use a before a consonant sound when you first mention one thing.','I see a dog. The dog is wet.','Я вижу собаку. Собака мокрая.','first'],
  ['dog','noun','собака','An animal that barks.','Is that your dog?','Это твоя собака?'],
  ['the','det','определённый артикль (уже знаем о ком речь)','Use the when the other person knows which one you mean.','I see a dog. The dog is wet.','Я вижу собаку. Эта собака мокрая.','known'],
  ['it','pron','оно; он; она (о предмете или животном)','Refers to a thing or animal already mentioned.','I see a dog. It is wet.','Я вижу собаку. Она мокрая.'],
  ['is','verb','быть (с he, she или it)','The form of be used with he, she or it.','The dog is here.','Собака здесь.'],
  ['and','conj','и','Joins two people or things.','I see a dog and a cat.','Я вижу собаку и кошку.'],
  ['cat','noun','кошка; кот','A pet that says meow.','The cat is under the car.','Кошка под машиной.'],
  ['an','det','неопределённый артикль (перед гласным звуком)','Use an instead of a before a vowel sound.','I see an orange cat.','Я вижу рыжего кота.'],
  ['your','det','твой; твоя; твоё; ваш','Belonging to you.','Is this your cat?','Это твоя кошка?'],
]);

scene('Моя семья', [
  ['this','pron','это (рядом)','Points to someone or something near you.','This is my family.','Это моя семья.'],
  ['family','noun','семья','Parents, children and other relatives.','My family lives here.','Моя семья живёт здесь.'],
  ['who','pron','кто','Asks about a person.','Who is that?','Кто это?'],
  ['that','pron','то; тот; та (вдали)','Points to someone or something further away.','That is my brother over there.','Вон там мой брат.','distant'],
  ['he','pron','он','A boy or man you are talking about.','He is my brother.','Он мой брат.'],
  ['his','det','его (принадлежность)','Belonging to him.','His name is Max.','Его зовут Макс.'],
  ['she','pron','она','A girl or woman you are talking about.','She is my sister.','Она моя сестра.'],
  ['her','det','её (принадлежность)','Belonging to her.','Her name is Anna.','Её зовут Анна.'],
  ['we','pron','мы','You and I, or other people and I.','We live together.','Мы живём вместе.'],
  ['our','det','наш; наша; наше; наши','Belonging to us.','This is our house.','Это наш дом.'],
]);

scene('Дома', [
  ['where','adv','где','Asks about a place.','Where is my phone?','Где мой телефон?'],
  ['phone','noun','телефон','A device for making calls.','My phone is in my bag.','Мой телефон в сумке.'],
  ['in','prep','в; внутри','Inside something.','The keys are in my bag.','Ключи в моей сумке.'],
  ['bag','noun','сумка','Something you carry things in.','Where is my bag?','Где моя сумка?'],
  ['on','prep','на (поверхности)','Touching the top of something.','Your bag is on the bed.','Твоя сумка на кровати.'],
  ['under','prep','под','In a lower position than something.','My book is under the bed.','Моя книга под кроватью.'],
  ['book','noun','книга','Pages joined together for reading.','Is this your book?','Это твоя книга?'],
  ['there','adv','там','In that place.','Your book is over there.','Твоя книга вон там.'],
  ['by','prep','рядом с; у','Next to something.','The bag is by the door.','Сумка у двери.','near'],
  ['door','noun','дверь','You open it to enter a room.','Please close the door.','Закрой дверь, пожалуйста.'],
]);

scene('Дорога в школу', [
  ['go','verb','идти; ехать','To move to a place.','I go to school by bus.','Я езжу в школу на автобусе.'],
  ['to','prep','к; в (направление)','Shows where you are going.','We walk to school.','Мы идём в школу пешком.','direction'],
  ['school','noun','школа','A place where children learn.','Our school is near the park.','Наша школа рядом с парком.'],
  ['bus','noun','автобус','A large vehicle that carries passengers.','Is this our bus?','Это наш автобус?'],
  ['stop','noun','остановка','A place where a bus lets people on and off.','Where is the bus stop?','Где автобусная остановка?'],
  ['at','prep','у; на (место встречи)','Shows a particular place.','Meet me at the bus stop.','Встретимся на остановке.','place'],
  ['from','prep','из; от','Shows where a journey begins.','I walk home from school.','Из школы я иду домой пешком.'],
  ['home','adv','домой','To the place where you live.','We go home at four.','Мы идём домой в четыре.'],
  ['after','prep','после','Later than something.','I go home after school.','После школы я иду домой.'],
  ['before','prep','до; перед (по времени)','Earlier than something.','I eat before school.','Я ем перед школой.'],
]);

scene('В магазине', [
  ['need','verb','нуждаться; нужно','To have to have something.','I need a new bag.','Мне нужна новая сумка.'],
  ['new','adj','новый','Recently made or bought.','This is my new bag.','Это моя новая сумка.'],
  ['which','det','какой из; который из','Asks for a choice from a small set.','Which bag do you want?','Какую из сумок ты хочешь?'],
  ['big','adj','большой','Large in size.','I want a big bag.','Я хочу большую сумку.'],
  ['one','num','один; одна','The number 1.','One ticket, please.','Один билет, пожалуйста.'],
  ['two','num','два; две','The number 2.','Two apples, please.','Два яблока, пожалуйста.'],
  ['three','num','три','The number 3.','I have three bags.','У меня три сумки.'],
  ['how','adv','как; насколько','Asks about the way or the degree.','How much is this bag?','Сколько стоит эта сумка?'],
  ['much','det','много (с неисчисляемыми)','A large amount of something.','I do not have much money.','У меня мало денег.'],
  ['take','verb','брать; взять','To choose and buy something.','I will take this bag.','Я возьму эту сумку.','buy'],
]);

scene('На уроке', [
  ['what','pron','что','Asks for information about something.','What is this?','Что это?'],
  ['mean','verb','означать','To have a particular meaning.','What does this word mean?','Что означает это слово?'],
  ['know','verb','знать','To have information.','I know the answer.','Я знаю ответ.'],
  ['not','adv','не','Makes a statement negative.','I do not know.','Я не знаю.'],
  ['can','modal','мочь; уметь','To be able to do something.','I can read this word.','Я могу прочитать это слово.'],
  ['help','verb','помогать; помочь','To make a task easier for someone.','Can you help me?','Можешь мне помочь?'],
  ['me','pron','меня; мне','Use this for yourself after a verb or preposition.','Please help me.','Помоги мне, пожалуйста.'],
  ['say','verb','сказать; произнести','To speak words.','Can you say my name?','Можешь произнести моё имя?'],
  ['again','adv','снова; ещё раз','One more time.','Say it again, please.','Скажи это ещё раз, пожалуйста.'],
  ['try','verb','пробовать; пытаться','To make an effort to do something.','Let me try again.','Дай мне попробовать ещё раз.'],
]);

scene('Планы на выходные', [
  ['when','adv','когда','Asks about a time.','When can we meet?','Когда мы можем встретиться?'],
  ['time','noun','время','The hour and minute on a clock.','What time is it?','Который час?'],
  ['now','adv','сейчас','At this moment.','Can we meet now?','Можем встретиться сейчас?'],
  ['today','adv','сегодня','On this day.','I am busy today.','Я сегодня занят.'],
  ['tomorrow','adv','завтра','On the day after today.','See you tomorrow.','Увидимся завтра.'],
  ['come','verb','приходить; приезжать','To move towards the speaker.','Can you come tomorrow?','Ты можешь прийти завтра?'],
  ['will','modal','буду; будет (будущее время)','Used before a verb to talk about the future.','I will come tomorrow.','Я приду завтра.'],
  ['if','conj','если','Introduces a condition.','Call me if you can come.','Позвони мне, если сможешь прийти.'],
  ['but','conj','но','Joins two ideas that contrast.','I can come, but Max is busy.','Я могу прийти, но Макс занят.'],
  ['too','adv','тоже','As well.','I can come too.','Я тоже могу прийти.','also'],
]);

scene('После школы', [
  ['friend','noun','друг; подруга','Someone you like spending time with.','Sam is my friend.','Сэм мой друг.'],
  ['play','verb','играть','To take part in a game or sport.','We play football after school.','Мы играем в футбол после школы.'],
  ['game','noun','игра','An activity you play for fun.','Do you know this game?','Ты знаешь эту игру?'],
  ['all','det','все','Every member of a group.','All my friends play football.','Все мои друзья играют в футбол.'],
  ['their','det','их (принадлежность)','Belonging to them.','This is their ball.','Это их мяч.'],
  ['us','pron','нас; нам; нами','Me and others, after a verb or preposition.','Come and play with us.','Иди играть с нами.'],
  ['give','verb','давать; дать','To pass something to someone.','Give me the ball, please.','Дай мне мяч, пожалуйста.'],
  ['run','verb','бежать; бегать','To move fast on your feet.','I can run fast.','Я умею быстро бегать.'],
  ['always','adv','всегда','Every time.','We always play here.','Мы всегда играем здесь.'],
  ['never','adv','никогда','At no time.','I never play alone.','Я никогда не играю один.'],
]);

scene('Разговор о работе', [
  ['do','verb','делать','To perform a task.','I do my homework at home.','Я делаю уроки дома.','perform'],
  ['work','noun','работа','Tasks that you have to do.','I have a lot of work today.','У меня сегодня много работы.'],
  ['have','verb','иметь; у меня есть','To own something.','I have a bike.','У меня есть велосипед.','possess'],
  ['be','verb','быть (кем-то)','Links a person to a job or role.','I want to be a nurse.','Я хочу быть медсестрой.','role'],
  ['become','verb','становиться; стать','To start to be something.','I want to become a doctor.','Я хочу стать врачом.'],
  ['make','verb','делать; создавать','To create something.','I make bags at home.','Я делаю сумки дома.'],
  ['use','verb','использовать','To do something with a tool or object.','I use a computer at work.','На работе я пользуюсь компьютером.'],
  ['talk','verb','разговаривать','To speak with someone.','We talk after work.','Мы разговариваем после работы.'],
  ['about','prep','о; об (тема разговора)','On the subject of something.','We talk about work.','Мы говорим о работе.','topic'],
  ['tell','verb','рассказывать; сказать кому-то','To give information to someone.','Tell me about your job.','Расскажи мне о своей работе.'],
]);

scene('Ищем дорогу', [
  ['find','verb','находить; найти','To see what you were looking for.','I cannot find the station.','Я не могу найти станцию.'],
  ['show','verb','показывать; показать','To let someone see something.','Can you show me the way?','Можешь показать мне дорогу?'],
  ['get','verb','добираться; добраться','To arrive at a place.','How do I get home?','Как мне добраться домой?','arrive'],
  ['into','prep','внутрь; в (движение)','From outside to inside.','Go into the shop.','Зайди в магазин.'],
  ['out','adv','наружу','From inside to outside.','The door is open. Go out.','Дверь открыта. Выходи.'],
  ['through','prep','через; сквозь','From one side to the other.','Walk through the park.','Пройди через парк.'],
  ['between','prep','между','With one thing on each side.','The shop is between two banks.','Магазин между двумя банками.'],
  ['around','prep','вокруг','On a path round something.','Walk around the lake.','Обойди озеро.'],
  ['up','prep','вверх по','Towards a higher place.','Go up the stairs.','Поднимись по лестнице.'],
  ['leave','verb','уходить; уезжать','To go away from a place.','We leave home at eight.','Мы выходим из дома в восемь.'],
]);

scene('Как прошёл день', [
  ['day','noun','день','A period of 24 hours.','How was your day?','Как прошёл твой день?'],
  ['good','adj','хороший','Pleasant or enjoyable.','It was a good day.','День был хорошим.'],
  ['feel','verb','чувствовать себя','To be in a particular state.','I feel tired.','Я чувствую усталость.'],
  ['why','adv','почему','Asks for a reason.','Why are you tired?','Почему ты устал?'],
  ['because','conj','потому что','Gives a reason.','I am tired because I ran home.','Я устал, потому что бежал домой.'],
  ['so','conj','поэтому','Introduces a result.','I am tired, so I am going home.','Я устал, поэтому иду домой.','result'],
  ['should','modal','стоит; следует','Gives advice.','You should rest.','Тебе стоит отдохнуть.'],
  ['think','verb','думать; считать','To have an opinion.','I think you should rest.','Думаю, тебе стоит отдохнуть.'],
  ['really','adv','действительно; правда','In fact.','Do you really want to go?','Ты правда хочешь уйти?'],
  ['sure','adj','уверенный','Feeling no doubt.','Are you sure?','Ты уверен?'],
]);

scene('Поездка с группой', [
  ['group','noun','группа','People who are together.','Our group is here.','Наша группа здесь.'],
  ['people','noun','люди','More than one person.','Three people are waiting outside.','Три человека ждут на улице.'],
  ['many','det','много (можно посчитать)','A large number of things or people.','Many people travel by train.','Многие ездят на поезде.'],
  ['each','det','каждый (по отдельности)','Every one considered separately.','Each person has a ticket.','У каждого есть билет.'],
  ['number','noun','номер','Digits that identify something.','What is your seat number?','Какой у тебя номер места?'],
  ['another','det','ещё один','One more.','We need another ticket.','Нам нужен ещё один билет.'],
  ['only','adv','только; всего','No more than.','We have only two tickets.','У нас всего два билета.'],
  ['must','modal','должен; необходимо','Shows that something is necessary.','We must buy a ticket.','Нам нужно купить билет.'],
  ['may','modal','можно (разрешение)','Asks for permission.','May I sit here?','Можно мне сесть здесь?','permission'],
  ['let','verb','разрешать; позволять','To allow someone to do something.','Please let me sit here.','Разреши мне сесть здесь, пожалуйста.'],
]);

// Also cover the rest of the original frequency-first fortnight and audited homographs.
scene('В календаре', [
  ['May','noun','май','The month after April.','My birthday is in May.','Мой день рождения в мае.'],
  ['year','noun','год','Twelve months.','A year has twelve months.','В году двенадцать месяцев.'],
  ['week','noun','неделя','Seven days.','See you next week.','Увидимся на следующей неделе.'],
  ['start','noun','начало','The first part of something.','Monday is the start of my week.','Моя неделя начинается в понедельник.'],
  ['end','noun','конец','The last part of something.','We meet at the end of May.','Мы встречаемся в конце мая.'],
  ['for','prep','в течение; на (срок)','Shows how long something lasts.','Wait for a minute.','Подожди минуту.','duration'],
]);

scene('В гостях', [
  ['any','det','какой-нибудь; сколько-нибудь','Asks about an unspecified amount.','Do you have any tea?','У тебя есть чай?'],
  ['just','adv','только; всего лишь','Only this and nothing more.','Just water, please.','Только воду, пожалуйста.','only'],
  ['also','adv','также; тоже','In addition.','I also have milk.','У меня ещё есть молоко.'],
  ['something','pron','что-то; что-нибудь','A thing that you do not name.','Would you like something to eat?','Хочешь что-нибудь поесть?'],
  ['great','adj','отличный','Very good.','This is a great cake.','Отличный торт.'],
  ['off','adj','выключенный','Not running or working at the moment.','The TV is off.','Телевизор выключен.'],
  ['put','verb','класть; положить','To move something to a place.','Put your bag here.','Положи сумку сюда.'],
  ['thing','noun','вещь; предмет','An object.','What is that thing on the table?','Что это за вещь на столе?'],
  ['own','adj','собственный; свой','Belonging to you personally.','I have my own room.','У меня своя комната.'],
  ['other','det','другой (из двух)','The second of two.','Try the other door.','Попробуй другую дверь.'],
  ['change','noun','перемена; изменение','A difference from before.','A new school is a big change.','Новая школа — большая перемена.'],
  ['woman','noun','женщина','An adult female person.','Who is that woman?','Кто эта женщина?'],
  ['happen','verb','происходить; случаться','To take place.','What will happen next?','Что произойдёт дальше?'],
  ['of','prep','из (часть группы)','Shows the group that someone or something belongs to.','One of my friends lives here.','Один из моих друзей живёт здесь.','group'],
  ['like','verb','нравиться; любить','To enjoy something.','I like music.','Мне нравится музыка.','enjoy'],
  ['look','verb','смотреть; смотреть на','To turn your eyes towards something.','Look at this photo.','Посмотри на эту фотографию.','see'],
  ['open','verb','открывать; открыть','To make a file available to read.','How do I open this file?','Как мне открыть этот файл?','file'],
  ['well','adv','хорошо','In a good or skilful way.','You sing as well as I do.','Ты поёшь так же хорошо, как я.','manner'],
  ['kind','adj','добрый; доброжелательный','Caring about other people.','He is kind to everyone.','Он добр ко всем.','caring'],
]);
