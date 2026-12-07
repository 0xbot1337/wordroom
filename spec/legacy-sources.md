# Open-licensed sources for an EN→RU learner dictionary (15–40k lemmas, A1–C2)

All URLs below were checked with curl on 2026-12-07 (HEAD requests, range requests or small downloads). No project files were modified. Scratch work, scripts and small samples are in `C:/Users/PC/tools/scratch/dictsrc/` (70 MB).

**Context from the project (read-only check).** `docs/wordroom.csv` has 4,058 rows (A1 1,058 / A2 900 / B1 1,100 / B2 1,000). Every row is in CEFR-J, and 3,895 have the same level, so the current site is a CEFR-J subset with no C1/C2. `docs/lexicon.js` already stores Tatoeba ids/authors and CMUdict IPA.

## 1. Verdict per source

| # | Source | Use for | License | Size |
|---|---|---|---|---|
| A | kaikki.org English-edition Wiktionary, English words | senses, EN definitions, IPA UK/US, examples, sense-level syn/ant, RU translation tables, forms, derived/related, etymology affixes | CC BY-SA 4.0 + GFDL (Wiktionary) | 534 MB gz / 3.43 GB raw |
| B | kaikki.org **Russian-edition** Wiktionary, English entries | **Russian glosses per sense** and **EN examples with RU translation** | CC BY-SA 4.0 + GFDL | **9.6 MB gz** |
| C | Open English WordNet 2025 (JSON) | short clean definitions, synset examples, synonyms (synset members), precise antonyms, derivation (word family), hypernyms, topic clusters (lexfiles), GB/US IPA | CC BY 4.0 + Princeton WordNet license | 10 MB zip |
| D | CEFR-J 1.5 (A1–B2) + Octanove C1/C2 | gold CEFR levels | CEFR-J: free incl. commercial, citation required; Octanove: CC BY-SA 4.0 | 233 KB + 46 KB |
| E | Tatoeba eng/rus + links | bilingual example sentences | CC BY 2.0 FR (part CC0) | about 65 MB |
| F | WikDict en-ru (DBnary) | pre-merged, ranked RU translations (fallback and ranking) | CC BY-SA | 21.8 MB sqlite |
| G | Simple English Wiktionary (kaikki) | learner-friendly full-sentence definitions and simple examples | CC BY-SA | 4.7 MB gz |
| H | wordfreq `large_en` / `large_ru` | zipf frequency (EN banding; RU used to rank translations) | data CC BY-SA 4.0, code Apache-2.0 | 1.5 MB / 4.5 MB |
| I | NGSL 1.2 + **31k lemma SFI list** | lemma-level frequency, core-list flags (NGSL/NAWL) | CC BY-SA 4.0 | 3.6 MB xlsx |
| J | hermitdave FrequencyWords en/ru 50k | spoken (subtitle) frequency, optional | content CC BY-SA 4.0, code MIT | 623 KB / 999 KB |
| K | michmech lemmatization-lists (en) | form→lemma fallback | ODbL 1.0 | 808 KB |
| L | Britfone (UK IPA), CMUdict (US, already used) | IPA fallbacks | MIT / BSD-style | 433 KB / 3.6 MB |

## 2. Source details (URL, size, format, fields, real sample)

### A. kaikki English Wiktionary (wiktextract); extracted 2026-10-30 from the 2026-10-01 dump

**URLs and sizes**
- English words only, post-processed:
  - `https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl.gz`: **534,186,395 B**. This file exists but is not linked from the page.
  - Uncompressed `.jsonl`: 3,431,211,190 B.
  - The page marks this file "DEPRECATED, will be removed in the near future", so pin a copy.
- Fallback: `https://kaikki.org/dictionary/raw-wiktextract-data.jsonl.gz` (3,082,476,978 B, all languages; filter `lang_code=="en"`). Partial decompression confirmed it has the same schema.
- By-POS files: `https://kaikki.org/dictionary/English/pos-{noun|verb|adj|adv|prep|pron|conj|det|intj|phrase|prep_phrase|num}/kaikki.org-dictionary-English-by-pos-{pos}.jsonl[.gz]`. Gz sizes: noun 298.5 MB, verb 68.8 MB, adj 82.7 MB, adv 12.9 MB, prep 1.0 MB, pron 0.95 MB, conj 0.5 MB, det 0.46 MB, intj 2.9 MB, phrase 2.8 MB, prep_phrase 1.6 MB, num 0.75 MB. Together this is about 470 MB, so splitting by POS barely saves anything.
- Per-word files: `https://kaikki.org/dictionary/English/meaning/{c1}/{c1c2}/{word}.jsonl` (for example `meaning/h/ha/happy.jsonl`, 126 KB). These worked for all 120 test words and are good for spot checks and incremental updates, not for bulk.

