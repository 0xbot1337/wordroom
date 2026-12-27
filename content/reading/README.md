# Reading library

Graded texts of the page «Чтение». One JSON file holds a few texts of one level: `content/reading/<level>-<n>.json`
is an array. `node pipeline/src/reading.js check [file…]` validates, `… blind <file>` prints the questions without
the key for an independent solver, `… compare <file> <solved.json>` compares, without arguments it publishes.

```json
{
  "id": "a2-the-lost-umbrella",
  "level": "A2",
  "topic": "daily-life",
  "kind": "story",
  "title": "The lost umbrella",
  "about": "Мужчина ищет зонт и находит кое-что другое.",
  "paragraphs": ["…", "…"],
  "source": { "name": "NOAA, Ocean Exploration", "url": "https://…" },
  "questions": [
    { "id": "1", "q": "Why does …?", "choices": ["…", "…", "…"], "correct": 0, "explain": "…", "evidence": "exact words of the text" }
  ],
  "words": ["umbrella", "forget"]
}
```

- `id`: `<level in lower case>-<slug>`, unique, never changed after publishing (results are kept by it).
- `topic`: daily-life, people, travel, food, health, work, school, home, nature, science, technology, history, art, society, money.
- `kind`: story, article, letter, diary, dialogue, review, notice, essay. In a dialogue every paragraph is one line «Anna: …».
- Length in words: A1 90–160, A2 150–240, B1 250–360, B2 360–500, C1 480–680, C2 550–800.
- Questions: five for A1–A2, six for B1–B2, seven for C1–C2, three or four choices each. The page shuffles nothing:
  spread the right answer over all positions.
- `evidence`: the exact words of one paragraph that prove the answer (shown to the learner after the answer).
  `null` only when the right answer is «Not given».
- `explain`: Russian, one or two sentences: why the answer is right and what the trap was. No gendered forms, «ты».
- `words`: 8–12 useful headwords from the text that are in the dictionary, mostly of the level of the text.
- `source`: required when the text states real facts. Only public-domain pages (U.S. government) or facts that several
  open pages confirm. The text is always our own, nothing is copied.
- Vocabulary: the check counts the words above the level: at most 4 % of the running words for A1–A2, 6 % for B1–B2.
  Proper names do not count.
