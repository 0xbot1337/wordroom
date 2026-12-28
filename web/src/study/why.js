// Short explanations for words whose translation does not say how they work. Shown after a mistake.
// { why, vs: [other word, the difference] }
const W = {
  'be able to': ['Значит «мочь», «быть в состоянии» и заменяет can там, где у can нет формы: will be able to, have been able to. Нельзя сказать will can.', 'can', 'can говорит о способности вообще: I can swim. be able to берут для будущего и для разового успеха: She was able to open the door.'],
  can: ['После can глагол стоит без to: I can swim.', 'be able to', 'У can нет будущего времени, поэтому говорят will be able to.'],
  borrow: ['Брать на время у кого-то: borrow a pen from a friend.', 'lend', 'lend — дать на время, borrow — взять на время. Направление противоположное.'],
  lend: ['Давать на время кому-то: lend a friend a pen.', 'borrow', 'lend — дать на время, borrow — взять на время.'],
  say: ['После say идут сами слова: say hello, say that…', 'tell', 'tell требует человека: tell me. say без него: say something, say to me.'],
  tell: ['После tell сразу стоит человек: tell me, tell your friend.', 'say', 'say говорит о словах, tell о том, кому сообщили.'],
  do: ['do берут для дел и заданий: do homework, do sport.', 'make', 'make — создать что-то новое: make a cake, make a mistake.'],
  make: ['make берут, когда появляется результат: make tea, make a decision.', 'do', 'do — выполнять дело: do homework, do the dishes.'],
  rise: ['Подниматься самому: the sun rises. Дополнения не бывает.', 'raise', 'raise — поднимать что-то: raise your hand.'],
  raise: ['Поднимать что-то: raise your hand, raise prices.', 'rise', 'rise — подниматься самому, без дополнения.'],
  remember: ['Помнить самому. I remember her — «я помню её».', 'remind', 'remind — напоминать кому-то: Remind me to call.'],
  remind: ['Напоминать кому-то: Remind me about the test.', 'remember', 'remember — помнить самому.'],
  affect: ['Обычно глагол: влиять на что-то, без предлога.', 'effect', 'effect — существительное, результат: have an effect on.'],
  effect: ['Обычно существительное: результат, влияние. have an effect on.', 'affect', 'affect — глагол: The rain affected the game.'],
  hear: ['Слышать, без усилия: I can hear music.', 'listen', 'listen — слушать нарочно, и нужен to: listen to music.'],
  listen: ['Слушать нарочно. Перед тем, что слушают, нужен to.', 'hear', 'hear — просто слышать, без to.'],
  look: ['Направить взгляд: look at the board.', 'watch', 'watch — следить за тем, что движется: watch TV. see — увидеть.'],
  watch: ['Наблюдать за тем, что меняется: watch a film, watch TV.', 'look', 'look at — просто направить взгляд, see — увидеть.'],
  see: ['Увидеть, часто без усилия: I saw him yesterday.', 'look', 'look at — направить взгляд, watch — наблюдать.'],
  job: ['Конкретное место работы, его можно посчитать: two jobs.', 'work', 'work — работа вообще, без a: I have a lot of work.'],
  work: ['Труд вообще, без a и без множественного числа.', 'job', 'job — должность или место: get a job.'],
  actually: ['«На самом деле», а не «актуально».', 'currently', 'currently — «сейчас», actually — «на самом деле».'],
  currently: ['«В настоящее время».', 'actually', 'actually — «на самом деле».'],
  economic: ['Относится к экономике: economic growth.', 'economical', 'economical — экономный: an economical car.'],
  economical: ['Экономный, выгодный: an economical car.', 'economic', 'economic — связанный с экономикой.'],
  lose: ['Терять или проигрывать, одна o.', 'loose', 'loose — «свободный, болтающийся», прилагательное.'],
  loose: ['Свободный, не тугой, две o.', 'lose', 'lose — глагол «терять».'],
  bring: ['Принести сюда, к говорящему.', 'take', 'take — унести отсюда, туда.'],
  take: ['Взять или унести отсюда.', 'bring', 'bring — принести сюда.'],
  come: ['Прийти сюда, к говорящему.', 'go', 'go — уйти, пойти туда.'],
  go: ['Идти или ехать отсюда.', 'come', 'come — прийти сюда.'],
  much: ['С тем, что не считают: much time. Чаще в вопросах и отрицаниях.', 'many', 'many — с тем, что считают: many books.'],
  many: ['С тем, что считают: many friends.', 'much', 'much — с несчётным: much water.'],
  few: ['Мало, с тем, что считают. a few — «несколько».', 'little', 'little — мало несчётного: little time.'],
  since: ['С какого момента: since Monday, since 2020. Обычно с Present Perfect.', 'for', 'for — как долго: for two hours.'],
  for: ['С отрезком времени: «в течение». for two hours.', 'since', 'since — с момента: since Monday.'],
  during: ['Во время события: during the lesson. Дальше существительное.', 'while', 'while — «пока», дальше целое предложение.'],
  while: ['Пока, дальше подлежащее и глагол: while I was reading.', 'during', 'during — перед существительным: during the film.'],
  already: ['«Уже» в утверждении: I have already eaten.', 'yet', 'yet — «ещё не» и «уже?» в отрицаниях и вопросах, в конце.'],
  yet: ['«Ещё не» в отрицании, «уже» в вопросе. Стоит в конце.', 'already', 'already — в утверждении: I have already done it.'],
  used: ['used to do — раньше делал, теперь нет.', null, null],
  must: ['Говорящий сам считает это обязательным.', 'have to', 'have to — так требуют правила или обстоятельства. mustn\'t — нельзя, don\'t have to — не обязательно.'],
  fun: ['Приятно и весело: The trip was fun.', 'funny', 'funny — смешной: a funny joke.'],
  funny: ['Смешной или странный.', 'fun', 'fun — приятный, весёлый, не обязательно смешной.'],
  sensible: ['Разумный, а не чувствительный.', 'sensitive', 'sensitive — чувствительный.'],
  sensitive: ['Чувствительный.', 'sensible', 'sensible — разумный.'],
  advice: ['Совет, неисчисляемое: some advice, без a.', 'advise', 'advise — глагол «советовать», со звуком /z/.'],
  advise: ['Советовать, глагол.', 'advice', 'advice — существительное «совет», без множественного числа.'],
};
/** { why, vs: { en, text } | null } or null. Curated first, then the notes of the entry. */
export function explain(item, details) {
  const own = Object.hasOwn(W, item?.en?.toLowerCase?.() ?? '') ? W[item.en.toLowerCase()] : null;
  if (own) return { why: own[0], vs: own[1] ? { en: own[1], text: own[2] } : null };
  const near = details?.similar?.find((x) => x.note) ?? details?.soundalike?.find((x) => x.note);
  const why = details?.studyNote || details?.tip || details?.confusing || '';
  return why || near ? { why, vs: near ? { en: near.en, text: near.note } : null } : null;
}
export const PAIRS = W;