**Format:** JSONL, one object per word+POS+etymology.

**Field paths**
- `word`, `pos`, `lang_code=="en"`
- `senses[].glosses[]`: for nested senses this is `[parent, child]`, so use the last element. Also `senses[].raw_glosses` and `senses[].tags` (e.g. archaic, obsolete, slang, transitive).
- Inflected forms are entries whose senses have `senses[].form_of[].word` / `alt_of`. These map a form to its lemma and must not become headwords.
- `senses[].examples[].text`, `.type` (`"example"` = short usage example, `"quotation"` = literary citation, often archaic), `.bold_text_offsets` (headword highlight), `.ref`
- `senses[].synonyms[].word`, `senses[].antonyms[].word`: sense-level and good quality.
- Top-level `synonyms[]` / `antonyms[]` often carry `source:"Thesaurus:x"` and are noisy (for "happy": berserk, blissed out).
- `sounds[].ipa` with `sounds[].tags` (`Received-Pronunciation` = UK, `General-American` = US); audio in `sounds[].mp3_url` / `ogg_url` (Wikimedia Commons, license per file).
- `translations[]` filtered on `lang_code=="ru"`:
  - `.word` carries stress marks (U+0301).
  - `.sense` is the gloss of the translation table. There is **no sense index**, so it has to be fuzzy-matched to `senses[]`.
  - `.tags` (imperfective/perfective, gender), `.roman`
- `forms[].form` and `.tags` (plural, past, comparative…)
- `derived[].word`, `related[].word`, `hypernyms`, `hyponyms`, `etymology_templates[]` (`suffix`/`prefix`/`af` give the base word for word families), `hyphenations`

**Sample (real lines, trimmed)**
```
{"word":"happy","pos":"adj","sounds":[{"ipa":"/ˈhæpi/","tags":["Australia","General-American","Received-Pronunciation"]}],"senses":[{"glosses":["Having a feeling arising from a consciousness of well-being or of enjoyment; …"],"examples":[{"text":"Music makes me feel happy.","type":"example"}],"synonyms":[{"word":"cheerful"},{"word":"content"}],"antonyms":[{"word":"blue"},{"word":"depressed"}]}],"translations":[{"lang_code":"ru","sense":"contented, joyous","roman":"sčastlívyj","word":"счастли́вый"},{"lang_code":"ru","sense":"contented, joyous","word":"ра́достный"}],"forms":[{"form":"happier","tags":["comparative"]}]}
{"word":"abandon","pos":"verb", … "translations":[{"lang_code":"ru","sense":"to give up control of, surrender","tags":["imperfective"],"word":"отка́зываться"}, …]}
{"word":"happier","pos":"adj","sounds":[{"ipa":"/ˈhæpi.ə/"}],"senses":[{"glosses":["comparative form of happy: more happy"],"tags":["comparative","form-of"],"form_of":[{"word":"happy"}]}]}
```

**Attribution:** "Wiktionary contributors, CC BY-SA 4.0", plus a link to kaikki.org and a citation of Ylonen, *Wiktextract*, LREC 2022.

### B. kaikki **Russian-edition** Wiktionary, English entries ("Английский"); extracted 2026-11-02 from the 2026-11-01 dump

**URLs and sizes**
- `https://kaikki.org/ruwiktionary/%D0%90%D0%BD%D0%B3%D0%BB%D0%B8%D0%B9%D1%81%D0%BA%D0%B8%D0%B9/kaikki.org-dictionary-%D0%90%D0%BD%D0%B3%D0%BB%D0%B8%D0%B9%D1%81%D0%BA%D0%B8%D0%B9.jsonl.gz`: **9,641,425 B** (uncompressed `.jsonl` 87,009,307 B). This file is also marked DEPRECATED.
- Fallback: `https://kaikki.org/dictionary/downloads/ru/ru-extract.jsonl.gz` (308,932,274 B; filter `lang_code=="en"`).

