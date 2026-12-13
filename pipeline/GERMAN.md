# German vocabulary

Run from pipeline with Node 24. Put these downloads in the ignored cache directory.

| Local file | Source |
|---|---|
| cache/de.txt | https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/de/de_50k.txt |
| cache/deru.gz | https://kaikki.org/ruwiktionary/Немецкий/kaikki.org-dictionary-Немецкий.jsonl.gz |
| cache/deen.gz | https://kaikki.org/dictionary/German/kaikki.org-dictionary-German.jsonl.gz |
| cache/dede.gz | https://kaikki.org/dewiktionary/Deutsch/kaikki.org-dictionary-Deutsch.jsonl.gz |

Run `node src/german.mjs`, then `node src/de-pack.mjs`. Commit the six resulting JSON files in web/src/views/german/data. The web build bundles each level independently. Source extracts can change. Review differences before publishing.

The first script intersects three Wiktionary editions by case-sensitive headword and part of speech. This does not resolve polysemy. It filters inflected forms and selected usage labels, then ranks by subtitle frequency. The second script gives priority to the authored beginner material in src/de-core.txt. The six level bands are approximations for practice. They are not certified CEFR classifications.

German learner state uses de:<headword>:<part of speech>. Keep IDs stable across changes to levels and translations. The server must accept these sync keys before the new client is published. No SQL schema migration is required. See web/public/licenses/GERMAN.md for attribution.
