import { lessonNote, articleNotes } from './readingNotes.js';

// Only real dictionary records can be saved. A grammar note or a different sense
// must never borrow a progress ID from a homograph.
const indexCache = new WeakMap();
function dictionary(words) {
  if (indexCache.has(words)) return indexCache.get(words);
  const forms = new Map();
  function add(form, w) {
    if (!form) return;
    if (!forms.has(form)) forms.set(form, []);
    if (!forms.get(form).includes(w)) forms.get(form).push(w);
  }
  for (const w of words) {
    add(w.w, w);
    add(w.pl, w);
    if (w.pl && !/[ns]$/.test(w.pl)) add(w.pl + 'n', w);
    if (w.p === 'noun' && w.art !== 'die') {
      add(w.w + 's', w);
      add(w.w + 'es', w);
    }
  }
  indexCache.set(words, forms);
  return forms;
}

const verbs = {
  sein:'bin bist ist sind seid war warst waren wart wäre wärst wären wärt gewesen sei seien',
  haben:'habe hast hat habt hatte hattest hatten hattet hätte hättest hätten hättet gehabt',
  werden:'werde wirst wird werdet wurde wurden wurdest wurdet würde würden würdest würdet geworden worden',
  mögen:'mag magst mögt mochte mochten gemocht',
  wollen:'will willst wollt wollte wollten wolltest wolltet gewollt',
  müssen:'muss musst müsst musste mussten musstet musstest müsste müssten gemusst',
  dürfen:'darf darfst dürft durfte durften dürfte dürften gedurft',
  sollen:'soll sollst sollt sollte sollten solltest solltet',
  können:'kann kannst könnt konnte konnten könnte könntest könnten gekonnt',
  lesen:'lese liest lest las lasen gelesen', essen:'esse isst esst aß aßen gegessen',
  trinken:'trinke trinkst trinkt trank tranken getrunken', geben:'gebe gibst gibt gebt gab gaben gegeben',
  sehen:'sehe siehst sieht seht sah sahen gesehen', gehen:'gehe gehst geht ging gingen gegangen',
  kommen:'komme kommst kommt kam kamen gekommen', fahren:'fahre fährst fährt fahrt fuhr fuhren gefahren',
  bleiben:'bleibe bleibst bleibt blieb blieben geblieben', heißen:'heiße heißt hieß hießen hieße geheißen',
  stehen:'stehe stehst steht stand standen gestanden', sitzen:'sitze sitzt saß saßen gesessen',
  finden:'finde findest findet fand fanden gefunden', nehmen:'nehme nimmst nimmt nehmt nahm nahmen genommen',
  schreiben:'schreibe schreibst schreibt schrieb schrieben geschrieben',
  sprechen:'spreche sprichst spricht sprecht sprach sprachen gesprochen',
  wissen:'weiß weißt wisst wusste wussten gewusst', gelten:'gilt galt galten gegolten',
  steigen:'steige steigst steigt stieg stiegen gestiegen', einsteigen:'einsteigt einstieg einstiegen eingestiegen',
  liegen:'liege liegst liegt lag lagen gelegen', beginnen:'beginne beginnt begann begannen begonnen',
  tun:'tue tust tut tat taten getan', schlafen:'schlafe schläft schläfst schlief schliefen geschlafen',
  lassen:'lasse lässt lasst ließ ließen gelassen', laufen:'laufe läuft läufst lief liefen gelaufen',
  helfen:'helfe hilfst hilft half halfen geholfen', tragen:'trage trägst trägt trug trugen getragen',
  vergessen:'vergesse vergisst vergaß vergaßen', mitnehmen:'mitgenommen mitnimmt mitnahm',
  zurückkommen:'zurückkommt zurückkam zurückgekommen', verweisen:'verweist verwies verwiesen',
  verleihen:'verleiht verlieh verliehen', erfahren:'erfährt erfuhr erfuhren', unterbrechen:'unterbrach unterbricht',
  ankündigen:'angekündigt anzukündigen', eingreifen:'eingegriffen eingreift',
};
const verbForms = new Map(Object.entries(verbs).flatMap(([lemma, forms]) =>
  forms.split(' ').map(form => [form, lemma])));

