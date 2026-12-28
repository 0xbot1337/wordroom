// German verbs with their own preposition [verb, preposition + case, Russian, example, translation]
// and separable verbs [verb, Russian, example, translation]. Own sentences.
const rows = (text) => text.trim().split('\n').map((l) => l.split('|'));

export const PREPOSITION_VERBS = rows(`
warten|auf + Akk.|ждать|Wir warten auf den Bus.|Мы ждём автобус.
denken|an + Akk.|думать о|Ich denke oft an meine Oma.|Я часто думаю о бабушке.
sich erinnern|an + Akk.|помнить, вспоминать|Erinnerst du dich an unseren Urlaub?|Помнишь наш отпуск?
sich freuen|auf + Akk.|ждать с радостью (будущее)|Die Kinder freuen sich auf die Ferien.|Дети с радостью ждут каникул.
sich freuen|über + Akk.|радоваться (уже случившемуся)|Sie freut sich über das Geschenk.|Она рада подарку.
sich interessieren|für + Akk.|интересоваться|Er interessiert sich für Musik.|Он интересуется музыкой.
sprechen|über + Akk.|говорить о|Wir sprechen über das Wetter.|Мы говорим о погоде.
sprechen|mit + Dat.|говорить с|Ich muss mit dem Lehrer sprechen.|Мне нужно поговорить с учителем.
bitten|um + Akk.|просить о|Darf ich dich um Hilfe bitten?|Можно попросить тебя о помощи?
fragen|nach + Dat.|спрашивать о|Ein Tourist fragt nach dem Weg.|Турист спрашивает дорогу.
antworten|auf + Akk.|отвечать на|Antworte bitte auf meine Frage.|Ответь, пожалуйста, на мой вопрос.
helfen|bei + Dat.|помогать с|Mein Bruder hilft mir bei den Hausaufgaben.|Брат помогает мне с домашним заданием.
anfangen|mit + Dat.|начинать с|Wir fangen mit einer leichten Übung an.|Мы начинаем с лёгкого упражнения.
aufhören|mit + Dat.|прекращать|Hör bitte mit dem Lärm auf!|Прекрати, пожалуйста, шуметь!
teilnehmen|an + Dat.|участвовать в|Zehn Schüler nehmen an dem Wettbewerb teil.|Десять учеников участвуют в конкурсе.
träumen|von + Dat.|мечтать о|Sie träumt von einer Reise nach Japan.|Она мечтает о поездке в Японию.
abhängen|von + Dat.|зависеть от|Das hängt vom Wetter ab.|Это зависит от погоды.
sich kümmern|um + Akk.|заботиться о|Wer kümmert sich um den Hund?|Кто заботится о собаке?
sich gewöhnen|an + Akk.|привыкать к|Ich habe mich an die Stadt gewöhnt.|Я привык к городу.
achten|auf + Akk.|обращать внимание на|Achte auf die Artikel!|Обращай внимание на артикли!
sich verlassen|auf + Akk.|полагаться на|Du kannst dich auf mich verlassen.|Ты можешь на меня положиться.
sich vorbereiten|auf + Akk.|готовиться к|Wir bereiten uns auf die Prüfung vor.|Мы готовимся к экзамену.
sich beschäftigen|mit + Dat.|заниматься чем-то|Er beschäftigt sich mit alten Karten.|Он занимается старыми картами.
sich verlieben|in + Akk.|влюбиться в|Anna hat sich in die Stadt verliebt.|Анна влюбилась в этот город.
gehören|zu + Dat.|относиться к|Dieses Buch gehört zu meinen Lieblingsbüchern.|Эта книга одна из моих любимых.
bestehen|aus + Dat.|состоять из|Der Test besteht aus drei Teilen.|Тест состоит из трёх частей.
sich beschweren|über + Akk.|жаловаться на|Die Nachbarn beschweren sich über die Musik.|Соседи жалуются на музыку.
sich entschuldigen|für + Akk.|извиняться за|Ich entschuldige mich für die Verspätung.|Извиняюсь за опоздание.
danken|für + Akk.|благодарить за|Ich danke dir für deine Hilfe.|Благодарю тебя за помощь.
suchen|nach + Dat.|искать|Die Polizei sucht nach dem Auto.|Полиция ищет машину.
lachen|über + Akk.|смеяться над|Alle lachen über den Witz.|Все смеются над шуткой.
glauben|an + Akk.|верить в|Glaubst du an Glück?|Ты веришь в удачу?
warnen|vor + Dat.|предупреждать о|Das Schild warnt vor dem Hund.|Табличка предупреждает о собаке.
Angst haben|vor + Dat.|бояться|Meine Schwester hat Angst vor Spinnen.|Моя сестра боится пауков.
`);

