// Pilot EN-1. Each triplet is noun, verb, adjective in the same design slot.
// The number is the 1-based position of the intended sense. Print via the CLI.
export const forms = {
  A: [
    ['My [coat] is on the chair.', ['платье', 'пальто', 'полотенце', 'одеяло'], 2],
    ['Can you [close] the window?', ['вымыть', 'найти', 'показать', 'закрыть'], 4],
    ['The room is [cold] today.', ['холодный', 'светлый', 'чистый', 'тёмный'], 1],

    ['I left my [wallet] on the train.', ['зонтик', 'чемодан', 'кошелёк', 'рюкзак'], 3],
    ['Could you [lend] me your bike?', ['одолжить', 'вернуть', 'продать', 'привезти'], 1],
    ['The seats near the door were [empty].', ['удобный', 'пустой', 'узкий', 'грязный'], 2],

    ['She kept the [receipt] in her bag.', ['реклама', 'скидка', 'сдача', 'чек'], 4],
    ['They had to [postpone] the trip.', ['сократить', 'оплатить', 'отложить', 'обсудить'], 3],
    ['The guide said the trail was [steep].', ['извилистый', 'крутой', 'длинный', 'широкий'], 2],

    ['The team found a [flaw] in the design.', ['недостаток', 'преимущество', 'закономерность', 'сходство'], 1],
    ['They decided to [withdraw] the offer.', ['уточнить', 'принять', 'обсудить', 'отозвать'], 4],
    ['The committee found her explanation [plausible].', ['подробный', 'неясный', 'правдоподобный', 'противоречивый'], 3],

    ['The talks ended in a [stalemate].', ['тупик', 'перемирие', 'прорыв', 'компромисс'], 1],
    ['A small grant could [alleviate] the pressure.', ['усилить', 'ослабить', 'скрыть', 'объяснить'], 2],
    ['His first reply was [evasive].', ['категоричный', 'резкий', 'подробный', 'уклончивый'], 4],

    ['The reviewer took [umbrage] at the remark.', ['пример', 'инициатива', 'обида', 'ответственность'], 3],
    ['The new clause may [obviate] the need for a vote.', ['подтвердить', 'устранить', 'подчеркнуть', 'вызвать'], 2],
    ['The editor was [fastidious] about spelling.', ['педантичный', 'небрежный', 'снисходительный', 'равнодушный'], 1],
  ],
  B: [
    ['My [shirt] is on the bed.', ['пальто', 'платье', 'одеяло', 'рубашка'], 4],
    ['Can you [pack] the plates?', ['упаковать', 'купить', 'принести', 'показать'], 1],
    ['The water is [warm] today.', ['грязный', 'чистый', 'тёплый', 'холодный'], 3],

    ['I left my [umbrella] on the bus.', ['рюкзак', 'зонтик', 'кошелёк', 'чемодан'], 2],
    ['Could I [borrow] your camera?', ['принести', 'продать', 'взять на время', 'вернуть'], 3],
    ['The tables by the wall were [round].', ['узкий', 'низкий', 'длинный', 'круглый'], 4],

    ['He found a [bargain] at the market.', ['выгодная покупка', 'редкая монета', 'знакомое лицо', 'полезная вещь'], 1],
    ['We had to [cancel] the meeting.', ['перенести', 'отменить', 'назначить', 'продлить'], 2],
    ['The map showed a [narrow] path.', ['крутой', 'длинный', 'узкий', 'прямой'], 3],

    ['The report described a [drawback] of the method.', ['особенность', 'достоинство', 'назначение', 'минус'], 4],
    ['We agreed to [revise] the proposal.', ['пересмотреть', 'отклонить', 'опубликовать', 'поддержать'], 1],
    ['The panel found his account [vague].', ['убедительный', 'расплывчатый', 'подробный', 'необычный'], 2],

    ['The negotiations led to a [concession].', ['разрыв', 'задержка', 'уступка', 'запрет'], 3],
    ['The announcement could [exacerbate] the tension.', ['снять', 'скрыть', 'объяснить', 'усилить'], 4],
    ['Her final answer was [ambiguous].', ['двусмысленный', 'категоричный', 'сдержанный', 'искренний'], 1],

    ['Her speech drew [opprobrium] from the press.', ['восхищение', 'осуждение', 'сочувствие', 'любопытство'], 2],
    ['The board may [rescind] the order without notice.', ['отменить', 'уточнить', 'исполнить', 'опубликовать'], 1],
    ['The curator was [reticent] about the acquisition.', ['восторженный', 'откровенный', 'категоричный', 'немногословный'], 4],
  ],
};

// Independent open responses. The last two columns stay with the blind raters.
export const tasks = [
  [
    'The pool opens at ten. On Sundays it opens at twelve.',
    'Во сколько можно прийти в бассейн в воскресенье к открытию?',
    'Скажи другу по-английски, в какой день и во сколько вы придёте.',
    'В двенадцать дня.', 'Встреча в воскресенье в полдень.',
  ],
  [
    'The bus stops outside the library until Friday. From Saturday, catch it behind the station.',
    'Где ждать автобус в субботу и что изменилось?',
    'Напиши по-английски другу, который в субботу ждёт у библиотеки, куда ему идти.',
    'Остановка переехала от библиотеки за вокзал.', 'Перенаправляет от библиотеки за вокзал.',
  ],
  [
    'Tickets bought online include lunch. Visitors who pay at the gate can buy lunch separately. Mira paid at the gate.',
    'Почему Мире нужно доплатить, если она хочет пообедать?',
    'Спроси по-английски у сотрудника, сколько стоит обед для тех, кто купил билет на входе.',
    'Обед включён только при покупке онлайн, Мира платила на входе.', 'Вопрос о цене обеда с уточнением способа покупки билета.',
  ],
  [
    'The council backed the night service provided that fares covered fuel. Passenger numbers rose, yet the operator still needed a subsidy for petrol.',
    'Выполнили ли условие совета? На какой факт ты опираешься?',
    'Объясни по-английски, почему одного роста числа пассажиров мало для вывода об окупаемости топлива.',
    'Нет, на топливо всё ещё требовалась дотация.', 'Различает рост спроса и покрытие расходов выручкой.',
  ],
  [
    'The trial recorded fewer complaints once the help desk went online. During the same period, callers without internet access lost their only way to file a complaint.',
    'Какое другое объяснение снижения числа жалоб допускает текст?',
    'Предложи по-английски способ проверить эту версию и поясни, чьи данные нужны.',
    'Часть людей лишилась возможности пожаловаться, обращения могли выпасть из подсчёта.', 'Предлагает доступный без интернета способ опроса исключённой группы и объясняет его цель.',
  ],
  [
    'The trustees hailed the archive as “open to all”. Visitors are indeed welcome to inspect the catalogue, though access to the documents remains at the sole discretion of the donors.',
    'Как автор даёт понять, что заявление попечителей можно оспорить?',
    'Переформулируй заявление по-английски для посетителей. Сохрани вежливый тон и точно передай пределы доступа.',
    'Ироническая оговорка противопоставляет общедоступный каталог документам, доступ к которым решают дарители.', 'Ясно различает свободный просмотр каталога и разрешение дарителей на доступ к документам, без обещания допуска.',
  ],
];