**Measured on the full download**
- 72,487 entries; **58,085 distinct lemmas with Russian glosses**.
- 18,306 entries with examples; **17,374 entries have EN examples with a RU translation** (22,458 translated examples).
- 6,963 entries with synonyms, 1,485 with antonyms, 14,980 with IPA.
- By POS: noun 51k, adj 8.9k, verb 5.4k, phrase 4.2k, adv 1.8k.

**Field paths**
- `word`, `pos`
- `senses[].glosses[0]`: a Russian gloss string, comma-separated equivalents ordered most-common first, sometimes with labels such as "матем." or "разг.".
- `senses[].id`
- `senses[].examples[].text` (EN), `.translation` (RU), `.bold_text_offsets`
- `sounds[].ipa`: uses `[ ]` brackets, not `/ /`.
- `synonyms[].word` + `.sense_index`, `antonyms[]`, `related[]`, `derived[]`

**Sample (real, trimmed)**
```
{"word":"abandon","pos":"verb","sounds":[{"ipa":"[əˈbændən]","mp3_url":"…En-us-abandon.ogg.mp3"}],"senses":[{"glosses":["покидать, оставлять, уезжать (навсегда)"],"examples":[{"text":"Many baby girls have been abandoned on the streets of Beijing everyday.","translation":"Многих новорождённых девочек оставляют на улицах Пекина каждый день."}]},{"glosses":["сдавать"]}]}
{"word":"happy","pos":"adj","sounds":[{"ipa":"[ˈhæpi]"}],"antonyms":[{"word":"sad","sense_index":1}],"derived":[{"word":"happy path"}],"senses":[{"glosses":["счастливый"]},{"glosses":["удачный"]}]}
{"word":"book","pos":"noun","senses":[{"glosses":["книга, том"],"examples":[{"text":"This book is indispensable to anyone interested in space exploration.","translation":"Эта книга незаменима для тех, кто интересуется освоением космоса."}]}]}
```

### C. Open English WordNet 2025 edition (released 2025-12-31; 930★)

**URLs and sizes**
- `https://github.com/globalwordnet/english-wordnet/releases/download/2025-edition/english-wordnet-2025-json.zip`: **9,986,555 B**. Mirror: `https://en-word.net/static/english-wordnet-2025-json.zip`.
- Also available: `english-wordnet-2025.xml.gz` (WN-LMF, 11.4 MB) and `-2025.ttl.gz` (17.8 MB).
- Use the non-"plus" edition. The "plus" edition adds proper nouns from Open English Namenet.

**Format:** a zip of 73 JSON files.
- `entries-{0,a..z}.json` = `{lemma: {pos(n|v|a|s|r): {form[], pronunciation[{value, variety: "GB"|"US"}], sense[{id: sensekey, synset, antonym[sensekey], derivation[sensekey], pertainym[], also[], …}]}}}`
- Synsets are in `{noun|verb|adj|adv}.{lexfile}.json` = `{synsetId: {definition[], example[], members[], partOfSpeech, ili, hypernym[], similar[], …}}`.
- The lexfile in the filename (`noun.food`, `verb.motion`; 45 in total) works as a topic cluster or graph colour.
- Sense order within an entry follows WordNet sense numbering (frequency-ordered), which is a useful sense-ranking signal.

**Measured**
- 128,009 lemmas (75,096 single-word); 107,519 synsets, 34,095 of them with examples.
- 27,940 lemmas with IPA; 6,627 with antonyms; 27,315 with derivation links (49,552 derivation relations).

**Sample (real)**
```
"happy":{"a":{"form":["happier","happiest"],"pronunciation":[{"value":"ˈhæpiː","variety":"GB"},{"value":"ˈhæpi","variety":"US"}],"sense":[{"antonym":["unhappy%3:00:00::"],"derivation":["happiness%1:26:00::","happiness%1:12:00::"],"id":"happy%3:00:00::","synset":"01151786-a"}, …]}}
"01151786-a":{"definition":["enjoying or showing or marked by joy or pleasure"],"example":["a happy smile","spent many happy days on the beach","a happy marriage"],"members":["happy"],"partOfSpeech":"a","ili":"i6282","similar":["01152267-s", …]}
```

**Attribution:** cite both Princeton WordNet and the Open English WordNet team. CC BY has no share-alike requirement.

