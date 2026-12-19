// In reading lessons, resolve syncretic forms in context. Each sequence follows
// the article tokens in that lesson, excluding parts of fixed expressions.
// N/A/D/G = case, m/f/n/p = gender or plural, r = relative, s = demonstrative.
const cases = {
  'Am Bahnhof':'amDm einAn derNm',
  'Der Einkauf':'dieNf zumDm derNm',
  'Ein freier Platz':'denAm einNm derDf',
  'Das Experiment':'dieNf eineAf dieNp',
  'Der Umweg':'derNm denAm dieNf derDf',
  'Die Lücke':'dasNn denDp dieRp dieAp',
  'Das Foto':'amDm zumDm einAn',
  'Der rote Tisch':'imDn derNm amDn einNm amDm',
  'Ein kurzer Tag':'derNm amDm',
  'Eine falsche Tasche':'imDm eineAf einAn einenAm beimDn',
  'Das Picknick':'amDm desGm imDn eineAf denAm imDn',
  'Der zweite Schlüssel':'imDn einenAm beimDm imDn',
  'Ein anderes Geschenk':'zumDm keineAp eineNf einenAm denAm imDm amDm',
  'Ein Platz im Büro':'dieNf denAm einNn',
  'Das Tauschregal':'imDn einNn derNm dieNf imDm einenAm denAm',
  'Die letzte Fähre':'dieNf eineAf dieNp derDf derNm dieAp dieNp dieNf einerGf zumDn',
  'Keine zweite Chance':'einNn einAn denAm desGm derDf dieNp dasNn',
  'Das freie Rad':'dieNf derDf dasAn denAm dasSn keinNn',
  'Eine unauffällige Leistung':'dieNf dasNn imDn keinNm dieNf einesGm dieNf derNm derGf denAm derGf',
  'Die Jury':'dieNf dieAp demDn dieNp denAm denRm zumDm',
  'Der stille Lesesaal':'dieNf derNm demRm einerGf derNm',
  'Der Preis der Genauigkeit':'dieNf vomDm dieAf imDn derNm denAm einerGf',
  'Die Festrede':'keinNm denAm derGp eineNf denAm eineAf denAm derNm derRm',
  'Im Nachhinein':'derNm eineAf denAm demDm einNm eineAf zurDf derDf derGf keinenAm',
};
const relatives = {die:'которые (Nominativ)', den:'который (Akkusativ)', dem:'котором (Dativ)', der:'который (Nominativ)'};
const gender = {m:'мужской род',f:'женский род',n:'средний род',p:'множественное число'};
const casesDe = {N:'Nominativ',A:'Akkusativ',D:'Dativ',G:'Genitiv'};
const contractions = {am:'an dem',im:'in dem',zum:'zu dem',zur:'zu der',beim:'bei dem',vom:'von dem'};
const preposition = {
  'Am Bahnhof':['у, на вокзале'], 'Der Einkauf':['к супермаркету'],
  'Das Foto':['в воскресенье','к Рейну'], 'Der rote Tisch':['в кафе','у окна','за другим столом'],
  'Ein kurzer Tag':['после обеда'], 'Eine falsche Tasche':['в поезде','в бюро находок'],
  'Das Picknick':['у озера','в доме','в гостиной'], 'Der zweite Schlüssel':['в офисе','на тренировке','в кафе'],
  'Ein anderes Geschenk':['на день рождения','в январе','на следующий день'],
  'Das Tauschregal':['на лестничной площадке','в подвале'], 'Die letzte Fähre':['остаться'],
  'Eine unauffällige Leistung':['в защищённом квартале'], 'Die Jury':['в качестве мерила'],
  'Der Preis der Genauigkeit':['от первого издания','в послесловии'], 'Im Nachhinein':['к дальним краям'],
};

export function articleNotes(title) {
  const sequence = cases[title]?.split(' ') || [];
  let i = 0, contraction = 0;
  return token => {
    const form = token.toLowerCase(), spec = sequence[i];
    if (!spec || form !== spec.slice(0,-2)) return;
    i++;
    const c = spec.at(-2), g = spec.at(-1);
    const features = casesDe[c] + ', ' + gender[g];
    if (c === 'R') return {lemma:form,ru:relatives[form]+', относительное местоимение, '+gender[g]};
    if (c === 'S') return {lemma:form,ru:'это (указательное местоимение)'};
    if (contractions[form]) return {lemma:contractions[form],ru:preposition[title][contraction++]+' ('+features+')'};
    if (form.startsWith('kein')) return {lemma:'kein',ru:'отрицание «ни один», '+features};
    if (form.startsWith('ein')) return {lemma:'ein',ru:'неопределённый артикль, '+features};
    return {lemma:'der / die / das',ru:'определённый артикль, '+features};
  };
}