export const SEPARABLE_VERBS = rows(`
aufstehen|вставать|Ich stehe um sieben Uhr auf.|Я встаю в семь часов.
anrufen|звонить|Rufst du mich morgen an?|Позвонишь мне завтра?
einkaufen|делать покупки|Samstags kaufen wir im Supermarkt ein.|По субботам мы закупаемся в супермаркете.
fernsehen|смотреть телевизор|Abends sieht mein Opa fern.|По вечерам дедушка смотрит телевизор.
anfangen|начинать(ся)|Der Film fängt um acht an.|Фильм начинается в восемь.
aufhören|переставать|Endlich hört der Regen auf.|Наконец дождь перестаёт.
mitkommen|идти вместе|Kommst du ins Kino mit?|Пойдёшь с нами в кино?
mitbringen|приносить с собой|Bring bitte etwas Obst mit.|Захвати, пожалуйста, фрукты.
mitnehmen|брать с собой|Nimm einen Regenschirm mit!|Возьми с собой зонт!
ankommen|прибывать|Der Zug kommt pünktlich an.|Поезд прибывает вовремя.
abfahren|отправляться|Der Bus fährt gleich ab.|Автобус сейчас отправится.
abholen|забирать, встречать|Papa holt uns vom Bahnhof ab.|Папа забирает нас с вокзала.
einladen|приглашать|Wir laden alle Freunde ein.|Мы приглашаем всех друзей.
aufmachen|открывать|Mach bitte das Fenster auf.|Открой, пожалуйста, окно.
zumachen|закрывать|Er macht die Tür leise zu.|Он тихо закрывает дверь.
anmachen|включать|Machst du das Licht an?|Включишь свет?
ausmachen|выключать|Mach das Handy im Kino aus!|Выключи телефон в кино!
aufräumen|убирать, наводить порядок|Heute räume ich mein Zimmer auf.|Сегодня я убираю комнату.
anziehen|надевать|Zieh eine warme Jacke an.|Надень тёплую куртку.
ausziehen|снимать (одежду)|Er zieht die nassen Schuhe aus.|Он снимает мокрые ботинки.
umziehen|переезжать|Wir ziehen im Sommer um.|Летом мы переезжаем.
einsteigen|садиться (в транспорт)|Hier steigen viele Leute ein.|Здесь садится много людей.
aussteigen|выходить (из транспорта)|Wo steigen wir aus?|Где мы выходим?
umsteigen|пересаживаться|In Minsk steigen wir um.|В Минске мы делаем пересадку.
vorlesen|читать вслух|Die Lehrerin liest eine Geschichte vor.|Учительница читает вслух рассказ.
vorstellen|представлять, знакомить|Ich stelle dir meine Schwester vor.|Познакомлю тебя с моей сестрой.
zuhören|слушать внимательно|Hört mir bitte zu!|Послушайте меня, пожалуйста!
aussehen|выглядеть|Du siehst heute müde aus.|Ты сегодня выглядишь усталым.
ausgeben|тратить|Er gibt viel Geld für Bücher aus.|Он тратит много денег на книги.
weggehen|уходить|Warum gehst du schon weg?|Почему ты уже уходишь?
zurückkommen|возвращаться|Sie kommt am Montag zurück.|Она возвращается в понедельник.
kennenlernen|знакомиться|Im Kurs lerne ich nette Leute kennen.|На курсах я знакомлюсь с приятными людьми.
stattfinden|состояться|Das Konzert findet im Park statt.|Концерт проходит в парке.
vorbereiten|готовить, подготавливать|Mama bereitet das Fest vor.|Мама готовит праздник.
abwaschen|мыть посуду|Heute wasche ich ab.|Сегодня посуду мою я.
ausfüllen|заполнять|Füllen Sie bitte das Formular aus.|Заполните, пожалуйста, бланк.
`);