const articles = {
  der:'мужской род в Nominativ, женский в Dativ или Genitiv, множественное число в Genitiv',
  die:'женский род или множественное число в Nominativ или Akkusativ',
  das:'средний род в Nominativ или Akkusativ',
  den:'мужской род в Akkusativ или множественное число в Dativ',
  dem:'мужской или средний род в Dativ', des:'мужской или средний род в Genitiv',
  ein:'мужской род в Nominativ или средний в Nominativ или Akkusativ',
  eine:'женский род в Nominativ или Akkusativ', einen:'мужской род в Akkusativ',
  einer:'женский род в Dativ или Genitiv', einem:'мужской или средний род в Dativ',
  eines:'мужской или средний род в Genitiv',
};
const contractions = {
  im:'in dem — в', am:'an dem — у, на, в', zum:'zu dem — к, на', zur:'zu der — к, на',
  beim:'bei dem — у, во время', vom:'von dem — от, с', ins:'in das — в', ans:'an das — к, на',
  aufs:'auf das — на', fürs:'für das — для', ums:'um das — вокруг', übers:'über das — через',
  durchs:'durch das — через', vorm:'vor dem — перед', unterm:'unter dem — под',
};
const grammar = {
  geben:'давать', zweimal:'дважды', dass:'что (союз)', er:'он', sie:'она, они, её или их', es:'оно, это', man:'люди вообще, кто-то',
  mich:'меня (Akkusativ)', mir:'мне (Dativ)', dich:'тебя (Akkusativ)', dir:'тебе (Dativ)',
  sich:'себе, себя', ihm:'ему (Dativ)', ihn:'его (Akkusativ)', ihnen:'им (Dativ)',
  ihr:'вы, ей, её или их', euch:'вам, вас', uns:'нам, нас',
  dessen:'чей, которого', deren:'чья, которой или которых', derer:'тех (Genitiv)',
  nicht:'не', und:'и', oder:'или', aber:'но', ob:'ли', sehr:'очень', nur:'только',
  an:'у, на, к', um:'в (о времени), вокруг или чтобы перед zu', bis:'до, пока не',
  dort:'там', deshalb:'поэтому', darin:'в этом, в ней', gegenüber:'напротив',
  wer:'кто', wen:'кого', wem:'кому', wessen:'чей', wie:'как', ja:'да', nein:'нет',
  bitte:'пожалуйста', danke:'спасибо', niemand:'никто', nichts:'ничего', etwas:'что-то, немного',
  alle:'все', allen:'всем', pro:'в расчёте на', durch:'через, благодаря',
  einige:'некоторые, несколько', viele:'много', weniger:'меньше', dieselben:'те же самые',
};
const possessives = {mein:'мой', dein:'твой', sein:'его', ihr:'её, их', unser:'наш', eur:'ваш', euer:'ваш'};

const phrases = [
  ['nach Hause','домой'], ['zu Hause','дома'], ['zum Glück','к счастью'], ['vor Ort','на месте'],
  ['je nach','в зависимости от'], ['Schlittschuh laufen','кататься на коньках'],
  ['es gibt','есть, имеется'], ['gibt es','есть, имеется'],
];
// A detached particle belongs only to its verb. Require a clause boundary
// after it so that e.g. «steht auf dem Tisch» is not read as aufstehen.
const separable = [
  [/^(rufe|rufst|ruft|rufen|rief|riefen)$/, 'an','anrufen','звонить по телефону'],
  [/^(steige|steigst|steigt|steigen|stieg|stiegen)$/, 'ein','einsteigen','садиться в транспорт'],
  [/^(stehe|stehst|steht|stehen|stand|standen)$/, 'auf','aufstehen','вставать'],
  [/^(kaufe|kaufst|kauft|kaufen|kaufte|kauften)$/, 'ein','einkaufen','делать покупки'],
  [/^(lade|lädst|lädt|laden|lud|luden)$/, 'ein','einladen','приглашать'],
  [/^(stelle|stellst|stellt|stellen|stellte|stellten)$/, 'vor','vorstellen','представлять кого-либо'],
  [/^(fällt|fallen|fiel|fielen)$/, 'auf','auffallen','бросаться в глаза'],
  [/^(stelle|stellt|stellte|stellten)$/, 'hinein','hineinstellen','ставить внутрь'],
  [/^(halte|hält|halten|hielt|hielten)$/, 'dagegen','dagegenhalten','возражать'],
  [/^(gebe|gibt|geben|gab|gaben)$/, 'zurück','zurückgeben','возвращать'],
  [/^(leihe|leiht|leihen|lieh|liehen)$/, 'aus','ausleihen','брать напрокат'],
  [/^(lege|legt|legen|legte|legten)$/, 'fest','festlegen','устанавливать, определять'],
  [/^(geht|gehen|ging|gingen)$/, 'ein','eingehen','поступать'],
];

function linkParts(tokens, forms) {
  const keys = tokens.map(t => t.text.toLowerCase());
  function link(i, j, lemma, ru, pos) {
    const entry = pos && forms.get(lemma)?.find(w => w.p === pos);
    const note = { lemma, ru, entry, group:[i,j] };
    tokens[i].note = tokens[j].note = note;
  }
  tokens.forEach((t,i) => {
    if (t.note) return;
    const pair = keys[i] + ' ' + keys[i+1];
    const phrase = phrases.find(([p]) => p.toLowerCase() === pair);
    if (phrase && /^\s+$/.test(t.after)) {
      link(i,i+1,...phrase,'phrase');
      return;
    }
    for (const [pattern, particle, lemma, ru] of separable) {
      if (!pattern.test(keys[i])) continue;
      for (let j=i+1; j<tokens.length && !/[,;:.!?]/.test(tokens[j-1].after); j++) {
        if (keys[j] !== particle) continue;
        if (j+1 < tokens.length && !/[,;:.!?]/.test(tokens[j].after) && !['und','oder','aber'].includes(keys[j+1])) continue;
        link(i,j,lemma,ru,lemma === 'ausleihen' ? undefined : 'verb');
        return;
      }
    }
  });
}

