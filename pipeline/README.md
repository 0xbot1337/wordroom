# Wordroom 2 dictionary pipeline

Builds the English→Russian learner dictionary (A1–C2) in `web/public/data/` (contract: ARCHITECTURE.md §2)
and the server seed `pipeline/out/words.ndjson` (§2.9) from open sources only. Cambridge and Oxford content is
not used anywhere (the Oxford 3000/5000 list is read only as a level signal: headword + part of speech + level).

Node 26 is required. On this machine run `export PATH=/c/Users/PC/tools/node:$PATH`, and always call npm
through `node tools/npm-locked.mjs` from the repo root.

## Commands

| command | what it does | time |
|---|---|---|
| `node tools/npm-locked.mjs run build:legacy -w pipeline` | converts only the Wordroom 1 files in `pipeline/legacy/*.js` (4 058 words, A1–B2) | ~10 s |
| `node tools/npm-locked.mjs run download -w pipeline` | fetches the raw sources into `pipeline/cache/` (resumable, skips files that exist, copies files from `C:/Users/PC/tools/scratch/dictsrc` when present) | ~10 min on first run (kaikki English is 534 MB) |
| `node tools/npm-locked.mjs run extract -w pipeline` | one streaming pass over the English Wiktionary extract into `cache/derived/` (compact entries, headword list, capitalised words); `build` runs it automatically when the files are missing | several minutes |
| `node tools/npm-locked.mjs run build -w pipeline` | full build: download → extract → assemble → write data, seed, licences | 1.5–3.5 min when the cache is warm |
| `node tools/npm-locked.mjs run validate -w pipeline` | checks every §2 contract (exit code 1 on any violation) | a few seconds |
| `node tools/npm-locked.mjs run datamuse -w pipeline` | fetches Datamuse rel_jjb / rel_jja / rel_trg into `cache/datamuse/*.jsonl` (resumable, ≤ 8 req/s, ≤ 30 000 requests in total counted in `budget.json`, UA `wordroom-pipeline`); the build only reads this cache | ~40 min once |
| `node tools/npm-locked.mjs run lessons -w pipeline` | validates `content/**` and writes `web/public/data/lessons/*` (also part of `build`; invalid files are skipped with a warning) | seconds |
| `node tools/npm-locked.mjs run requests -w pipeline` | full build that also (re)writes `agent-data/requests/*.json` + `requests-index.json`; the plain build never rewrites them | 2–3 min |
| `node src/agent-check.js results/word-001.json` (in `pipeline/`) | checks an LLM result file against its request (JSON, kind, item count/order/keys, Cyrillic in ru, lengths); exit 1 on errors | |
| `node src/sample.js 10 7` (in `pipeline/`) | prints 10 random new words per level with senses, example and relations, for manual review. `--word a,b` shows given words, `--all` includes Wordroom words | |
| `node src/sample-compact.js 30 11` | one line per random new word (level, POS, lsrc, ru) | |
| `DEBUG_WORDS=w1,w2 node src/build.js` | logs the scored Russian candidates, case counts, synonym and family candidates for those words | |

## Files

- `src/build.js` — entry point (`--legacy-only` or full).
- `src/full.js` — the full build: headwords, levels, translations, senses, examples, relations, graph, placement.
- `src/download.js`, `src/sources.js` — raw source registry (URLs, cache names) and the attribution list used for
  `manifest.json` `sources` and `web/public/licenses/DATA-LICENSES.md`.
- `src/extract-en.js` — streaming pass over the 3.4 GB English Wiktionary JSONL (never written uncompressed).
- `src/lib/*` — loaders (legacy, lists, WordNet, wordfreq, Tatoeba, NGSL), IPA, graph layout, placement, output writer.
- `src/validate.js` — contract checks.
- `ids.lock.json` — stable ids: once a word has an id it keeps it on rebuilds (sorted, commit it).
- `overrides.json` — editorial corrections for new words only (`{lemma: {ru}}` or `{lemma: {drop: true}}`).
  Wordroom words are never overridden.
