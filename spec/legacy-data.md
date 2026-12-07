# Wordroom data map (docs/): read-only analysis

Nothing in the project was modified. Scripts and output are in the scratch folder:
- `C:/Users/PC/tools/scratch/analyze-data.js` is the main analyzer. Its full output is in `C:/Users/PC/tools/scratch/out.txt` (about 60 KB).
- `C:/Users/PC/tools/scratch/probe.js` and `probe2.js` through `probe8.js` hold the hash-derivation, synonym-quality and translation/POS checks.

All files are plain `window.X = {...}` scripts. They load cleanly in `vm` with a fake `window`.

## 0. ID conventions (progress compatibility)

Progress is stored in localStorage and keyed by these ids. They must be preserved byte-for-byte.

| Collection | Format | Rule | Examples |
|---|---|---|---|
| words | `${level}:${en}` | Holds for all 4058 records (`id === level+':'+en`). The `en` part is verbatim and **case-sensitive**: no lowercasing and no normalization. 14 ids contain spaces. Others contain `.`, `'` or `-`. | `A1:you`, `A1:I`, `A1:May` vs `A1:may`, `A1:March` vs `B1:march`, `A1:o'clock`, `A1:Mr.`, `A1:a.m.`, `A1:T-shirt`, `A1:good night`, `B1:according to`, `B2:X-ray`, `B2:mother-in-law` |
| phrasal | `pv-` + en with spaces replaced by `-` (lowercase) | Holds for all 297. 274 ids have 3 segments and 23 have 4. | `pv-give-up`, `pv-look-forward-to`, `pv-run-out-of` |
| images | `image:` + 16 lowercase hex | Originally sha256(en)[0:16] (1700 ids) or sha256(lowercased en) (20 ids). 51 ids, mostly template phrases with "...", cannot be reproduced, so **treat these ids as opaque and never recompute them**. | `image:df864c0596aa1a43` (abandon) |
| custom (user-added) | `custom:${crypto.randomUUID()}` | Stored in `progress.custom[]` | |
| phrasal groups | `p:UP` `p:DOWN` `p:OFF` `p:ON` `p:OUT` `p:IN` `p:OVER` `p:AWAY` `p:BACK` `p:THROUGH` `p:ABOUT` `p:OTHER` (12), plus `v:COME` … `v:WORK` and `v:OTHER` (22) | | |
| image decks/scopes | `photo:NN` or `photo:05-NN` (22 decks). Category scopes are `category:<Russian category name>`. | | `photo:45`, `photo:05-23`, `category:Антонимы` |
| word scopes | `A1-A2`, `B1`, `B2`, `all`, `custom`. The library also has `only-A1` and `only-A2`. Legacy values `A1`/`A2` map to `A1-A2`, and `bridge` maps to `B1`. | | |
| audio clip | 20 lowercase hex, served at `audio/{heart\|bella}/{hash}.mp3` | Opaque: it is not sha1, sha256 or md5 of the text, id or voice (tested). | |

**Caveat:** the word id embeds the CEFR level. If a word is re-levelled, it gets a new id and its progress is orphaned. The Postgres design needs a stable `legacy_id` column, kept separate from `level`.

### Progress objects (localStorage)

Keys:
- `wordroom-progress-v1` (words)
- `wordroom-phrasal-progress-v1`
- `wordroom-image-progress-v1`
- `wordroom-classic-plan-v1`
- `wordroom-dashboard-v1`
- `wordroom-speech-v1` (`{voice, rate}`)
- `wordroom-theme`
- `wordroom-focus-music-v1`

Shape of each progress object:
```
{ cards:{[id]:{status:'new'|'learning'|'review'|'known'|'paused', stage, first:'YYYY-MM-DD', introduced, due:'YYYY-MM-DD',
               attempts, mistakes, reviewReason:'again'|'hard', mastered(legacy bool),
               memory:{version:1,successes,interval,lapses,lastReview,outcome}}},
  details:{[id]:{favorite, tags[], notes:{association,memory,personalExample,source}, register[], lexical, practicePhrase}},
  custom:[{id:'custom:uuid',en,ru,pos,lexical,custom:true,example,level|groups}], level, limit, quizSize, dailyTag }
```
- If `status` is missing, it is derived: `mastered` means known, no record means new, `stage<0` means learning, anything else means review.
- The SRS intervals in memory-method.js are [1,3,7,14,30] days.

