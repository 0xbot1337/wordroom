import { levels, shuffle, label } from './lex.js';

// Two independent sets per band. Each draw uses two nouns, a verb, an
// adjective and an expression. The first translation is the key in this context.
const bank = {
  A1: [
    ['Schule:noun', 'Die Schule beginnt um acht.', 'школа|поездка|смена|встреча'],
    ['Bahnhof:noun', 'Wo ist der Bahnhof?', 'вокзал|магазин|парк|отель'],
    ['Zeit:noun', 'Hast du heute Zeit?', 'время|работа|деньги|урок'],
    ['Brot:noun', 'Das Brot ist frisch.', 'хлеб|молоко|масло|яйцо'],
    ['lesen:verb', 'Wir lesen ein Buch.', 'читать|писать|искать|купить'],
    ['wohnen:verb', 'Wir wohnen in Berlin.', 'жить|учиться|работать|гулять'],
    ['klein:adj', 'Die Wohnung ist klein.', 'маленький|светлый|дорогой|новый'],
    ['glücklich:adj', 'Heute bin ich glücklich.', 'счастливый|занятый|спокойный|уставший'],
    ['Auf Wiedersehen:phrase', 'Auf Wiedersehen, Frau Müller!', 'до свидания|доброе утро|добрый вечер|добро пожаловать'],
    ['Vielen Dank:phrase', 'Vielen Dank für deine Hilfe!', 'большое спасибо|всего доброго|приятного дня|до встречи'],
  ],
  A2: [
    ['Fahrradhelm:noun', 'Trägst du einen Fahrradhelm?', 'велосипедный шлем|спортивный костюм|лёгкий рюкзак|защитный жилет'],
    ['Geldautomat:noun', 'Hier steht ein Geldautomat.', 'банкомат|кассовый аппарат|телефон|почтовый ящик'],
    ['Mitbewohnerin:noun', 'Meine Mitbewohnerin kocht heute.', 'соседка по квартире|подруга детства|старшая сестра|хозяйка дома'],
    ['Überraschung:noun', 'Das war eine echte Überraschung.', 'неожиданность|неприятность|возможность|случайность'],
    ['mitnehmen:verb', 'Kann ich die Tasche mitnehmen?', 'взять с собой|оставить дома|положить рядом|отдать обратно'],
    ['verschwinden:verb', 'Die Wolken verschwinden.', 'исчезать|появляться|темнеть|приближаться'],
    ['zufrieden:adj', 'Ich bin mit dem Zimmer zufrieden.', 'довольный|удивлённый|знакомый|согласный'],
    ['gemeinsam:adj', 'Wir haben ein gemeinsames Ziel.', 'общий|важный|новый|сложный'],
    ['an der Reihe sein:phrase', 'Wer ist jetzt an der Reihe?', 'быть следующим по очереди|быть рядом с выходом|быть первым в списке|быть на своём месте'],
    ['Gute Besserung:phrase', 'Gute Besserung, Paul!', 'скорейшего выздоровления|счастливого пути|приятного аппетита|спокойной ночи'],
  ],
  B1: [
    ['Weiterbildung:noun', 'Die Firma bezahlt eine Weiterbildung.', 'повышение квалификации|медицинская страховка|командировка|сверхурочная работа'],
    ['Stellenanzeige:noun', 'Sie hat die Stellenanzeige im Internet gefunden.', 'объявление о вакансии|адрес компании|программа курса|заявление об уходе'],
    ['Erfahrung:noun', 'Sie hat viel Erfahrung im Verkauf.', 'опыт|терпение|влияние|свобода'],
    ['Fahrgemeinschaft:noun', 'Wir bilden eine Fahrgemeinschaft.', 'группа для совместных поездок|клуб любителей спорта|бригада водителей|команда для проекта'],
    ['unterschreiben:verb', 'Bitte hier unterschreiben.', 'подписать|проверить|подчеркнуть|исправить'],
    ['verschwenden:verb', 'Wir dürfen keine Zeit verschwenden.', 'тратить зря|отмерять точно|экономить|планировать заранее'],
    ['ungewöhnlich:adj', 'Das ist für ihn ungewöhnlich.', 'необычный|неприятный|невозможный|необходимый'],
    ['hilfreich:adj', 'Der Hinweis war sehr hilfreich.', 'полезный|подробный|неожиданный|своевременный'],
    ['eine Entscheidung treffen:phrase', 'Wir müssen heute eine Entscheidung treffen.', 'принять решение|обсудить событие|назначить встречу|подвести итоги'],
    ['zur Verfügung stehen:phrase', 'Der Raum steht uns zur Verfügung.', 'быть в распоряжении|требовать ремонта|подходить по размеру|быть под охраной'],
  ],
  B2: [
    ['Lieferkette:noun', 'Der Streik unterbrach die Lieferkette.', 'цепочка поставок|работа цеха|серия переговоров|обмен данными'],
    ['Gleitzeit:noun', 'Die Firma bietet Gleitzeit an.', 'гибкий график|оплачиваемый отпуск|испытательный срок|удалённая работа'],
    ['Verantwortung:noun', 'Sie trägt die Verantwortung für das Projekt.', 'ответственность|расходы|награда|поддержка'],
    ['Chancengleichheit:noun', 'Die Stipendien fördern die Chancengleichheit.', 'равенство возможностей|развитие талантов|рост доходов|сотрудничество вузов'],
    ['beschleunigen:verb', 'Das könnte den Vorgang beschleunigen.', 'ускорить|приостановить|осложнить|упростить'],
    ['widersprechen:verb', 'Da muss ich dir widersprechen.', 'возразить|уступить|довериться|посоветовать'],
    ['ursprünglich:adj', 'Der ursprüngliche Plan war günstiger.', 'первоначальный|обновлённый|подробный|окончательный'],
    ['bemerkenswert:adj', 'Das Ergebnis ist bemerkenswert.', 'примечательный|предсказуемый|сомнительный|достоверный'],
    ['in Kauf nehmen:phrase', 'Wir müssen den Umweg in Kauf nehmen.', 'смириться с неудобством|избежать расходов|рассчитать расстояние|потребовать возмещения'],
    ['in Betracht ziehen:phrase', 'Wir sollten einen Umzug in Betracht ziehen.', 'рассмотреть возможность|отказаться от идеи|подтвердить решение|предвидеть последствия'],
  ],
  C1: [
    ['Feindseligkeit:noun', 'In ihrem Blick lag Feindseligkeit.', 'враждебность|растерянность|настороженность|решительность'],
    ['Überarbeitung:noun', 'Der Text bedarf einer Überarbeitung.', 'переработка|публикация|экспертная оценка|краткое изложение'],
    ['Zufluchtsort:noun', 'Die Hütte wurde zu ihrem Zufluchtsort.', 'убежище|место встречи|источник дохода|мастерская'],
    ['Nervenkitzel:noun', 'Er sucht den Nervenkitzel.', 'острые ощущения|душевный покой|общественное признание|скрытый смысл'],
    ['beeinträchtigen:verb', 'Lärm kann die Konzentration beeinträchtigen.', 'нарушать|усиливать|восстанавливать|поддерживать'],
    ['übereinstimmen:verb', 'Die Angaben müssen übereinstimmen.', 'совпадать|уточняться|обновляться|чередоваться'],
    ['voreingenommen:adj', 'Die Jury wirkte voreingenommen.', 'предвзятый|беспристрастный|нерешительный|раздражённый'],
    ['herablassend:adj', 'Sein Ton war herablassend.', 'снисходительный|примирительный|доверительный|умоляющий'],
    ['etwas in Abrede stellen:phrase', 'Niemand stellt den Nutzen in Abrede.', 'отрицать что-либо|преувеличивать что-либо|сравнивать что-либо|обосновывать что-либо'],
    ['einer Sache Rechnung tragen:phrase', 'Der Entwurf trägt den Bedenken Rechnung.', 'учесть обстоятельство|опровергнуть довод|подтвердить опасение|перенести обсуждение'],
  ],
  C2: [
    ['Schlagabtausch:noun', 'Im Ring kam es zu einem heftigen Schlagabtausch.', 'обмен ударами|нарушение правил|срыв поединка|ликование публики'],
    ['Weltanschauung:noun', 'Ihre Weltanschauung hat sich gewandelt.', 'мировоззрение|репутация|осведомлённость|восприимчивость'],
    ['Mittäterschaft:noun', 'Die Anklage lautet auf Mittäterschaft.', 'соучастие|лжесвидетельство|халатность|разглашение тайны'],
    ['Pflichtbewusstsein:noun', 'Sie handelte aus Pflichtbewusstsein.', 'чувство долга|стремление к выгоде|боязнь огласки|уверенность в успехе'],
    ['verscherbeln:verb', 'Er will das Erbe verscherbeln.', 'продать за бесценок|поделить поровну|передать потомкам|оспорить в суде'],
    ['zurückschrecken:verb', 'Sie wird vor der Aufgabe nicht zurückschrecken.', 'испугаться|растеряться|разочароваться|рассердиться'],
    ['hinfällig:adj', 'Nach der Krankheit wirkte er hinfällig.', 'немощный|рассеянный|невозмутимый|нелюдимый'],
    ['vermeintlich:adj', 'Der vermeintliche Experte schwieg.', 'мнимый|приглашённый|признанный|неподкупный'],
    ['ins Gewicht fallen:phrase', 'Der Preis fällt kaum ins Gewicht.', 'иметь существенное значение|отражать реальную стоимость|поддаваться оценке|соответствовать ожиданиям'],
    ['auf tönernen Füßen stehen:phrase', 'Die These steht auf tönernen Füßen.', 'иметь шаткое основание|опережать своё время|допускать разные толкования|вызывать широкий отклик'],
  ],
};

