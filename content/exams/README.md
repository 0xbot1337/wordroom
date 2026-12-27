# Exam content

`content/exams/<exam>/exam.json`, `topics/<id>.json`, `tests/<id>.json`. Check: `node pipeline/src/exams.js check [file…]`.
Publish to the site data without a full build: `node pipeline/src/exams.js`. The CT decks (.pptx) are generated from the same topic files.

## exam.json
```json
{ "id": "ct", "title": "ЦТ / ЦЭ", "subtitle": "…", "summary": "…", "minutes": 120,
  "facts": [["Заданий", "40"], ["Время", "120 минут"]],
  "structure": [{ "tasks": "A1–A4", "what": "Времена и формы глагола", "count": 4, "points": 1, "topic": "a1-a4" }],
  "topics": ["a1-a4"], "tests": ["test-1"],
  "note": "…", "sources": [{ "title": "…", "url": "https://…" }] }
```

## topics/<id>.json (file name = id, lower-case latin, digits, hyphens)
```json
{ "id": "a6", "exam": "ct", "tasks": "A6", "part": "A", "title": "…", "summary": "…",
  "grammar": ["21-determiners-pronouns"],
  "theory": [{ "id": "rule-1", "kind": "rule", "title": "…", "blocks": [] }],
  "sets": [{ "id": "set-1", "title": "Набор 1 · …", "instruction": "…", "passages": { "p1": { "title": "…", "text": "…" } }, "items": [] }] }
```
- `grammar`: ids of lessons in `content/grammar` (the site links to `#/grammar/<id>`).
- `theory[].kind`: `format | algorithm | rule | trap | example | cheatsheet`.
- `blocks` use the lesson block types (`pipeline/src/content-check.js`): `p {text}`, `list {items, ordered?}`, `table {head, rows}`,
  `compare {columns:[{title, items}]}`, `note {tone: info|warn|tip, title?, text}`, `examples {items:[{en, ru?, note?}]}`, `usage`, `forms`.
  Light markup in strings: `**bold**`, `*italic*`. Never HTML.
- A passage has `text` (paragraphs separated by `\n\n`) and/or `table {head, rows}`.

## Items
Common: `id` (unique in the file), `q`, `why` (Russian explanation of the answer, required), optional `passage` (key in `passages`),
`level` (`easy|medium|hard|top`), `hint`.
- `type: "choice"`: `options` (2–5 strings without the letter), `answer` (0-based index), optional `whyNot` (one string or null per option).
- `type: "write"`: `answers` (accepted answers, the main one first). Used for prepositions, gaps, the extra word, word formation, translation.
  The gap is `___`; a base word for word formation is `base: "HEALTH"`; `bank` on the set (list of words) is an optional word bank.
- `type: "error"`: `parts` (4–5 strings that joined with spaces give the sentence; the learner picks the wrong one), `answer` (0-based index),
  `fix` (the corrected part). `q` is the instruction or an empty string.
- `type: "order"` (build a sentence): `parts` (4–12 pieces in the RIGHT order, the site shuffles them), optional `extra` (pieces that
  do not belong), `start` / `end` (words or a sign shown ready before / after the gaps), `also` (other full orders that are right, as strings
  of the same pieces joined with spaces). `q` is the line it answers or the task.
- `type: "essay"`: `q` (the whole task), `minutes`, `words: [min, max]`, `model` (model answer inside these limits), `checks` (3–7 yes/no points
  in Russian the learner marks in their own text after seeing the model), `why` (what makes the model good). Paragraphs: `\n\n`.
- `type: "speak"`: `q` (task or cue card), `seconds` (time to answer), optional `prep` (seconds to prepare), `model`, `checks`, `why`.
- `say` (any type): English text the site reads aloud before the answer; it stays hidden until the answer is given. With `say`, `q` holds
  only what the test taker sees.
- `essay` and `speak` are marked by the learner, so they are never used in `tests`.

A listening passage has `audio`: `[{ "who": "Woman", "voice": "f", "text": "…" }]` (voice `f` or `m`, one entry per turn or paragraph). The site
reads it with device voices and shows the text only after the answers. `text` / `table` beside `audio` are visible (a form, notes, options).

### Diagrams, sources, answers of several levels
- A passage may have `chart` (one object or a list), drawn by the site:
  - `{ "kind": "line" | "bar" | "stacked", "title": "…", "unit": "%" or "million tonnes", "x": ["1990", "2000"], "series": [{ "name": "Car", "values": [40, 52] }], "max": 100 }`
    (`max` is optional; 1–6 series; at most 24 bars; numbers ≥ 0).
  - `{ "kind": "pie", "title": "…", "unit": "%", "pies": [{ "title": "1990", "slices": [{ "name": "Coal", "value": 38 }] }] }` (percent adds up to 100, the same names in every pie).
  - `{ "kind": "process", "title": "…", "cycle": false, "steps": [{ "name": "Harvesting", "text": "ripe olives are picked by hand" }] }` (4–12 steps).
  - `{ "kind": "map", "title": "…", "plans": [{ "title": "1990", "w": 100, "h": 70, "shapes": [{ "kind": "building", "x": 5, "y": 8, "w": 22, "h": 14, "name": "School" }] }] }`
    (`kind`: building, road, path, water, green, area; drawn in the order of the list; north is up; shapes stay inside w × h).
- `source: { "title": "World Bank, World Development Indicators", "url": "https://…", "licence": "CC BY 4.0" }` for texts and data taken from an open source; `more: [{ "title": "…", "url": "…" }]` for the other pages used. Link to a page people can read, not to an API.
- `essay` and `speak` may have `models: [{ "band": "5–5.5", "text": "…", "note": "…" }]`, 2–4 answers from the weakest to the strongest; `note` says in Russian what
  gives this band and what to improve. `model` is still required and equals the text of one of them. `useful: [{ "en": "…", "ru": "…" }]`: phrases of the topic.

## bank/<id>.json
Several authors of one topic write `bank/<topic>--1.json`, `bank/<topic>--2.json` (id = file name) with different set ids.

`{ "id": "a5", "exam": "ct", "sets": [{ "id": "exam-1-1", "exam": true, … }] }`: sets that look exactly like the exam (same as `sets` of a topic).
They are added to the topic when published. «Как на настоящем ЦТ» in the practice runs only them, and a random variant is put together from
them when `exam.json` has `"variant": { "minutes": 120, "scale": [[0, 0], [62, 100]] }` (counts and points come from `structure`).
The files are built by `node pipeline/src/exam-bank.js build` from drafts; the tool shuffles the options and refuses repeats.

## tests/<id>.json
```json
{ "id": "test-1", "exam": "ct", "title": "Вариант 1", "minutes": 120,
  "sections": [{ "title": "A1–A4", "topic": "a1-a4", "instruction": "…", "passages": {}, "items": [] }],
  "scale": [[0, 0], [62, 100]] }
```
Items also carry `no` (`"A1"`) and `points`. `scale` (optional) maps raw points to the test score; values between rows are interpolated.