## 1. vocabulary.js: `window.WORDROOM_WORDS` (array, 4058 records, 1044 KB)

```
id        string  required  "A1:you"
en        string  required  "you"
level     string  required  A1|A2|B1|B2
pos       string  required  Russian POS label
ru        string  required  "ты; вы"  (length 1–45, median 15; '; '-separated senses)
example   string  OPTIONAL 3283/4058
exampleRu string  OPTIONAL 2859
exampleId number  OPTIONAL 2859   (Tatoeba sentence id)
author    string  OPTIONAL 2859   (Tatoeba user; CK 1592, CM 318, Hybrid 132…)
exampleRuId number OPTIONAL 2859
authorRu  string  OPTIONAL 2859
topic     string  OPTIONAL 168    (15 Russian topics, e.g. "Время и общение")
variants  string[] OPTIONAL 61    ("okay", "Mr", "mum", "Dr.")
```
- **Levels:** B1 1100, A1 1058, B2 1000, A2 900. There is no C1 or C2.
- **POS:** существительное 2348, прилагательное 805, глагол 491, наречие 228, предлог 49, местоимение 39, определитель 34, числительное 29, союз 18, модальный глагол 11, междометие 5, частица 1.
- **Example provenance:** 2859 Tatoeba (CC-BY, with ids and authors) and 424 hand-written.
- **Missing data:** 775 words (19%) have no `example`, although every one has 2–4 examples in the lexicon. 1199 have no `exampleRu` (B2 408, A1 322, B1 282, A2 187). No `ru` is missing.
- **Duplicates:** no duplicate ids. Case-insensitive `en` duplicates are only may/May and march/March, and both pairs are legitimately distinct. 39 example sentences are shared by more than one word.

Samples:
```
{"id":"A1:you","en":"you","level":"A1","pos":"местоимение","ru":"ты; вы","example":"Do you live here?"}
{"id":"A2:indicate","en":"indicate","level":"A2","pos":"глагол","ru":"указывать; свидетельствовать","example":"The results indicate that the training was effective.","topic":"Точность речи"}
{"id":"B2:carve","en":"carve","level":"B2","pos":"глагол","ru":"разрезать; резать","example":"Tom began to carve the turkey.","exampleRu":"Том начал разрезать индейку.","exampleId":3729769,"author":"CM","exampleRuId":3850159,"authorRu":"odexed"}
```

## 2. lexicon.js: `window.WORDROOM_LEXICON` (object map, 4355 keys, 3756 KB)

Keys are the 4058 word ids plus the 297 `pv-*` phrasal ids. Image entries are **not** in the lexicon; they embed their own `lexical`.
```
ipa          string[] required  1 variant 3674, 2 variants 681   ["ðə","ˈði"]
examples     {en, id?, author?, ru?, ruId?, authorRu?}[] required, 2–4 per entry (4 for 4317 entries); 17371 total
               id/author 16601 (Tatoeba); ru 15618; ruId 15271; 1753 examples have no ru
forms        [label,value][] OPTIONAL 2112. Labels: Базовая / Past simple / Past participle / -ing / He / she / it (792 verbs),
               Сравнительная/Превосходная (184), Множественное число (1136)
synonyms     string[] OPTIONAL 3692 (11745 total; per entry: 0→663, 1→507, 2→531, 3→440, 4→2214)
antonyms     string[] OPTIONAL 891 (1053 total)
collocations string[] OPTIONAL 2708 (7463)
family       string[] OPTIONAL 2127 (3255)
confusing    string   OPTIONAL 102  (Russian note, e.g. "go — движение от точки отсчёта, come — движение к ней.")
register     string[] OPTIONAL 60   (AmE 40, BrE 11, informal 6, formal 4, slang 1)
editorial    {en,pos,ru} OPTIONAL 13 — runtime OVERRIDE merged into the word by app.js rebuildCollection()
```
- There are **no English definitions, no stress field and no CEFR level** in the lexicon.
- The first example usually equals the vocab `example` (3273 of 4058 entries).
- 1248 example sentences repeat across entries.