### D. CEFR-J 1.5 and Octanove C1/C2 (`github.com/openlanguageprofiles/olp-en-cefrj`, 235★, last pushed 2020)

**URLs and contents**
- `https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/master/cefrj-vocabulary-profile-1.5.csv` (233,214 B)
  - Columns: `headword,pos,CEFR,CoreInventory 1,CoreInventory 2,Threshold`
  - 7,799 rows / 6,863 headwords: A1 1,164, A2 1,411, B1 2,446, B2 2,778.
  - Headwords can hold `/`-separated variants, e.g. `a.m./A.M./am/AM`.
- `https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/master/octanove-vocabulary-profile-c1c2-1.0.csv` (46,462 B)
  - Columns: `headword,pos,CEFR,notes`
  - 2,136 rows / 1,955 headwords: C1 1,111, C2 1,025.
  - Includes many derived words such as sarcastically, blankness, tautly.

**Samples**
- CEFR-J: `a,determiner,A1,,,` / `abandon,verb,B1,,,` / `phone,verb,A1,,,`
- Octanove: `exterior,noun,C1,` / `cloak,noun,C1,` / `timid,adjective,C1,`

**License**
- CEFR-J: "research and commercial purposes with no charge, provided that you cite"; © Tono Laboratory, TUFS. Cite "The CEFR-J Wordlist Version 1.5. Compiled by Yukio Tono, TUFS".
- Octanove: CC BY-SA 4.0 (Octanove Labs).

### E. Tatoeba (downloads.tatoeba.org)

**URLs and sizes**
- `https://downloads.tatoeba.org/exports/per_language/eng/eng_sentences_detailed.tsv.bz2`: 35,032,607 B. Columns: id, lang, text, username, added, modified. A plain `eng_sentences.tsv.bz2` is 24,971,714 B.
- `https://downloads.tatoeba.org/exports/per_language/rus/rus_sentences_detailed.tsv.bz2`: 23,823,350 B (plain version 15,722,756 B).
- `https://downloads.tatoeba.org/exports/per_language/eng/eng-rus_links.tsv.bz2`: 5,057,143 B. Columns: eng_id, rus_id. **841,292 links; 550,607 distinct English sentences have at least one Russian translation.**
- `https://downloads.tatoeba.org/exports/user_languages.tar.bz2`: 842,026 B. Self-rated skill per user and language; use it to prefer native-speaker authors.
- `https://downloads.tatoeba.org/exports/per_language/eng/eng_sentences_with_audio.tsv.bz2`: 4,092,344 B. Columns: sentence_id, audio_id, username, license, attribution_url.
  - Audio licenses vary. The large contributor CK uses **CC BY-NC-ND 3.0**, so do not ship Tatoeba audio; keep using TTS (Kokoro).
- Do not download the full multi-language dumps: links.tar.bz2 is 151 MB and sentences_detailed.tar.bz2 is 305 MB.

**Samples**
```
1276	eng	Let's try something.	CK	0000-00-00 00:00:00	2012-02-05 11:38:18
5409	rus	Давайте что-нибудь попробуем!	zmoo	\N	2010-03-30 04:14:04
1276	5409        (eng-rus_links)
```

**License:** the downloads page says "These files are released under CC BY 2.0 FR"; some sentences are CC0. Attribution per sentence: author plus a link to `https://tatoeba.org/sentences/show/{id}`. The project already stores id and author.

### F. WikDict en-ru (via DBnary; built 2026-11-25)

**URL:** `https://download.wikdict.com/dictionaries/sqlite/2/en-ru.sqlite3` (21,819,392 B). The reverse dictionary `ru-en.sqlite3` is 17.9 MB. Do not take `en.sqlite3` (739 MB).

**Tables**
- `translation(lexentry, sense_num, sense, written_rep, trans_list, score, is_good, importance)`: 130,867 rows, **96,772 distinct English headwords**. `trans_list` is separated by `|`.
- `simple_translation(written_rep, trans_list, max_score, rel_importance)`: 97,665 rows.

**Sample**
```
('set', None, 'to put something down', 'класть | положи́ть | поста́вить | ста́вить', 100.2, 1, 3.22)
('happy', None, 'fortunate, lucky', 'счастли́вый | уда́чный | счастливый', 110.0, 1, 0.0016)
('run', 'бег | бе́гать | течь | бежа́ть | побе́гать | побежа́ть', 130.0, 2.27)   (simple_translation)
```

