// Frequent slips of Russian speakers in German. The same shape as lib/writing-hints.js: only clear cases are listed.
const RULES = [
  [/\b(ich) (bist|ist|sind|hat|haben|hast)\b/i, null, 'С ich говорят ich bin, ich habe.'],
  [/\b(du) (bin|ist|habe|hat|haben)\b/i, null, 'С du говорят du bist, du hast.'],
  [/\b(er|es) (bin|bist|habe|haben|hast)\b/i, null, 'С er, sie, es говорят er ist, er hat.'],
  [/\b(wir) (ist|bin|bist|habt|hat)\b/i, null, 'С wir говорят wir sind, wir haben.'],
  [/\b(ich) (\w+)(st|en)\b(?! (?:und|oder))/, null, null],
  [/(?<=^|[.!?] )(heute|morgen|gestern|dann|jetzt|abends|morgens|am \w+|im \w+) (ich|du|er|wir|ihr) (\w+)/i, '$1 $3 $2', 'Глагол в предложении всегда на втором месте: Heute gehe ich …'],
  [/\b(weil|dass|wenn|obwohl) (ich|du|er|sie|es|wir|ihr) (bin|bist|ist|sind|seid|habe|hast|hat|haben|habt|kann|kannst|können|muss|musst|müssen|will|wollen) (?!\b(?:und|oder)\b)\w+/i, '$1 $2 … $3', 'После weil, dass, wenn и obwohl глагол уходит в конец: weil ich müde bin.'],
  [/\b(kann|kannst|können|muss|musst|müssen|will|willst|wollen|darf|soll|möchte) (?:\w+ ){0,4}zu (gehen|machen|lernen|kaufen|essen|fahren|kommen|sehen|sprechen|arbeiten)\b/i, null, 'После модального глагола zu не нужно: Ich kann kommen.'],
  [/\b(nach) (Hause)\b(?= (?:bin|bist|ist|sind)\b)/i, 'zu Hause', 'Находиться дома: zu Hause. Nach Hause — идти домой.'],
  [/\b(ich gehe|ich fahre|wir gehen|wir fahren) zu Hause\b/i, '$1 nach Hause', 'Идти домой: nach Hause. Zu Hause — находиться дома.'],
  [/\b(gehe|gehen|geht|gehst|fahre|fahren|fährt) in die Hause\b/i, '$1 nach Hause', 'Домой: nach Hause.'],
  [/\bich (?:habe|hab) (gegangen|gefahren|gekommen|geflogen|gelaufen|geblieben|aufgestanden|eingeschlafen)\b/i, 'ich bin $1', 'Глаголы движения и смены состояния берут sein: ich bin gegangen.'],
  [/\b(?:habe|hast|hat|haben) (?:\w+ ){1,4}(gegangen|gefahren|gekommen|geflogen|geblieben|aufgestanden)\b/i, null, 'Глаголы движения и смены состояния берут sein: Wir sind nach Berlin gefahren.'],
  [/\b(warte|warten|wartet|wartest) (für|an)\b/i, '$1 auf', '«Ждать кого-то» — warten auf.'],
  [/\b(interessiere mich|interessiert sich|interessieren uns) (in|an|mit)\b/i, '$1 für', '«Интересоваться» — sich interessieren für.'],
  [/\bhabe Angst (von|aus)\b/i, 'habe Angst vor', '«Бояться чего-то» — Angst haben vor.'],
  [/\b(mehr) (gut|groß|klein|alt|jung|schnell|schön|billig|teuer)\b/i, null, 'Сравнение образуют окончанием -er: größer, schöner; gut превращается в besser.'],
  [/\b(größer|kleiner|besser|älter|jünger|schneller|schöner|billiger|teurer) wie\b/i, '$1 als', 'После сравнительной степени стоит als.'],
  [/\bkein (Zeit|Lust|Idee|Schwester|Arbeit|Katze|Milch|Ahnung)\b/, 'keine $1', 'Слово женского рода: keine.'],
  [/\b(ein|mein|dein|kein) (Schwester|Mutter|Katze|Tasche|Stadt|Schule|Wohnung|Lehrerin|Freundin|Familie|Woche|Stunde)\b/, '$1e $2', 'Слово женского рода: eine, meine, keine.'],
  [/\b(eine|meine|keine) (Bruder|Vater|Hund|Freund|Lehrer|Tag|Haus|Buch|Auto|Zimmer|Kind|Problem)\b/, null, 'Слово мужского или среднего рода: ein, mein, kein (или -en в винительном падеже мужского рода).'],
  [/\bIch bin (\d+) Jahre\b(?! alt)/i, 'Ich bin $1 Jahre alt', 'Возраст: Ich bin 15 Jahre alt.'],
  [/\bich habe (\d+) Jahre\b/i, 'ich bin $1 Jahre alt', 'Возраст называют с sein: Ich bin 15 Jahre alt.'],
].filter(([, , why]) => why);
const NOUNS = /(?<=\b(?:[Dd](?:er|ie|as|en|em)|[Ee]ine?n?|[Mm]eine?n?|[Kk]eine?) )(schule|haus|buch|mutter|vater|bruder|schwester|hund|katze|freund|freundin|auto|stadt|zimmer|lehrer|arbeit|tag|woche|abend|morgen|problem|kind|familie|musik|essen)\b/;

export function germanHints(text, max = 5) {
  const s = String(text ?? ''), found = [];
  for (const [re, better, why] of [...RULES, [NOUNS, (m) => m[0][0].toUpperCase() + m[0].slice(1), 'Все существительные в немецком пишут с большой буквы.']]) {
    const m = re.exec(s);
    if (!m || found.some((f) => m.index < f.at + f.text.length && f.at < m.index + m[0].length)) continue;
    found.push({ at: m.index, text: m[0].trim(), better: typeof better === 'function' ? better(m) : better && better.replace(/\$(\d)/g, (_, n) => m[n] ?? ''), why });
  }
  return found.sort((a, b) => a.at - b.at).slice(0, max);
}