Samples:
```
A1:love {"editorial":{"en":"love","pos":"глагол","ru":"любить"},"ipa":["ˈlʌv"],"forms":[["Базовая","love"],["Past simple","loved"],…],"synonyms":["adore","like"],"antonyms":["hate","dislike"],"family":["lover","loving","lovable"],"collocations":["love doing something","love each other","love your job"],"examples":[{"en":"I love this city."},{"en":"I think Tom and Mary are in love.","id":3860095,"author":"CK","ruId":3889067,"authorRu":"wir2ozz","ru":"Я думаю, Том и Мэри любят друг друга."},…]}
A2:rent {"ipa":["ˈɹɛnt"],"synonyms":["split","tear","rip","snag"],"family":["rental"],"collocations":["rack rent","ground rent","rent seeking","economic rent"],"examples":[{"en":"I want to rent a bigger apartment.","ru":"Я хочу снять квартиру побольше.","id":8133644,…}]}
pv-give-up {"ipa":["ˈɡɪv ˈʌp"],"forms":[["Базовая","give up"],["Past simple","gave up"],…],"synonyms":["quit","surrender"],"collocations":["give up smoking","give up hope",…],"antonyms":["persist","keep going"],"confusing":"give up — сдаться или бросить, give in — уступить давлению.","examples":[{"en":"The puzzle is hard, but I won't give up.","ru":"…"},…]}
```

**Coverage by level** (entries with synonyms / antonyms / collocations / family / forms):

| Level | Entries | Synonyms | Antonyms | Collocations | Family | Forms |
|---|---|---|---|---|---|---|
| A1 | 1058 | 837 | 207 | 806 | 448 | 515 |
| A2 | 900 | 777 | 234 | 646 | 476 | 383 |
| B1 | 1100 | 976 | 256 | 706 | 610 | 452 |
| B2 | 1000 | 848 | 160 | 528 | 523 | 465 |

## 3. phrasal.js: `window.WORDROOM_PHRASAL` (113 KB)

```
groups.particles: {"p:UP":["UP","Завершение, улучшение, увеличение, появление"], …12}   // [label, ru description]
groups.verbs:     {"v:COME":["COME",""], …22}                                          // description always ""
entries[] (297): id, en, ru, pos("фразовый глагол"), groups[2] (always one p:* plus one v:*), example, exampleRu,
                 sentenceHint (ru), sentenceAnswer, sentenceParts? (5 entries; cloze fragments)
```
- Every field is complete, and there are no duplicates.
- Entries have **no level**.
- The busiest groups are v:OTHER 90, p:OUT 42, p:UP 40 and p:OTHER 38.

Samples:
```
{"id":"pv-give-up","en":"give up","ru":"сдаваться; бросить (привычку, занятие)","pos":"фразовый глагол","groups":["p:UP","v:GIVE"],"example":"She wants to give up smoking.","exampleRu":"Она хочет бросить курить.","sentenceHint":"бросить привычку","sentenceAnswer":"give up"}
{"id":"pv-walk-out","en":"walk out","ru":"демонстративно уйти","pos":"фразовый глагол","groups":["p:OUT","v:OTHER"],"example":"Half the audience chose to walk out during the speech.","exampleRu":"Половина слушателей демонстративно ушла во время выступления.","sentenceHint":"демонстративно уйти","sentenceAnswer":"walk out"}
```

## 4. phrase-notes.js: `window.WORDROOM_PHRASE_NOTES` (118 KB)

All three maps are keyed by the phrasal **`en` text, not the id**.
```
grammar: {[en]: [separabilityNote, particleNote]}   297/297 (always 2 strings)
usage:   {[en]: string[] collocations}              297/297 (2 each; 1 entry has 3)
senses:  {[en]: [[ruSense, enExample, ruExample], …]}  52 keys (2–4 senses). 42 match phrasal entries;
         10 are bare verbs: go, decide, get, make, run, take, do, set, keep, hold
```
Samples:
```
grammar["bring back"] = ["Разделяемый. Дополнение можно поставить до или после частицы. Местоимение ставится перед ней.","BACK указывает на возвращение вещи или воспоминания."]
usage["work out"] = ["work out a solution","work out at the gym"]
senses["run down"] = [["разрядиться","The battery ran down overnight.","Аккумулятор разрядился за ночь."],["сбить","A cyclist was run down on that road.","На той дороге сбили велосипедиста."]]
```

