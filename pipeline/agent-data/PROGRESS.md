# D1 stage A — progress log

Contract: spec/v3-plan.md §1 (+ §1.7/§2 lessons). Do not edit web/src/** or content/**. Do not commit.
Env: `export PATH=/c/Users/PC/tools/node:$PATH`; npm only via `node tools/npm-locked.mjs …` from the repo root.

## Decisions
- Datamuse: fetched by `node pipeline/src/datamuse.js` (resumable, cache `pipeline/cache/datamuse/*.jsonl`,
  budget counter `budget.json`, ≤ 30 000 requests total, ≈7.7 req/s, UA "wordroom-pipeline"). The build never calls
  the API; it only reads the cache (missing cache = no Datamuse edges/collocations).
- Agent results are read from every `pipeline/agent-data/results/*.json` and indexed by kind + key (file names only
  matter for agent-check). Requests are written only by `build --write-requests` (or `npm run requests`), so a
  stage-B rebuild never rewrites the request files the workers used.
- Oxford 3000/5000 list: level signal only (headword + pos + level) via `src/lib/oxford.js`; nothing else read.

## Steps
- [x] 0. Read spec/code; reviewed previous attempt files (datamuse.js, oxford.js, tatoeba-corpus.js) — kept.
- [x] Datamuse fetch finished (18 539 / 30 000 requests, 0 errors).
- [x] 1. Fine levels (`src/lib/fine.js`)
- [x] 2. More words (Oxford lemmas, multiword nouns, re-level, noRu → `word` requests)
- [x] 3. Phrasal verbs (`src/lib/phrasal.js`)
- [x] 4. Collocations (`src/lib/colloc.js`), `coll` in details
- [x] 5. Relations (`src/lib/relations.js`)
- [x] 6. forms.json, gloss.json
- [x] 7. Placement (d/fine, 40 per fine band, 200 pseudo, colloc/phrasal items)
- [x] 8. Lessons (`src/lessons.js`, `npm run lessons -w pipeline`)
- [x] 9. Example translation requests
- [x] 10. validate.js, sources registry, ARCHITECTURE.md §2, README
- [x] 11. Request files + `src/agent-check.js`
- [x] 12. Full build + validate green

## Log
- 2026-12-11 run 1: Datamuse fetch resumed in background (log pipeline/out/datamuse.log).
- [x] 1. Fine levels: `lib/fine.js` wired into full.js (votes: Wordroom 1 ×2, CEFR-J, Oxford, Octanove; frequency map anchored at list medians with min gap 0.2; lists that agree keep their group). search.json gets fine,d; manifest counts.fine. Distribution after calibration: A1 1067 A2 1256 B1 2972 B2 3488 C1 4287 C2 8676 (+ share 38–66 %).
- [x] 2. More words: Oxford-only lemmas (+540 list words), noun compounds via full-Tatoeba counts (cf≥10/15), noRu → `word` requests (1831 candidates, answers read via results). TODO: report before/after, check quality of compounds.
- Code written (run 1, build in progress): lib/phrasal.js, lib/colloc.js, lib/relations.js, lib/forms.js, lib/v3.js (orchestrator, called from full.js step 'v3 data'), lessons.js, agent-check.js; content-check.js now exports checkContentFile. NOT yet verified by a full build: phrasal/colloc/relations/forms/gloss/lessons output, placement, validate.js, docs.
- Build 2 reached the 'write' step (v3 data ok: relations 2.5 MB, forms 36k, gloss 23.5k, coll for 2.5k words, colloc rows with ru only 2.8k before LLM answers). Fixed lessons dir creation; running `npm run requests -w pipeline` (= build --write-requests).
- 2026-12-11 run 2: Datamuse done. Added sources (Datamuse, Oxford level signal, LLM annotations) to the registry + DATA-LICENSES text; validate.js now checks every v3 contract (fine/d, colloc, rel, forms, gloss, coll, lessons, phrasal, placement colloc/phrasal/pseudo ≥200, lock sections); lessons.js no longer publishes practice files without a grammar lesson; colloc junk filter (bare «the end», sentences, function-word heads); ARCHITECTURE §2.10 and pipeline/README written. Full build + validate green with no results (178 request files). agent-check tested.
- Counts before → after (no LLM answers yet): total 20 713 → 21 746; A1 1 061→1 067, A2 1 234→1 249, B1 2 381→2 940, B2 3 459→3 457 (A1–B2 8 135 → 8 713); the 1 800 `word` requests (noRu candidates) add more once answered. Phrasal 297 (+900 requests), colloc 3 175 with Russian (+7 500 requests, 3 000 colloc-gen heads).
- Stage B: copy workers' outputs to agent-data/results/<same name>, run agent-check on each, then `build` (NOT `requests`, it rewrites requests); check A1–B2 counts, phrasal total (900–1200), colloc total (4 000–8 000), rel.json ≤ 3 MB.
- 2026-12-11 stage B: all 178 result files pass agent-check and are merged by `build` (not `requests`). Result: total 23 412; A1 1 067, A2 1 281, B1 3 116, B2 3 770, C1 5 063, C2 9 115 (A1-B2 9 234). Fine (base/+): A1 435/632, A2 597/684, B1 1 907/1 209, B2 2 125/1 645, C1 1 781/3 282, C2 3 940/5 175. Phrasal 1 117 (297 + 820 annotated, 80 rejected). colloc.json 8 000 rows (1.76 MB; capped by `caps.collocRows`=8000 and 7 per head in lib/colloc.js, ex sentence must contain the collocation). 6 675 example translations applied. rel.json 2.44 MB, 19k words. Lessons: 39 grammar, 39 practice, 14 speaking. validate: 1 600 612 checks OK. Data 51 MB in about 230 files.
- Known leftovers: wrong first Russian gloss in about 100 Wordroom 1 words (kid «козлёнок», team «артель», bottle «сноп», mid, fast...), kept verbatim because validate pins legacy ru; list in the stage-B report. Request files still list the candidates not yet answered (collocations, collocation-list 6 080, example 431, phrasal 717 new candidates).