// A reading gloss describes only this use. Leave the standalone dictionary
// record untouched when a passage needs a different meaning or an auxiliary.
const name = (ru) => ['имя',ru];
const place = (ru) => ['географическое название',ru];
const infinitive = ['zu','частица перед инфинитивом'];
const perfect = ['haben','вспомогательный глагол, прошедшее время'];
const passive = ['werden','вспомогательный глагол в пассиве'];
const emphatic = ['gerade','именно'];
const notes = {
  'Am Bahnhof':{
    Mia:name('Мия'), Sie:'она (Мия)', um:'в (точное время)', Uhr:'часов (при указании времени)',
    kommt:['kommen','прибывает'],
  },
  'Der Einkauf':{
    Paul:name('Пауль'), geschlossen:['geschlossen','закрыта'], länger:['lang','длиннее'],
  },
  'Ein freier Platz':{
    Lea:name('Леа'), in:'в (куда)', stieg:['steigen','села в автобус (in den Bus steigen)'], Sie:'она (Леа)',
    an:'на (остановке)', nächsten:['nächste','следующей'], ältere:['alt','пожилые'], Leute:'люди',
    einstiegen:['einsteigen','садились в автобус'],
  },
  'Das Experiment':{
    sperrte:['sperren','перекрыл'], probeweise:'в порядке эксперимента', befürchteten:['befürchten','опасались'],
    Umsatzeinbußen:['Umsatzeinbuße','потери выручки'], Nach:'спустя', meldeten:['melden','сообщили'],
    sie:'они (торговцы)', Laufkundschaft:'случайные покупатели', kaum:'едва, почти не',
    höhere:['hoch','более высокие'], Einnahmen:['Einnahme','выручка'],
  },
  'Der Umweg':{
    Seit:'с тех пор как', auf:'на (сделать ставку на что-либо)', digitale:['digital','цифровые'],
    setzt:['setzen auf','делает ставку на'], gelangen:'попадают', schneller:['schnell','быстрее'],
    in:'в (куда)', Satz:'типографский набор', Ausgerechnet:'как раз', eingesparte:['einsparen','сэкономленное'],
    fehlt:['fehlen','не хватает'], um:'чтобы (um … zu)', mit:'с', etwas:'небольшой',
    Abstand:'временной промежуток', zu:infinitive,
  },
  'Die Lücke':{
    für:'в сочетании Beleg für — доказательство чего-либо', lückenlos:'полный, без пробелов', galt:['gelten als','считался'], als:'в качестве, как', nach:'о (спрашивать о ком-то)',
    Stimmen:['Stimme','голоса'], derer:'тех (Genitiv)', fragte:['fragen','спрашивал'],
    Gelegenheit:'возможность', zu:infinitive, hinterlassen:'оставить после себя', etwas:'что-то',
    Sein:['sein','его (архива)'], Beleg:'доказательство', Einvernehmen:'согласие',
    hieße:['heißen','означало бы'], seiner:['sein','его (молчания)'], verkennen:'не понимать, упускать из виду',
  },
  'Das Foto':{
    Köln:place('Кёльн'), Meine:['mein','моя'], Bonn:place('Бонн'), sie:'она (сестра)',
    Rhein:place('Рейн'), macht:['machen','делает снимок'], von:'на фото изображён тот, о ком идёт речь',
  },
  'Der rote Tisch':{
    Café:'кафе', rote:['rot','красный'], anderen:['ander','другим'], Er:'он (стол)', weiß:'белый',
  },
  'Ein kurzer Tag':{
    beginnt:['beginnen','начинаются'], Unterricht:'занятия', um:'в (точное время)', Um:'в (точное время)', Ben:name('Бен'),
  },
  'Eine falsche Tasche':{
    Otto:name('Отто'), schwarze:['schwarz','чёрную'], mitgenommen:['mitnehmen','взял с собой'],
    Erst:'только', darin:'в ней (в сумке)', Seine:['sein','его'], eigene:['eigen','собственная'],
    gleich:'такая же', roten:['rot','красную'], Griff:'ручка сумки', hat:perfect,
  },
  'Das Picknick':{
    See:'озеро', Wegen:'из-за', Decke:'плед, одеяло', Boden:'пол', Wohnzimmer:'гостиная',
    haben:perfect, unser:'наш', gemacht:['machen','устроили пикник'],
  },
  'Der zweite Schlüssel':{
    Nora:name('Нора'), ihren:['ihr','свой (ключ Норы)'], Büro:'офис', ihr:'её (сосед Норы)',
    zweiten:['zweite','второй (ключ)'], Café:'кафе', bis:'пока не',
  },
  'Ein anderes Geschenk':{
    Oskar:name('Оскар'), wünschte:['wünschen','хотел получить'], sich:'себе', mehr:'больше (с отрицанием)',
    Seine:['sein','его'], schenkten:['schenken','подарили'], jedem:['jeder','каждом (конверте)'],
    stand:['stehen','было написано'], gemeinsamen:['gemeinsam','совместный'], ersten:['erste','первый'],
    Januar:'январь', öffnete:['öffnen','открыл'], nächsten:['nächste','следующий'],
  },
  'Ein Platz im Büro':{
    erlaubte:['erlauben','разрешила'], pro:'в (дважды в неделю)', zu:infinitive, wählte:['wählen','выбрал'],
    neue:['neu','новые'], gerade:emphatic, anderes:['ander','другая'],
  },
  'Das Tauschregal':{
    Regal:'стеллаж', auftauchte:['auftauchen','появился'], Mira:name('Мира'), alte:['alt','старые'],
    immer:'всё (постепенное усиление)', enger:['eng','теснее'], Hausgemeinschaft:'жильцы дома',
    größeren:['groß','побольше'],
  },
  'Die letzte Fähre':{
    Seit:'с тех пор как', Fähre:'паром', ablegt:['ablegen','отплывает'], auf:'на', weniger:'меньше',
    Betreiber:'перевозчик', verweist:['verweisen auf','указывает на'], einst:'прежде',
    geringen:['gering','низкие'], Fahrgastzahlen:['Fahrgastzahl','число пассажиров'],
    Wirte:['Wirt','хозяева ресторанов'], allein:'уже сама по себе', späten:['spät','поздней'],
    habe:['haben','вспомогательный глагол в косвенной речи'], Bleiben:'пребывание, решение остаться',
    bewegt:['bewegen','побудила'],
  },
  'Keine zweite Chance':{
    Museum:'музей', ließ:['lassen','дать возможность, позволить'], über:'по поводу (голосования)',
    zeigte:['zeigen','показал'], erst:'только', Künstlers:['Künstler','художника'], Bei:'при, во время',
    zweiten:['zweite','втором'], stiegen:['steigen','выросли'], Werte:['Wert','оценки'],
    bekannte:['bekannt','известные'], deutlich:'заметно', Werk:'произведение', nun:'в данном случае',
    bewertet:['bewerten','оценено'], wurde:passive, sich:'часть оборота ließ sich nicht klären — не удалось выяснить',
  },
  'Das freie Rad':{
    verleiht:['verleihen','даёт напрокат'], ersten:['erste','первого'], halben:['halb','половины часа'],
    kostenlos:'бесплатно', ihr:'свой (велосипед каждого)', Rad:'велосипед', nach:'спустя',
    gleich:'сразу', nächste:['nächste','следующий'], Betreiber:'оператор проката', Ärgernis:'неприятность',
    liefert:['liefern','даёт'], Daten:'данные', darüber:'о том', Räder:['Rad','велосипеды'],
    gebraucht:['brauchen','нужны'], werden:passive,
  },
  'Eine unauffällige Leistung':{
    ihre:['ihr','свою (города)'], Hochwasservorsorge:'меры по защите от наводнений',
    bewertete:['bewerten','оценивал'], erschien:['erscheinen','показался'], teuerste:['teuer','самый дорогой'],
    weitgehend:'в значительной степени', geschützten:['schützen','защищённом'], Viertel:'квартал города',
    war:['sein','вспомогательный глагол, предпрошедшее время'], jahrelang:'годами',
    verzeichnet:['verzeichnen','зафиксирован'], worden:passive, Erst:'только', Simulation:'моделирование',
    Deichbruchs:['Deichbruch','прорыва дамбы'], machte:['machen','сделало'], was:'то, что',
    systematisch:'систематически', ausblendete:['ausblenden','оставляла без внимания'], Gerade:emphatic,
    Maßnahme:'мера', hatte:perfect, ihr:'ей (мере)', Anschein:'видимость', Entbehrlichkeit:'ненужность',
    verliehen:['verleihen','придал'],
  },
  'Die Jury':{
    erst:'лишь', sie:'оно (жюри)', gesichtet:['sichten','просмотрела'], hatte:perfect,
    Unerwarteten:['das Unerwartete','неожиданному'], Raum:'пространство, возможность проявиться',
    abgelehnten:['ablehnen','получившие отказ'], darin:'в этом', ausgerechnet:'именно', durch:'посредством',
    vertraute:['vertraut','привычные'], Maßstab:'мерило, критерий', weiteren:['weiter','последующих'],
    Beiträge:['Beitrag','конкурсные работы'],
  },
  'Der stille Lesesaal':{
    erfasste:['erfassen','учитывала'], ihre:['ihr','свою'], Auslastung:'загруженность', anhand:'на основе',
    ausgeliehener:['ausleihen','выданных'], Medien:['Medium','библиотечные материалы'], Lesesaal:'читальный зал',
    Forschende:'исследователи', mit:'с', eigenen:['eigen','собственными'], Unterlagen:['Unterlage','материалы'],
    arbeiteten:['arbeiten','работали'], galt:['gelten als','считался'], verzichtbar:'такой, без которого можно обойтись',
    seine:['sein','его'], wurde:passive, Beschwerden:['Beschwerde','жалобы'], nach:'согласно',
    Rechnung:'подсчёт', jährliche:['jährlich','за год'], Raum:'помещение',
  },
  'Der Preis der Genauigkeit':{
    Ausgabe:'издание', neue:['neu','новое'], vermerkt:['vermerken','отмечает'], gewissenhaft:'тщательно',
    Erstdruck:'первое печатное издание', dessen:'его (первого издания)', Setzer:'наборщик',
    eigenmächtig:'по собственной инициативе', in:'в (во что)', Zeichensetzung:'пунктуация',
    eingegriffen:['eingreifen','вмешался'], hatte:perfect, erfährt:['erfahren','узнаёт'],
    beiläufig:'мимоходом', Apparat:'научный аппарат издания', verleiht:['verleihen','придаёт'],
    damit:'тем самым', ausgerechnet:'именно', jenen:['jener','тем'], Rang:'статус', Norm:'норма',
    deren:'чьё, которых', Urheberschaft:'авторство', zu:infinitive, seine:['sein','его'],
    vornehmste:['vornehm','главная'], gewesen:['sein','была'], wäre:['sein','была бы'],
  },
  'Die Festrede':{
    versäumte:['versäumen','упустил возможность'], es:'указывает на последующий инфинитивный оборот',
    Geehrten:['die Geehrten','те, кого чествовали'], zu:infinitive, würdigen:'отдать должное',
    Studentin:'студентка', Ablauf:'ход мероприятия', unterbrach:['unterbrechen','прервала'],
    um:'чтобы (um … zu)', an:'о (напомнить о чём-то)', ausstehende:['ausstehen','ещё не принятое'],
    verwies:['verweisen','направили, отослали'], sie:'её (студентку)', auf:'к (указанному порядку)',
    Dienstweg:'официальный порядок обращения', daraufhin:'вслед за этим', einsetzte:['einsetzen','начались'],
    ließ:['lassen','можно было'], sich:'часть оборота ließ sich deuten — можно было истолковать',
    höchst:'крайне', unterschiedlich:'по-разному',
  },
  'Im Nachhinein':{
    lässt:['lassen','оставляет'], kaum:'едва ли, почти ни одной', Kindheitserinnerung:'детское воспоминание',
    um:'чтобы', späteren:['spät','будущую'], seines:['sein','своего'], anzukündigen:['ankündigen','предвосхитить'],
    wäre:['sein','вспомогательный глагол, условие в прошлом'], Neigung:'склонность', Ferne:'дальние края',
    hätten:['haben','вспомогательный глагол, нереальное прошлое'], belegen:'подтверждать', können:'могли бы',
    tut:['keinen Abbruch tun','не умаляет'], Geschlossenheit:'цельность', Darstellung:'изложение',
    Abbruch:['keinen Abbruch tun','не умалять'], Wohl:'здесь усиливает противопоставление «но вот»',
    ihrer:['ihr','его (изложения)'], Beweiskraft:'доказательность',
  },
};

export function lessonNote(title, text, next) {
  if (title === 'Der zweite Schlüssel' && text === 'hat' && next === 'ihren') {
    return {lemma:'haben',ru:perfect[1]};
  }
  if (title === 'Keine zweite Chance' && text === 'ließ' && next === 'sich') {
    return {lemma:'lassen',ru:'было возможно (в сочетании с sich)'};
  }
  if (title === 'Der stille Lesesaal' && text === 'als') {
    return {lemma:'als',ru:next === 'der'?'чем (сравнение)':'в качестве (после gelten)'};
  }
  if (title === 'Das Foto' && text === 'mir' && !next) return {lemma:'ich',ru:'меня (сфотографировала меня)'};
  if (title === 'Die Jury' && text === 'geben') return {lemma:'Raum geben',ru:'дать место, позволить проявиться'};
  const gloss = notes[title]?.[text];
  if (!gloss) return;
  if (Array.isArray(gloss)) return {lemma:gloss[0],ru:gloss[1]};
  return {lemma:text,ru:gloss};
}