## 5. image-materials.js: `window.WORDROOM_IMAGE_MATERIALS` (1661 KB)

```
decks[22]: {id:"photo:45", title, category, image:"photo_2026-11-22_22-01-45.jpg", groups:number[] (indexes into comparisons)}
           All 22 jpgs exist in docs/photos.
categories: {prepositions:"Предлоги", synonyms:"Синонимы и оттенки", …15}
entries[1771]: id, en, ru, pos, example, exampleRu, groups:string[] (photo:* ids; 1→1359 … 7→2), tags:string[] (category names),
   sources:string[] ("45", "05-32"), comparisons:number[],
   lexical:{ipa[] (required), examples[] (required; 4560 total; ru always present; id/author/ruId/authorRu on 2450;
            cloze? {parts[], answer, split?} on 91), synonyms? 504, antonyms? 260, collocations? 308, family? 336,
            forms? 582, confusing? 23, register? 5},
   studyNote? 95, structure? 26, particleNote? 26, practiceForms? 18, symbol? 27
comparisons[785]: {source:"45", kind:"synonyms"|"antonyms"|"differences", members:[image ids]}
corrections: {[sourceNo]: string[]}  15 keys (Russian correction notes about the source photos)
```
- **POS** is free-form: прилагательное 681, глагол 305, речевая связка 192, выражение 158, устойчивое выражение 100, существительное 93, фразовый глагол 93, идиома 44, слово / конструкция 41, название символа 27, and others.
- **Tags:** Синонимы и оттенки 913, Антонимы 254, Письменная речь 161, and others.
- Entries have **no level**.
- **Overlaps:**
  - 684 image headwords also exist in the vocabulary under a different id, so progress is tracked twice. In 255 of these the `ru` differs.
  - 83 image entries duplicate phrasal verbs.
  - 156 image entries are phrases of more than 3 words ("hit the nail on the head").

Samples:
```
{"id":"image:df864c0596aa1a43","en":"abandon","ru":"бросать; отказываться от","pos":"глагол","lexical":{"ipa":["əˈbændən"],"synonyms":["empty","desert","vacate","desolate"],"family":["abandonment"],"examples":[{"en":"Why did you abandon me?","id":2299504,"author":"Hybrid","ruId":3593138,"authorRu":"marafon","ru":"Почему ты меня бросил?"},…],"forms":[…]},"groups":["photo:45"],"tags":["Синонимы и оттенки"],"sources":["45"],"comparisons":[0],"example":"Why did you abandon me?","exampleRu":"Почему ты меня бросил?"}
{"id":"image:b109a53288ba6ef3","en":"especially","ru":"особенно","pos":"речевая связка","lexical":{"ipa":["əˈspɛʃli","əˈspɛʃəli"],"synonyms":["particularly","specially","peculiarly"],"examples":[{"en":"I enjoy reading, especially novels.","ru":"Я люблю читать, особенно романы."},…],"collocations":["especially careful","especially hot"]},"groups":["photo:05-30"],"tags":["Письменная речь"],"sources":["05-30"],"comparisons":[],"example":"I enjoy reading, especially novels.","exampleRu":"Я люблю читать, особенно романы."}
comparisons[0] = {"source":"45","kind":"synonyms","members":["image:df864c0596aa1a43","image:af193190b8d3cd14"]}
```

## 6. audio-manifest.js: `window.WORDROOM_AUDIO` (409 KB)

```
{version:1, voices:{heart:"Heart — мягкий, США", bella:"Bella — выразительный, США"},
 byId:{[itemId]: hash20}   6126 keys = 4058 words + 297 pv-* + 1771 image:*
 byText:{[normalizedEn]: hash20}  5357 keys
 sample: "313dae02ad4a893242d8"  (voice-preview clip; in neither map)}
```