- `out/words.ndjson` — server seed; `out/build-stats.json` — counts, sizes, timings;
  `out/dropped.tsv` — candidates that were dropped and why; `out/review-list.tsv` — list words whose
  translation came from a weak path (worth an editor's look).
- `cache/` — raw downloads and derived files (gitignored).

## Wordroom 3 steps

All of them are tolerant of missing LLM results (missing answer → today's behaviour: fall back, skip or drop).

- **Fine levels** (`lib/fine.js`). Each list vote (Wordroom 1 weight 2, CEFR-J 1.5, Oxford 3000/5000 1.5, Octanove 1; LLM level
  estimate 0.7 for unlisted words only) puts the word at `2·g + 0.9` (g = group index 0…5), the weighted mean is `Lm`. A frequency score
  (wordfreq zipf blended with the Tatoeba lemma zipf and the NGSL rank) is mapped to the 0…12 scale by a monotone piecewise-linear map
  anchored at the median frequency of the words that the lists agree on for each group (anchors at least 0.2 apart). Listed words:
  `d = Lm + 0.5·(f − Lm)`, clamped to the span of the groups the lists name (lists that agree keep the word in their group, frequency
  only decides the «+»); unlisted words: `d = f` (NGSL core ≤ 7.9). Wordroom 1 words: `d` clamped into their group. `d` has one
  decimal, `fine = FINE[floor(d)]` (A1 = 0–1, A1+ = 1–2 …), `level` = group `floor(d/2)` (Wordroom 1: its own). Words on which sources
  disagree land on «+». The share of «+» per group is 38–66 %. Collocations and phrasal verbs: `d` = hardest component + a rarity surcharge.
  Debug dump: `out/fine-debug.jsonl`.
- **More words**: Oxford-only lemmas, everyday noun compounds (Wiktionary multiword nouns with Tatoeba count ≥ 10/15), frequent words stuck
  at C1/C2 because of the frequency thresholds are re-levelled by the Oxford/CEFR-J/NGSL votes; real lemmas dropped as «no Russian» get a
  `word` request (answers read from `agent-data/results`; `ru: null` = dropped). Ids stay stable through `ids.lock.json`.
- **Phrasal verbs** (`lib/phrasal.js`): English Wiktionary phrasal entries ranked by Tatoeba occurrences (lemmatised verb + particle, also
  separated: «turn it off»); the 297 existing entries are kept as they are; new ones need a `phrasal` answer.
- **Collocations** (`lib/colloc.js`): Tatoeba pattern mining (POS + lemma, count ≥ 3, logDice ≥ 6), Datamuse rel_jjb/rel_jja, Wiktionary
  multiword entries with Russian, and `colloc-gen` answers for A1–B2 heads; merged, junk filtered (bare «the end», sentences, function-word
  heads), ranked (≤ 14 per head), `c:<slug>` ids from `ids.lock.json` (`@colloc`). Candidates without Russian become `colloc` requests.
  Word details get `coll` (old `collocations` strings translated through `collocation-list` answers).
- **Relations** (`lib/relations.js`): WordNet + Datamuse rel_trg + collocations + syn/ant/family → `rel.json`.
- **forms / gloss** (`lib/forms.js`), **placement** (`lib/placement.js`: 45 items per fine level, 240 pseudo-words, colloc/phrasal lists).
- **Lessons** (`src/lessons.js`): see ARCHITECTURE.md §2.10.
- **LLM work lists** (`lib/agent.js`): kinds `word`, `colloc`, `colloc-gen`, `phrasal`, `collocation-list`, `example`; `out/build.log`
  prints the number of candidates per kind; stage-B workflow: workers fill `agent-data/results/<file>`, `agent-check`, then `build`.

## Sources

Wordroom 1 hand-made data (wins for its 4 058 words: level, ru, examples, relations); CEFR-J 1.5 (A1–B2) and
Octanove C1/C2 word lists; English Wiktionary, Russian Wiktionary and Simple English Wiktionary via kaikki.org
(Wiktextract, Ylonen 2022); Open English WordNet 2025; WikDict en-ru (DBnary); Tatoeba eng/rus sentence pairs
(with native-speaker preference from `user_languages`); wordfreq (English and Russian); FrequencyWords;
NGSL 31k with SFI; lemmatization-lists; Datamuse API (collocation and association pairs); the Oxford 3000/5000 level list (level signal only); CMUdict and Britfone (IPA). Licences and attribution text:
`web/public/licenses/DATA-LICENSES.md` (generated by the build).

## How the build works (short)

1. Headwords: Wordroom words ∪ CEFR-J ∪ Octanove ∪ Wiktionary lemmas with lemma zipf ≥ 2.5 that have a
   Russian translation and an English definition. Proper nouns, abbreviations, symbols, obsolete/archaic/rare-only
   entries, form-of entries and offensive words are excluded. Words whose frequency mostly comes from a
   capitalised homograph (names: Billy, York) are dropped or get a lower frequency estimate, using the case of
   mid-sentence occurrences in Tatoeba. Multiword entries only when listed or zipf ≥ 3.
2. Levels and `lsrc`: wordroom → cefrj → octanove → frequency thresholds (zipf 4.94 / 4.53 / 4.14 / 3.70 / 3.25),
   then the derived-word rule and the NGSL cap.
3. Russian: Wordroom ru as is; for new words candidates from Russian Wiktionary, English Wiktionary
   translations and WikDict are scored (source agreement, sense rank, part-of-speech shape of the Russian word,
   Russian frequency, share in Tatoeba translations). Stress marks are removed, at most 3 variants. A Russian
   phrase does not beat a one-word translation that is the first translation in a source; a second part of speech
   is added only when the lists give it or the two Russian words share a root. Words without a reliable
   translation are dropped unless they are list words.
4. Senses (Simple Wiktionary / Wiktionary / WordNet definitions), examples (Wordroom, then Russian Wiktionary
   pairs, then Tatoeba eng–rus with readability, native-author preference and a content filter; Tom/Mary
   sentences are de-prioritised), relations (syn ≤ 6, ant ≤ 4, family ≤ 8; family words must be transparent
   affix derivations), forms, IPA (uk/us), rank.
5. Graph: all entries; synonym/antonym/family/hypernym/related edges between dictionary words; clusters from the
   WordNet lexicographer file (Russian labels); ForceAtlas2 (Barnes–Hut) positions precomputed.
6. Placement test (§2.8) and ≥ 60 pseudo-words verified absent from every word list and Wiktionary headword.

## Current numbers (build 2026-12-08, after the data QA pass)

20 713 entries: A1 1 061, A2 1 234, B1 2 381, B2 3 459, C1 3 356, C2 9 222.
lsrc: wordroom 4 058, cefrj 2 696, octanove 1 673, freq 12 286. Graph 20 713 nodes / ~52 400 edges.
Data 30.8 MB raw in 119 files (largest: images 1.7 MB, search 1.6 MB, graph 1.5 MB).

## Quality filters (data QA pass)

- Obscene words are dropped when a candidate Russian translation is obscene (`RU_MAT`) or the English word is on
  the extended `PROFANE` list; obscene Russian variants are also removed from sense translations and examples.
- Secondary senses that are vulgar/sexual/drug-related (taco "the vulva", raincoat "a condom") or slang without
  their own translation are not shown, unless the headword itself is about that topic.
- The first sense is moved to the main meaning only when the first WordNet sense and the first Simple Wiktionary
  sense agree on it (tooth-like cases, apple, rage); the main translation moves with it.
- Definitions: wiki markup stripped; cut at a clause boundary or marked with "…", never ending in "of the" or an
  open parenthesis; long Wiktionary glosses fall back to the WordNet definition; Simple Wiktionary "plural form
  of" glosses skipped; Wordroom words without a usable sense get one from Simple Wiktionary, WordNet or the raw
  gloss (months, has, TV, elsewhere).
- Examples: WordNet usage sentences (clauses that contain the word) are the last English-only fallback
  (`src: "wordnet"`); Wiktionary phrases shorter than 3 words are not used.
- Relations: a synonym/antonym that is not a dictionary entry must be a current English word in both Wiktionary
  and WordNet ("und", "baxter" are gone); no 1–2 letter relations ("un").
- IPA: multiword entries and -ly, -ness, un- and closed-compound words are composed from CMUdict/Britfone;
  stress before s + stop + liquid onsets fixed (ˈstɹæŋɡlɚ, not sˈtɹæŋɡlɚ).


## Merging LLM results (stage B)
1. Put each worker file in `agent-data/results/` under the request name; run `node src/agent-check.js results/<file>` (exit 1 = fix or redo).
2. `npm run build -w pipeline` (never `requests`, it rewrites the request files), then `npm run validate -w pipeline` and `npm run lessons -w pipeline`.
3. Size knobs in `lib/colloc.js`: `caps.collocPerHead` (7) and `caps.collocRows` (8000) keep colloc.json under the 3 MB validate limit; relation filters are in `lib/relations.js` (`FUNC`). A collocation example from Tatoeba is used only if it contains every content word of the collocation (`exHas`).
4. Wordroom 1 words keep their legacy Russian verbatim (validate pins it); editorial fixes for other words go to `overrides.json`.