function lookup(tokens, i, forms) {
  const {text} = tokens[i], key = text.normalize('NFC').toLowerCase();
  const next = tokens[i+1]?.text || '';
  const note = (lemma,ru) => ({lemma,ru});
  const card = w => ({lemma:w.w,ru:w.ru,entry:w});
  const find = (lemma,p) => forms.get(lemma)?.find(w => w.p === p);
  if (Object.hasOwn(contractions,key)) {
    const [lemma,ru] = contractions[key].split(' — ');
    return note(lemma, ru + (lemma.endsWith(' das') ? ' (Akkusativ)' : ' (Dativ)'));
  }
  if (Object.hasOwn(articles,key)) {
    if (i && /,/.test(tokens[i-1].after) && key === 'der' && /^[a-z]/.test(next)) {
      return note('der','который (относительное местоимение) или артикль перед существительным');
    }
    const definite = key[0] === 'd';
    const extra = key === 'das' ? '. Также «это»' : key === 'ein' ? '. Также «один»' : '';
    return note(definite ? 'der / die / das' : 'ein', (definite?'Определённый':'Неопределённый')+' артикль, '+articles[key]+extra);
  }
  if (/^kein(e|en|er|es|em)?$/.test(key)) return note('kein','отрицание перед существительным, «нет», «ни один»');
  if (text === 'Sie') return note('sie / Sie','она, они, её, их или вежливое «Вы», «Вас»');
  if (text === 'Ihnen') return note('Sie','Вам (вежливое обращение, Dativ)');
  if (/^möchte(st|n|t)?$/.test(key)) return note('mögen','хотелось бы (вежливое желание)');
  if (/^jed(e|en|em|er|es)$/.test(key)) return note('jeder','каждый');
  if (/^dies(e|en|em|er|es)$/.test(key)) return note('dieser','этот');
  const poss = key.match(/^(mein|dein|sein|ihr|unser|eur|euer)(e|en|er|es|em)?$/);
  if (poss && key !== 'ihr' && key !== 'sein') return note(poss[1] === 'eur'?'euer':poss[1],possessives[poss[1]]);
  if (key === 'sein' && /^[A-ZÄÖÜ]/.test(next)) return note('sein','его (притяжательное слово) или «быть»');
  if (key === 'gibt') return note('geben','даёт');
  if (Object.hasOwn(grammar,key)) return note(key,grammar[key]);
  if (key === 'zu' && /(?:en|eln|ern)$/.test(next)) return note('zu','частица перед инфинитивом или предлог «к»');
  if (key === 'gerade' && /^Zahl/.test(next) && find('gerade','adj')) return card(find('gerade','adj'));
  if (key === 'gerade') return note(key,'сейчас, именно, прямой или чётный (о числе)');
  if (key === 'weiß' && /^(ich|er|sie|es)$/i.test(tokens[i-1]?.text) && find('wissen','verb')) return card(find('wissen','verb'));
  if (key === 'weiß') return note('weiß / wissen','белый или «знаю, знает»');
  if (text === 'See') return note('der See / die See','озеро (der See) или море (die See)');
  if (text === 'Bank') return note('die Bank','скамейка (Bänke) или банк (Banken)');
  if (text === 'Banken') return note('die Bank','банки (финансовые учреждения)');
  if (text === 'Messe') return note('die Messe','месса или выставка, ярмарка');
  if (key === 'wollen' && find(key,'verb')) return card(find(key,'verb'));
  const exact = forms.get(text)?.[0] || forms.get(key)?.[0];
  const irregular = find(verbForms.get(key),'verb');
  if (irregular && (!exact || text === key)) return card(irregular);
  if (exact) return card(exact);
  // Restrict suffix stripping to attested lemmas of the appropriate part of speech.
  for (const end of ['test','ten','tet','te','est','et','st','t','e']) {
    if (!key.endsWith(end)) continue;
    const stem = key.slice(0,-end.length);
    const w = find(stem+'en','verb') || find(stem+'n','verb');
    if (w) return card(w);
  }
  for (const end of ['en','er','em','es','e']) {
    if (!key.endsWith(end)) continue;
    const stem = key.slice(0,-end.length);
    const w = find(stem,'adj') || find(stem+'e','adj');
    if (w) return card(w);
  }
  const noun = find(key[0].toUpperCase()+key.slice(1),'noun');
  return noun && card(noun);
}

export function analyse(text, words, title) {
  const matches = [...text.matchAll(/\p{L}[\p{L}\p{M}]*(?:-[\p{L}\p{M}]+)*/gu)];
  const tokens = matches.map(({0:word,index},i) => ({
    text:word, index, after:text.slice(index+word.length,matches[i+1]?.index),
  }));
  const forms = dictionary(words);
  linkParts(tokens, forms);
  const articles = articleNotes(title);
  for (const [i,t] of tokens.entries()) {
    if (t.note) continue;
    t.note = articles(t.text) || lessonNote(title,t.text,tokens[i+1]?.text) || lookup(tokens,i,forms);
  }
  return tokens;
}