**How it is resolved** (speech.js):
- The player uses `clip = byId[word.id] ?? byText[normalize(word.en)]`.
- `normalize` replaces ’‘ with ', trims, lowercases and collapses whitespace.
- The file played is `new Audio("audio/"+voice+"/"+clip+".mp3")` at `playbackRate = rate` (0.75–1.25).
- If the voice is not a neural one, there is no clip, or loading fails, it falls back to `speechSynthesis` (an en-* device voice, ranked by natural/neural/enhanced/google).

**byText:** this map holds normalized **headwords only**. Its keys trace to vocab en 3372, image en 1004, both 684, phrasal 214, and phrasal plus image 83. It exists so that custom words matching an existing headword still get audio.

**Coverage:**

| Set | Covered |
|---|---|
| Words | 4058/4058 (100%) |
| Phrasal | 297/297 |
| Image | 1771/1771 |
| Examples (vocab, lexicon, phrasal, image) | **0** |

Example sentences have no audio at all, so a listening mode for sentences currently means device TTS or new generation.

**Files:**
- `docs/audio/heart` and `docs/audio/bella` each hold exactly 5363 mp3s, and the two sets are identical. Sizes are 41.9 MB and 40.1 MB, roughly 6–9 KB per clip.
- Every referenced hash exists in both voices, with no orphan files. Spot checks: A1:you → e39dffe83877ee05d0b0, 6144 B, present in both voices; B2:carve → 3b1d7594ad2b35b74d35, present in both.
- 5357 hashes are shared between byId and byText.
- 5 image heteronyms have their own clips that differ from `byText`: increase, refuse, lead (/liːd/ vs vocab свинец /lɛd/), minute (/maɪˈnut/ крошечный) and content (/kənˈtɛnt/ довольный).
- Kokoro-LICENSE.txt and cmudict-LICENSE.txt sit alongside (the IPA comes from CMUdict).

## 7. home-index.js: `window.WORDROOM_HOME_INDEX` (176 KB)

This is a compact string-table index loaded **eagerly** by index.html and dashboard.html, which are identical pages. It lets the dashboard (home-progress.js and daily-plan.js) compute counts and the daily plan (known, due, fresh, favorite, difficult) without loading about 7.1 MB of study data.

That heavy data is lazy-loaded through `study-loader.js` → `WORDROOM_LOAD_STUDY()`, in this order: vocabulary, phrasal, lexicon, phrase-notes, image-materials and audio-manifest, then speech.js, then app.js.
```
strings: string[91]   // interned: levels, topics, group ids, deck ids, category names; "" at index 19
rows: { words:[[id, levelStrIdx, groupStrIdx[], tagStrIdx[]] ×4058],
        phrasal:[… ×297], images:[… ×1771] }   // same order as the source arrays (verified 1:1)
scopes: { words:{"A1-A2":"A1–A2",B1,B2,all:"Все уровни",custom:"Мои слова"},
          phrasal:{all,custom,"p:UP":"UP",…,"v:OTHER":"Другие глаголы"},
          images:{all,custom,"category:Предлоги":…, "photo:28":"Предлоги и частицы", …} }
```
Decoded rows:
- `["A1:you",0,[],[]]` → `{level:"A1",groups:[],tags:[]}`. For words, tags are `topic` (168 words) and groups are always empty.
- `["pv-give-up",19,[20,21],[]]` → `{level:"",groups:["p:UP","v:GIVE"]}`
- `["image:af193190b8d3cd14",19,[54,56,57],[55]]` → `{groups:["photo:45","photo:49","photo:19"],tags:["Синонимы и оттенки"]}`

This file is derived data and must be regenerated whenever any dataset changes.

## 8. wordroom.csv (869 KB)

- Format: UTF-8 with BOM, `;` separator, RFC quoting, 11 columns. 4058 data rows plus a header.
- Header: `Уровень;Английский;Перевод;Часть речи;Пример;Перевод примера;Варианты написания;Источник примера;Автор;Источник перевода примера;Автор перевода`
- It is an exact mirror of vocabulary.js: same order, with 0 mismatches in ru or example.
  - "Варианты написания" holds `variants` joined by ", ".
  - The source columns hold Tatoeba URLs (`https://tatoeba.org/en/sentences/show/8960679`).
- It is an export or import artifact; nothing in the runtime reads it.

## 9. Data-quality problems