**License:** CC BY-SA, credited to WikDict, DBnary and Wiktionary. It largely overlaps with the en-wikt translation tables but is pre-merged and scored, so use it for ranking and as a fallback.

### G. Simple English Wiktionary (kaikki)

**URL:** `https://kaikki.org/dictionary/downloads/simple/simple-extract.jsonl.gz` (4,726,754 B).

**Measured:** 62,247 entries / 53,893 words; 13,525 entries with examples. Fields are the same as in A: `senses[].glosses`, `senses[].examples[].text`.

**Sample**
```
{"word":"happy","pos":"adj","senses":[{"glosses":["When you feel happy, you feel good, usually because something nice has happened."],"examples":[{"text":"He was happy."}]}]}
{"word":"book","pos":"verb","senses":[{"glosses":["If you book something or someone, you reserve them for a certain time."],"examples":[{"text":"I want to book a hotel room for tomorrow night."}]}]}
```

**Coverage over the CEFR lists:** A1 99%, A2 97%, B1 95%, B2 89%, C1 73%, C2 54%. This makes it the best source of learner-friendly English definitions for A1–B2.

### H–L. Frequency, lemmatization, IPA

**H. wordfreq** (rspeer, 1,778★; data frozen at "sunset")
- URLs: `https://raw.githubusercontent.com/rspeer/wordfreq/master/wordfreq/data/large_en.msgpack.gz` (1,494,836 B) and `large_ru.msgpack.gz` (4,524,376 B).
- Format: msgpack laid out as `[header{'format':'cB'}, bucket0..799]`. Bucket *i* holds words with frequency 10^(−i/100), so zipf = 9 − i/100.
- I decoded it with a 20-line stdlib decoder (`scripts/mp.py`).
- 321,180 word forms; zipf ≥ 4: 7,223; ≥ 3.5: 15,145; ≥ 3: 29,269; ≥ 2.5: 53,572.
- Sample: bucket 127 `['the']`; bucket 400 (zipf 5.0) `['ass','beginning','california','campaign',…]`.
- License: data CC BY-SA 4.0.

**I. NGSL** (newgeneralservicelist.com; CC BY-SA 4.0, Browne, Culligan & Phillips)
- `https://www.newgeneralservicelist.com/s/NGSLwithSFI-31K.xlsx` (3,607,018 B): **31,240 lemmas**.
  - Columns: `Lemma, Wordlist (1-NGSL 2,809 | 3-NAWL 955 | 2-Sup 47), WL_SFI_Rank, SFI, U, D, F, RawFreq_Rank`
  - It parses with stdlib zipfile + xml (`scripts/xlsx.py`).
  - Sample: `the,1 - NGSL,1,87.85,60909.9,0.991,17014852,1` / `productivity,3 - NAWL,362,53.40,21.89,…`
- `…/s/NGSL_12_stats.csv` (62,566 B): `Lemma,SFI Rank,SFI,Adjusted Frequency per Million (U)`; sample `the,1,87.85,60910`.
- `…/s/NGSL_12_with_English_definitions.xlsx` (121 KB).
- NAWL: `…/s/NAWL_12_stats.csv`.

**J. FrequencyWords** (hermitdave, 1,605★; OpenSubtitles 2018)
- `https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/en/en_50k.txt` (622,749 B), format "word count", e.g. `you 28787591` / `i 27086011` / `the 22761659`.
- `…/2018/ru/ru_50k.txt` (998,861 B): `я 5081568` / `не 4334804` / `что 3552532`.
- `en_full.txt` is 20 MB.
- License: "CC-by-sa-4.0 for content".

**K. lemmatization-en** (ODbL 1.0)
- `https://raw.githubusercontent.com/michmech/lemmatization-lists/master/lemmatization-en.txt` (808,104 B), format "lemma\tform", e.g. `1	first`.

**L. IPA fallbacks**
- Britfone UK (MIT): `https://raw.githubusercontent.com/JoseLlarena/Britfone/master/britfone.main.3.0.1.csv` (433,285 B).
- CMUdict (already used): `https://raw.githubusercontent.com/cmusphinx/cmudict/master/cmudict.dict` (3.6 MB).