const tasks = new Map(Object.values(bank).flat().map(([id, example, ru]) => [id, { example, options: ru.split('|') }]));

export function placementPlan(index, bands = levels, used = new Set()) {
  return bands.flatMap(level => {
    const pool = bank[level].map(([id]) => index.byId.get(id))
      .filter(w => w?.level === level && index.safe.has(w.id) && !used.has(w.id));
    return shuffle(['noun', 'verb', 'adj', 'phrase'].flatMap(pos =>
      shuffle(pool.filter(w => w.p === pos)).slice(0, pos === 'noun' ? 2 : 1)));
  });
}

export function placementQuestion(w) {
  const item = tasks.get(w.id);
  if (!item) return null;
  return { kind: 'test', prompt: label(w), example: item.example, answers: [item.options[0]], choices: shuffle(item.options) };
}

// This is an instructional range, not a calibrated CEFR confidence interval.
// Require local support and a majority of earlier bands, allowing an isolated dip.
export function placementResult(words, results) {
  const rows = levels.map(level => {
    const marks = results.filter((_, i) => words[i]?.level === level);
    const right = marks.filter(Boolean).length;
    return { level, right, total: marks.length, score: marks.length ? right / marks.length : 0 };
  });
  const enough = rows.every(row => row.total >= 5);
  const strong = rows.map(r => r.score >= .8);
  let top = -1;
  for (let i = 0; i < rows.length; i++) {
    if (strong[i] && (i === 0 || strong[i - 1] || strong[i + 1])
      && strong.slice(0, i + 1).filter(Boolean).length >= (i + 1) * .6) top = i;
  }
  const dip = strong.findIndex((pass, i) => !pass && strong.slice(i + 1).includes(true));
  const boundary = Math.max(0, Math.min(levels.length - 2, top));
  const probes = new Set(levels.slice(boundary, boundary + 2));
  if (dip >= 0) probes.add(levels[dip]);
  // When the high score is isolated, verify it before suggesting a start.
  const high = strong.lastIndexOf(true);
  if (high > top) probes.add(levels[high]);
  const data = { rows, uneven: dip >= 0, probes: [...probes] };
  if (!enough || top < 0 || high > top) return { ...data, start: null };
  const lower = top === 5 || (top > 0 && rows[top + 1].score < .4) ? top - 1 : top;
  const start = top === 5 && (rows[5].total < 10 || dip >= 0) ? 4 : top;
  return { ...data, range: levels.slice(lower, lower + 2), supported: levels[top], start: levels[start] };
}