**Content (token match, case-insensitive)**

"Strong" words: kill*, murder*, gun, shoot, stab, suicide, corpse, bomb, rape, strangle, kidnap, hostage, torture, sex, naked, hanged, poisoned. "Broad" adds police/cop/prison/die/dead/hit/steal/war and similar, so it is noisy.

| Set | Strong violence | Broad violence | Alcohol/drugs/smoking (strong) | Broad | "Tom" | Mary |
|---|---|---|---|---|---|---|
| vocab.example (3283) | 25 | 115 | 20 | 34 | **505 (15.4%; all Tatoeba)** | 70 |
| lexicon examples (17371) | 98 | 599 | 111 | 194 | **3162 (18.2%)** | 459 |
| image examples (1771) | 6 | 29 | 2 | 4 | 152 | 13 |
| phrasal examples (297) | 0 | 4 | 1 ("give up smoking") | 1 | 0 | 0 |

- Name counts in lexicon examples: Tom 3162, Mary 459, Sami 48, John 18, Layla 17.
- Examples from the data: "Do you want to kill me?" (the vocab example for A1:kill), "Tom is going to shoot Mary.", "A cop was killed.", "I have a murder to solve.", "How did you get to be a cop?" (lexicon example for A1:you), "Did Tom offer you a beer?".
- 22 vocab headwords are themselves sensitive: A1:kill, A1:smoking, A2:gun, shoot, murder, killer, wine, beer, champagne, cigarette, B1:drunk, bomb, suicide, naked, murderer, alcohol, alcoholic, B2:rape, torture, whiskey, stab, strangle.

**Translations (`ru`)**
- These look like first senses from a machine dictionary, and many are archaic or the wrong sense. Only 13 are fixed, through `lexicon.editorial`. Before the fix, those 13 read: guy=шкот, watch=караул; бдеть, elevator=элеватор, polish=польский, biscuit=галета.
- A random sample of 45 A1/A2 words had about 12 with odd senses. Clear errors:

| Word | Current `ru` |
|---|---|
| A1:math | матика |
| A1:hamburger | гамбуржец; гамбуржанин |
| A2:communicate | причащаться |
| A1:plane | самолёт; струг |
| A2:east | восток; ост (tagged adj) |
| A2:speed | скорость; выдержка |
| A1:foreigner | иноземец |
| A2:toast | здравица |
| A2:lead | свинец; плюмбум |
| A1:game | дичь; игра |
| B1:reservation | сомнение; оставление |
| B1:poverty | нехватка |
| B2:grasp | усвоение; обучаемость |
| B2:zip | свист; живость |

**POS mislabels**
- 34 nouns have a verb infinitive as their first sense: work, start, run, pay, drink, dance, catch, finish, wash, ride, kick, paint, swim, mention, support, offer, rent, refuse, respect, implement and others.
- 10 adjectives have the same problem: afraid=бояться, close=закрыть, living=жить, asleep=спать, worth=стоить and others.

**Synonyms, antonyms and collocations**
- These look WordNet-derived and ignore word sense. Examples:
  - rent → split, tear, rip, snag
  - bomber → hero, sub, submarine, torpedo
  - gray → grizzly, hoar
  - billion → million, trillion
  - password → parole
  - vehicle → fomite
  - master → lord, captain
- Collocations are often technical: rent → rack rent, ground rent, rent seeking.
- Only 5063 of 10875 vocab synonyms (47%) are themselves vocab headwords.
- 99 entries have synonyms containing uppercase letters or underscores.
- 663 entries have no synonyms and 3464 have no antonyms.

**Gaps**
- No English definitions anywhere.
- No C1/C2 words.
- Phrasal and image entries have no level.
- Example sentences have no audio.
- 1753 lexicon examples have no `ru`.
- There is no service worker or web manifest in docs (grep found none), so the site has no offline support.

**Structural**
- The same headwords live in three collections with separate ids and progress (684 vocab/image overlaps, 83 phrasal/image overlaps).
- The phrase-notes maps are keyed by text, not id.
- The word id embeds the level.
- Payload sizes: lexicon 3.76 MB, image-materials 1.66 MB and vocabulary 1.04 MB, all uncompressed and loaded in full on the first study session.