## 3. Measured coverage

**Field coverage on a sample of 20 random single words per level** (seed 7; drawn from CEFR-J/Octanove; 120 kaikki per-word files fetched):

| Lvl | en-wikt RU tr | ru-wikt gloss | WikDict | **any RU** | IPA (wikt) | audio | short usage ex (type=example) | EN+RU example (ru-wikt) | syn (wikt) | ant (wikt) | OEWN | OEWN IPA |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| A1 | 20 | 19 | 20 | **20** | 20 | 20 | 19 | 13 | 19 | 10 | 20 | 15 |
| A2 | 20 | 18 | 20 | **20** | 20 | 20 | 18 | 10 | 17 | 8 | 19 | 14 |
| B1 | 19 | 19 | 19 | **20** | 20 | 20 | 15 | 8 | 15 | 7 | 20 | 19 |
| B2 | 20 | 19 | 20 | **20** | 20 | 20 | 13 | 5 | 14 | 6 | 20 | 16 |
| C1 | 12 | 14 | 16 | **18** | 15 | 18 | 11 | 2 | 10 | 3 | 20 | 12 |
| C2 | 12 | 11 | 14 | **15** | 16 | 16 | 8 | 3 | 9 | 3 | 20 | 14 |

Every word with no Russian translation was a derived -ly/-ness form: blankness, tautly, nostalgically, spuriously, infernally, dubiously, arduously. These need a "derive from the base word" fallback.

**Coverage over the full lists**

| | A1 | A2 | B1 | B2 | C1 | C2 |
|---|---|---|---|---|---|---|
| any RU (union of A + B + F) | 99% | 99% | 99% | 97% | 90% | 88% |
| ru-wikt gloss | 96% | 92% | 89% | 84% | 70% | 64% |

## 4. Recommended pipeline (streaming, stdlib Python or Node; no big files kept uncompressed)

**Step 0. Downloads (about 650 MB in total):** A (534 MB gz) + B (9.6) + C (10) + F (21.8) + G (4.7) + D (0.3) + I (3.6) + H (6) + J (1.6) + K (0.8) + E (about 65). Stream `gzip`/`bz2` line by line; sqlite3, bz2 and zipfile all work in the embeddable Python. Streaming A should take about 10–20 minutes (estimate).

**Step 1. Headword universe**
- Union of:
  - every CEFR-J and Octanove headword (expand `/` variants);
  - en-wikt lemma entries (not `form_of`/`alt_of`, `pos != name`) with lemma-zipf ≥ 2.5 (see step 2).
- Exclude entries whose senses are all tagged obsolete/archaic/dialectal/rare, as well as abbreviations, symbols and capitalized proper nouns.
- Add phrasal verbs and idioms: multiword en-wikt verb/phrase entries that are in CEFR-J or have zipf ≥ about 3 in wordfreq. Estimate +2–4k.

**Step 2. Frequency**
- `zipf_lemma = log10(Σ 10^zipf(form))` over the lemma and all its forms. Forms come from en-wikt `forms[]`, OEWN `form[]` and lemmatization-en.
- Also store NGSL `SFI`, the `Wordlist` flag (NGSL core / NAWL academic) and the FrequencyWords subtitle rank (spoken frequency).

**Step 3. CEFR assignment, labelled honestly** (`level`, `level_source`)
1. A CEFR-J match on (headword, POS) gives `cefrj`. If the word has several POS, the word-level CEFR is the minimum.
2. Otherwise an Octanove match gives `octanove`. If a word is in both lists, CEFR-J wins.
3. Otherwise `freq`, displayed as "≈B2 (оценка по частоте)":
   - Calibrated on the lists, lemma-zipf medians were A1 5.16, A2 4.72, B1 4.34, B2 3.94, C1 3.47, C2 3.03.
   - Midpoint thresholds: **≥4.94 A1, ≥4.53 A2, ≥4.14 B1, ≥3.70 B2, ≥3.25 C1, ≥2.5 C2**; below 2.5 the word is excluded or marked "редкое".
   - Accuracy against the lists: 35% exact, **76% within ±1 level**. This is why the label is required.
   - Grid-tuned thresholds reach 40% exact but collapse A2 and C1, so don't use them.
4. Post-rules:
   - A derived word (OEWN `derivation`, or an en-wikt `etymology_templates` suffix/prefix base) gets `max(level(base), own level)`.
   - NGSL-core words without a list level are capped at B2.

