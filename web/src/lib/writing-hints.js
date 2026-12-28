// Soft hints for free writing: typical slips of Russian speakers in articles, prepositions and set phrases.
// This is not a grammar checker: only patterns that are nearly always wrong are listed, silence promises nothing.
// Each rule: [pattern, what to write instead (may use $1), why].
const RULES = [
  [/\bby (foot)\b/i, 'on foot', '«Пешком» — on foot. С by говорят о транспорте: by bus.'],
  [/\b(?:go|goes|went|going|gone) (?:to )?(?:the )?home\b(?! of\b)/i, null, null],
  [/\b(go|goes|went|going|gone|come|comes|came|coming|get|gets|got) to home\b/i, '$1 home', 'Перед home со значением «домой» предлог не нужен.'],
  [/\bin (monday|tuesday|wednesday|thursday|friday|saturday|sunday)s?\b/i, 'on $1', 'С днями недели ставится on.'],
  [/\b(?:in|on) (next|last) (week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b(?!'s)/i, '$1 $2', 'Перед next и last предлог не нужен.'],
  [/\bat the (morning|evening|afternoon)\b(?=[.,!?]| i\b| we\b|$)/i, 'in the $1', 'Утром, днём и вечером — in the.'],
  [/\bin the night\b(?=[.!?]|$)/i, 'at night', '«Ночью» — at night.'],
  [/\bin the weekends?\b/i, 'at the weekend', '«На выходных» — at the weekend, в США on the weekend.'],
  [/\bin (\d{1,2}(?::\d\d)?) (?:o'clock|am|pm|a\.m\.|p\.m\.)/i, 'at $1…', 'С часами ставится at.'],
  [/\b(listen|listens|listened|listening) (music|the radio|the teacher|songs?|podcasts?|me|him|her|us|them)\b/i, '$1 to $2', 'После listen нужен to.'],
  [/\b(depend|depends|depended|depending) (?:from|of)\b/i, '$1 on', '«Зависеть от» — depend on.'],
  [/\b(wait|waits|waited|waiting) (me|him|her|us|them|you|the bus|a bus|the train|the answer)\b/i, '$1 for $2', '«Ждать кого-то» — wait for.'],
  [/\b(interested) (?:with|by|about)\b/i, '$1 in', '«Интересоваться» — interested in.'],
  [/\b(good|bad) in (english|german|maths|math|sports?|music|history|physics|chemistry|biology|cooking|drawing|singing|dancing|swimming)\b/i, '$1 at $2', 'Хорошо или плохо уметь что-то — good at, bad at.'],
  [/\b(married|marries|marry) (?:with|on)\b/i, null, null],
  [/\bmarried with (a|an|the|my|his|her)\b/i, 'married to $1', 'Женат на ком-то, замужем за кем-то — married to.'],
  [/\b(afraid|scared) from\b/i, '$1 of', '«Бояться чего-то» — afraid of.'],
  [/\b(proud) (?:for|with|by)\b/i, '$1 of', '«Гордиться чем-то» — proud of.'],
  [/\b(tired) from (?=\w+ing\b)/i, '$1 of ', '«Надоело что-то делать» — tired of. Если речь об усталости после дела, tired from верно.'],
  [/\b(discuss|discusses|discussed|discussing) about\b/i, '$1', 'После discuss предлог не нужен.'],
  [/\b(enter|entered|entering) (?:in|to|into) (the|a|my) (room|house|building|classroom|shop|office)\b/i, '$1 $2 $3', 'После enter в значении «войти» предлог не нужен.'],
  [/(?<!\b(?:the|an|no|any|my|your|his|her|our|their|right|correct|obtain|get|find|want) )\b(answer|answers|answered|answering) (?:to|on) (the|my|your|his|her|this|a) (question|letter|email|call|phone)s?\b/i, '$1 $2 $3', 'После глагола answer предлог не нужен. С существительным верно: an answer to.'],
  [/\b(phone|call|calls|called|phoned) to (me|him|her|us|them|you|my)\b/i, '$1 $2', 'После call предлог не нужен.'],
  [/\b(tell|tells|told) to (me|him|her|us|them|you|my)\b/i, '$1 $2', 'После tell сразу стоит тот, кому говорят.'],
  [/\b(say|says|said) (me|him|her|us|them) (?!is\b|was\b)/i, '$1 to $2 ', 'После say нужен to, либо возьми tell: told me.'],
  [/\b(explain|explains|explained) (me|him|us|them)\b/i, '$1 to $2', 'Объяснить кому-то — explain to.'],
  [/\b(suggest|suggested|suggests) (?:me|him|her|us|them) to\b/i, '$1 that…', 'После suggest нужен глагол на -ing или that: She suggested going.'],
  [/\b(on) (the )?(picture|photo)s?\b/i, 'in the $3', '«На картинке, на фото» — in the picture, in the photo.'],
  [/\bon (the )?(english|german|russian|french|belarusian)\b(?! (?:exam|test|grammar|literature|language|lesson|book|side|team|market|coast|website|channel|tv|class|course))/i, 'in $2', '«По-английски, на английском» — in English.'],
  [/\bin (the )?internet\b/i, 'on the internet', '«В интернете» — on the internet.'],
  [/\bin (?:the )?(street|bus|train|plane)\b(?= (?:to|home|yesterday|every|and i|when i was going))/i, 'on the $1', 'В транспорте с проходом говорят on: on the bus.'],
  [/\bfrom one side\b/i, 'on the one hand', '«С одной стороны» — on the one hand.'],
  [/\bfrom (?:the )?other side,/i, 'on the other hand,', '«С другой стороны» — on the other hand.'],
  [/\b(?:in|on) my opinion,? i think\b/i, 'in my opinion / I think', 'Достаточно чего-то одного.'],
  [/\b(?:on|by) my opinion\b/i, 'in my opinion', '«По моему мнению» — in my opinion.'],
  [/\b(go|goes|went|going) (shop|cinema|park|gym|museum|theatre|zoo|library)\b/i, '$1 to the $2', 'Нужны предлог и артикль: go to the cinema.'],
  [/\b(go|goes|went|going) to (cinema|gym|theatre|zoo|supermarket|dentist|doctor|seaside|beach)\b/i, '$1 to the $2', 'С этим местом обычно нужен the.'],
  [/\bplay(s|ed|ing)? the (football|basketball|tennis|volleyball|chess|hockey|computer games)\b/i, 'play$1 $2', 'Перед играми артикль не нужен.'],
  [/\bplay(s|ed|ing)? (guitar|piano|violin|drums|flute)\b/i, 'play$1 the $2', 'С музыкальными инструментами обычно ставят the.'],
  [/\b(am|is|are|was|were) (doctor|teacher|student|engineer|driver|nurse|programmer|lawyer|pupil|schoolboy|schoolgirl)\b/i, null, null],
  [/\b(i am|i'm|he is|he's|she is|she's|i was|he was|she was) (doctor|teacher|student|driver|nurse|programmer|lawyer|pupil|manager|writer|singer)\b/i, '$1 a $2', 'Перед профессией нужен артикль a.'],
  [/\b(i am|i'm|he is|he's|she is|she's|i was|he was|she was) (engineer|actor|artist|architect|accountant|officer)\b/i, '$1 an $2', 'Перед профессией нужен артикль an.'],
  [/\ba (apple|egg|hour|orange|old|interesting|important|umbrella|idea|exam|example|english|easy|animal|elephant|island|office|uncle|aunt|honest|email|answer|area|expensive|excellent|amazing)\b/i, 'an $1', 'Перед гласным звуком ставится an.'],
  [/\ban (university|useful|european|unit|uniform|euro|user|usual|house|new|big|year|book|one)\b/i, 'a $1', 'Важен звук, а не буква: здесь слово начинается с согласного звука.'],
  [/\b(an?) (advice|information|furniture|homework|equipment|luggage|knowledge|money|progress|bread)\b(?! \w+(?:er|or|desk|system|page|centre|center|box|bin|column|technology|bar)\b)/i, 'some $2', 'Это слово неисчисляемое, артикль a к нему не ставится.'],
  [/\b(advices|informations|furnitures|homeworks|equipments|knowledges|progresses in)\b/i, null, null],
  [/\b(advice|information|furniture|homework|equipment|knowledge)s\b/i, '$1', 'Слово неисчисляемое, множественного числа нет.'],
  [/\b(peoples|childrens|mans|womans|childs)\b(?!')/i, 'people / children / men / women', 'Множественное число здесь особое: people, children, men, women.'],
  [/(?<!\b(?:\w+ing|for|of|other|old|young) (?:other )?)\bpeople (is|was|has|likes|wants|goes|thinks)\b/i, 'people + форма без -s', 'People — множественное число: people are, people have, people like.'],
  [/(?<!\b(?:does|did|do|let|will|can) )\b(everybody|everyone|somebody|someone|nobody|everything) (are|have|know)\b/i, null, 'После этих слов глагол стоит в единственном числе: everybody is, everyone knows.'],
  [/\b(he|she) (don't|have not|haven't|have|go|like|want|need|live|work|play|know|think|say|make|do)\b(?!')/i, null, 'С he и she в Present Simple нужно окончание -s или doesn\'t. После does, did и модальных глаголов всё верно.'],
  [/(?<!\b(?:the|a|free|his|her|their|my|your|our|of|no) )\b(can|must|should|will|could|would|may|might) to (?=\w)/i, '$1 ', 'После модального глагола to не нужен.'],
  [/\b(i am|i'm) agree\b/i, 'I agree', 'Agree — глагол, am не нужен.'],
  [/\bi (feel|felt) myself (well|good|bad|better|happy|tired|sick|great|fine)\b/i, 'I $1 $2', 'После feel слово myself не нужно.'],
  [/\b(?:i|he|she|we|they) (?:have|has) (\d+) years(?: old)?\b/i, 'am / is $1 years old', 'Возраст называют с глаголом be: I am 15.'],
  [/\b(more) (better|worse|easier|bigger|faster|cheaper|older|younger|happier|stronger)\b/i, '$2', 'Слово уже в сравнительной степени, more не нужно.'],
  [/\b(better|bigger|worse|older|faster|easier|cheaper|more \w+) then\b/i, '$1 than', 'В сравнении пишется than.'],
  [/\b(although|though) ([^.!?]{3,80}), but\b/i, '$1 …, …', 'После although второе but не нужно.'],
  [/\bbecause of (i|he|she|we|they|it) /i, 'because $1 ', 'Перед целым предложением стоит because без of.'],
  [/\b(did|didn't|did not) (went|saw|bought|came|took|made|had|gave|told|found|knew|thought|wrote|ate|got)\b/i, null, 'После did и didn\'t глагол стоит в начальной форме: didn\'t go.'],
  [/\b(enjoy|enjoyed|enjoys|avoid|finish|finished) to (\w+)\b/i, '$1 + -ing', 'После этого глагола нужна форма на -ing: enjoy reading.'],
  [/\b(look|looking) forward to (meet|see|hear|visit|work|go|get|receive)\b/i, '$1 forward to …ing', 'После look forward to нужна форма на -ing: to seeing you.'],
  [/\b(make|makes|made|making) (homework|sport|sports|exercises|the shopping|the dishes)\b/i, 'do …', 'Говорят do homework, do sport, do the shopping.'],
  [/\b(do|does|did|doing) (a )?(mistakes?|decisions?|breakfast|dinner|friends|noise)\b/i, 'make $2$3', 'Говорят make a mistake, make a decision, make dinner.'],
  // Questions and word order.
  [/\b(do|does|did) (i|you|he|she|it|we|they|the \w+|my \w+|your \w+|this \w+|that \w+) (has|goes|likes|wants|needs|works|lives|plays|knows|makes|costs|takes|contains|includes|starts|opens|means|looks|comes)\b/i, (m) => `${m[1]} ${m[2]} ${BASE[m[3].toLowerCase()] ?? m[3].replace(/s$/i, '')}`, 'После do, does и did в вопросе глагол стоит в начальной форме.'],
  [/\b(did) (i|you|he|she|it|we|they) (went|saw|bought|came|took|made|had|gave|told|found|knew|thought|wrote|ate|got|was|were)\b/i, null, 'В вопросе с did глагол стоит в начальной форме: Did you go?'],
  [/(?<=^|[.!?] )(what|where|when|why|how) (you|he|she|they|we|it) (do|does|did|want|wants|go|goes|like|likes|live|lives|think|thinks|work|works|need|needs)\b[^.!?]*\?/i, null, 'В вопросе перед подлежащим нужен do, does или did: Where do you live?'],
  [/\bhow (it|this|that) (?:is )?called\b/i, 'what is $1 called', 'В вопросе «Как это называется?» говорят What is it called?'],
  [/\bhow (?:does|do) (it|he|she|they) looks? like\b/i, 'what does $1 look like', 'В вопросе о внешности: What does it look like?'],
  [/\b(i|you|we|they) (very|really much) (like|love|want|enjoy)\b(?! \w+ed)/i, 'I really $3 … / I $3 … very much', 'Порядок слов: very не ставят перед глаголом. I really like it. I like it very much.'],
  [/\b(?:don't|doesn't|didn't|can't|won't|haven't) (?:\w+ )?(nothing|nobody|nowhere|never)\b/i, null, 'В одном предложении хватает одного отрицания, согласуй: I don\'t know anything.'],
  [/\bthere is (many|two|three|four|five|some \w+s|a lot of \w+s)\b/i, 'there are $1', 'Глагол согласуй с тем, что стоит после: there are many books.'],
  [/\bthere (?:is|are) not (\w+) in\b/i, null, null],
  [/(?<!\b(?:of|and|or|to|for|like|about|than|between|with|if|wish) )\b(i|we|they|you) (was|is)\b(?! \w+ing\?)/i, (m) => (m[1].toLowerCase() === 'i' && m[2].toLowerCase() === 'was' ? null : `${m[1]} ${m[2].toLowerCase() === 'was' ? 'were' : m[1].toLowerCase() === 'i' ? 'am' : 'are'}`), 'Форма be должна быть согласована с подлежащим: we were, they are.'],
  [/(?<!\b(?:and|if|as|wish|though|of|than|or|to|for|like|with|only|were|see|unless|suppose|about) )\b(he|she|it) (were|are|am)\b(?! \w+ing\?)/i, null, 'Форма be должна быть согласована с подлежащим: he is, she was. После if и wish форма were верна.'],
  [/(?<=^|[.!?] |\b(?:and|but|now|because) )(I|he|she|we|they) (?!(?:bring|sing|ring|swing|cling|spring|fling|sting|string|wing|wring|sling|ping|king)\b)(\w{2,}ing)\b(?! (?:is|was)\b)/im, (m) => `${m[1]} ${{ i: 'am', he: 'is', she: 'is' }[m[1].toLowerCase()] ?? 'are'} ${m[2]}`, 'Перед глаголом с -ing нужна форма be: I am flying, she is working.'],
  [/\bi am (go|live|work|like|want|have|study|play|think|know)\b/i, 'I $1', 'Глагол be лишний: в Present Simple говорят I live, I work.'],
  // Forms and tenses.
  [/\b(want|wants|wanted|need|needs|needed|decide|decided|hope|hoped|would like) (go|buy|see|be|have|make|do|take|learn|get|find|ask|eat)\b/i, '$1 to $2', 'После этого глагола нужен to, форма на -ing не подходит: want to go.'],
  [/\b(?:have|has|'ve) (?:\w+ )?(went|saw|came|did|wrote|ate|took|gave|knew|spoke|broke|forgot)\b/i, null, 'В Perfect нужна третья форма глагола: have gone, have seen.'],
  [/\b(?:have|has|'ve) (?:\w+ ){1,4}(yesterday|(?<!since |on )last (?:week|month|year|night|summer)|\w+ (?:days|weeks|months|years) ago)\b/i, null, 'Если назван момент в прошлом, нужен Past Simple без have: I saw him yesterday.'],
  [/\bsince (two|three|four|five|six|seven|ten|\d{1,2}|many|a few) (days|weeks|months|years|hours)\b(?! ago)/i, 'for $1 $2', 'В Perfect: длительность называют с for, а since показывает начало.'],
  [/(?<!\b(?:know|wonder|ask|asked|sure|see|know|tell me) )\b(?:if|when) (?:i|you|he|she|we|they|it) will (\w+)\b[^.!?]*(?:,| i'll| will)/i, null, 'О будущем после if и when ставят настоящее время, не прошлое и не will: If it rains, …'],
  // Set phrases.
  [/\b(make|makes|made|making) (?:my |your |his |her |our |their |the |some )(homework|shopping|housework|research)\b/i, 'do $2', 'Говорят do homework, do research, do the shopping.'],
  [/\b(do|does|did|doing) (?:my |your |his |her |our |their |the |a |an )(mistakes?|decisions?|choice|plans?|phone call|appointment)\b/i, 'make $2', 'Говорят make a mistake, make a decision, make a choice.'],
  [/\bpersonally for me\b/i, 'personally / for me', 'Достаточно чего-то одного.'],
  [/\b(strong rain|big rain)\b/i, 'heavy rain', 'О сильном дожде говорят heavy rain.'],
  [/\blearn (me|him|her|us|them)\b/i, 'teach $1', 'Учить кого-то — teach, учиться самому — learn.'],
  [/\bon my work\b/i, 'at work', '«На работе» — at work.'],
].filter(([, , why]) => why);
const BASE = { has: 'have', goes: 'go' };

const SKIP_BEFORE = /\b(does|did|do|can|could|will|would|should|must|may|might|let|make|makes|made|help|helps|helped|see|saw|hear|heard|that|if|and|or|suggest|suggested|insist|insisted|recommend|recommended)(?: (?:not|n't))?\s*$/i;

/** [{ at, text, better, why }] in the order of the text, at most `max`; the same reason once. */
export function writingHints(text, max = 5) {
  const s = String(text ?? '').replace(/[’‘]/g, "'");
  const found = [];
  for (const [re, better, why] of RULES) {
    const m = re.exec(s);
    if (!m || (typeof better === 'function' && !better(m))) continue;
    // «Does she like», «I saw him go», «Although he have»: a helping word in front makes the base form right.
    if (/^(he|she|it) /i.test(m[0]) && SKIP_BEFORE.test(s.slice(0, m.index))) continue;
    if (found.some((f) => m.index < f.at + f.text.length && f.at < m.index + m[0].length)) continue;
    found.push({ at: m.index, text: m[0].trim(), better: typeof better === 'function' ? better(m) : better && better.replace(/\$(\d)/g, (_, n) => m[n] ?? '').replace(/\s+/g, ' ').trim(), why });
  }
  return found.sort((a, b) => a.at - b.at).slice(0, max);
}