**Step 4. Senses and English definitions**
- Use en-wikt senses as the backbone. Drop senses tagged obsolete, archaic or rare; mark slang/vulgar; show at most 3–5 per POS.
- Rank senses by:
  - the first OEWN sense whose definition overlaps the sense (OEWN order is frequency-based);
  - having a `type=="example"`;
  - original order.
- Displayed definition:
  - A1–B2: Simple-Wiktionary gloss when it matches the POS.
  - Otherwise the OEWN `definition[0]` of the matched synset.
  - Otherwise the en-wikt gloss with parentheticals trimmed to 160 characters or less.

**Step 5. Picking the Russian translation per sense**
- **Candidates:**
  - (a) en-wikt `translations[ru]`, grouped by `.sense`. Attach each group to the sense whose gloss has the highest token overlap (Jaccard on lemmatized content words) with `.sense`.
  - (b) ru-wikt `senses[].glosses[0]` for the same word+POS, split on `,`/`;`, with labels such as "разг." stripped and kept as tags.
  - (c) WikDict `trans_list`.
- **Normalize:** NFD, remove U+0301 for the match/search key, keep the stressed form for display; keep ё.
- **Score each candidate:**
  - +3 if it appears in ru-wikt gloss #1
  - +2 if it appears in any ru-wikt gloss
  - +1.5 if it is first in its en-wikt table
  - +1 if it is in WikDict
  - plus its Russian zipf (wordfreq `large_ru`)
- **Main translation:** the top 1–2 candidates. For verbs, show the imperfective/perfective pair from `tags` ("бросать / бросить").
- **Alternatives:** the next 2–3 candidates.
- **Word-level summary:** ru-wikt gloss #1, when present (these are curated for Russian speakers), otherwise the top-scored candidate.
- **Fallback for -ly/-ness and similar:** translate the base word and apply a rule (-ый/-ий → -о/-и; -ость), flagged `auto`, or drop the word.

**Step 6. Examples** (2–4 per word)
1. ru-wikt EN+RU pairs (about 22k, curated).
2. Tatoeba eng↔rus:
   - Match any form of the lemma.
   - Prefer sentences of 4–12 tokens whose other words have CEFR ≤ the target level (readability), by native-speaker authors (`user_languages`).
   - Spread them across senses.
   - Store `tatoeba_id`, author, `ru_id` and the RU author for attribution.
3. en-wikt `type=="example"`, OEWN synset `example[]`, Simple-wikt examples (EN only). Use quotations only as a last resort.

**Step 7. Relations, word family and the Obsidian-style graph**
- **Synonyms:** members of the matched OEWN synset, plus en-wikt sense-level synonyms. Keep thesaurus-sourced ones only if zipf ≥ 3.5. Keep only words that are in the dictionary; at most 6.
- **Antonyms:** OEWN `antonym` (sense-precise), plus en-wikt sense/top-level antonyms and ru-wikt `antonyms`; at most 4.
- **Family:** OEWN `derivation`/`pertainym`, en-wikt `derived`/`related` filtered to dictionary members, and etymology suffix templates (happiness ← happy + -ness).
- **Graph:**
  - Node = lemma, coloured by OEWN lexfile (45 clusters) or by CEFR.
  - Edges = syn / ant / family / hypernym (OEWN).
  - Estimate: about 25k nodes and 100–200k in-dictionary edges. Precompute the layout offline (ForceAtlas2) and render "known words" and neighbourhoods client-side.

**Step 8. IPA and audio**
- IPA priority: en-wikt `sounds` (UK = Received-Pronunciation, US = General-American) → OEWN pronunciation GB/US → Britfone (UK) / CMUdict (US).
- Audio: keep using Kokoro TTS. Wikimedia `mp3_url` is optional and needs per-file attribution.

**Step 9. Output size (estimates)**
- Words:
  - Measured: about **21k single-word lemmas** pass "lemma-zipf ≥ 2.5 + has RU + has OEWN definition" (14.7k at ≥ 3.0, 24.4k at ≥ 2.2).
  - Adding list words and 2–4k phrasal verbs/idioms gives **about 25–30k entries**.
  - CEFR-J/Octanove supply 9,935 labelled rows; the remainder is mostly frequency-estimated C1/C2.
- Data volumes (estimated): about 90k senses, about 150k RU translation rows, about 100k examples, about 150–250k relation rows.
- JSON: about 2–3 KB per entry, so 60–80 MB raw and about 12–18 MB brotli. For offline use, shard by level: the A1–B2 core (about 8k words) is about 3–5 MB compressed, and C1/C2 can be lazy-loaded.
- PostgreSQL with indexes: about 200–300 MB (estimate).

## 5. Licensing consequence

The merged word database adapts CC BY-SA works (Wiktionary, Octanove, NGSL, wordfreq, FrequencyWords, WikDict). It must therefore be published as **CC BY-SA 4.0**. The site and Telegram mini-app code can use any license.

The required attribution or sources page lists:
- Wiktionary contributors (via kaikki/wiktextract; cite Ylonen 2022)
- OEWN (CC BY 4.0) plus the Princeton WordNet license
- the CEFR-J citation (Tono, TUFS)
- Octanove Labs
- NGSL (Browne, Culligan, Phillips)
- wordfreq (R. Speer)
- FrequencyWords (H. Dave)
- WikDict/DBnary
- Tatoeba, per sentence (author + link)

## 6. Do not use, or use only with caution

- **Cambridge Dictionary / English Vocabulary Profile, Oxford 3000/5000 and their definitions** (©). This includes Kaggle "CEFR" datasets scraped from them.
- **ECDICT** (`skywind3000/ECDICT`, MIT label; `ecdict.csv` is 66,009,548 B): its translations are Chinese, and it embeds Collins/Oxford flags and COCA ranks of unclear provenance. Its `lemma.en.txt` is "free for research/educational purposes" only, so it is not open.
- **ipa-dict `en_UK`**: GPL-3.0-derived. (`en_US` is just CMUdict.)
- **Tatoeba audio**: many files are CC BY-NC-ND.
- **ConceptNet 5.7**: `conceptnet-assertions-5.7.0.csv.gz` is 497,963,447 B, mostly Wiktionary-derived and redundant.
- **Wikidata lexemes**: `latest-lexemes.json.gz` is 673,842,107 B, CC0, but EN→RU sense glosses are sparse. Possible later.
- **Moby thesaurus**: public domain, 24.8 MB, noisy.
- **Kelly lists**: frequency-derived and NC.
- **Words-CEFR-Dataset** (Maximax67, MIT, `word_cefr_minified.db` 20.5 MB): ML-estimated levels from CEFR-J plus Google n-grams. It is optional as a second opinion for the frequency bands, but still has to be labelled as estimated.

## 7. Scratch artifacts

- Scripts: `C:/Users/PC/tools/scratch/dictsrc/scripts/` (inspect_kaikki.py, inspect_ruw.py, oewn.py, oewn2.py, wikdict.py, mp.py for the wordfreq decoder, xlsx.py, xlsx2.py, coverage.py, cov_union.py, size_est.py, calib.py, bz2part.py, gzpart.py)
- Data samples:
  - `C:/Users/PC/tools/scratch/dictsrc/kaikki/ruwikt_en.jsonl.gz`
  - `C:/Users/PC/tools/scratch/dictsrc/kaikki/simple.jsonl.gz`
  - `C:/Users/PC/tools/scratch/dictsrc/kaikki/perword/*.jsonl` (120 words)
  - `C:/Users/PC/tools/scratch/dictsrc/oewn/oewn-json.zip`
  - `C:/Users/PC/tools/scratch/dictsrc/wikdict/en-ru.sqlite3`
  - `C:/Users/PC/tools/scratch/dictsrc/cefr/cefrj.csv`, `C:/Users/PC/tools/scratch/dictsrc/cefr/octanove.csv`
  - `C:/Users/PC/tools/scratch/dictsrc/freq/large_en.msgpack.gz`, `C:/Users/PC/tools/scratch/dictsrc/freq/en_50k.txt`
  - `C:/Users/PC/tools/scratch/dictsrc/misc/ngsl31k.xlsx`, `C:/Users/PC/tools/scratch/dictsrc/misc/lemmatization-en.txt`
  - `C:/Users/PC/tools/scratch/dictsrc/tatoeba/eng-rus_links.tsv.bz2`
- Sample list: `C:/Users/PC/tools/scratch/dictsrc/sample_words_lf.txt`