// Source registry: where each raw file comes from, and the attribution shown in manifest.json
// ("sources") and web/public/licenses/DATA-LICENSES.md.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PIPELINE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
export const ROOT_DIR = join(PIPELINE_DIR, '..');
export const CACHE_DIR = join(PIPELINE_DIR, 'cache');
export const OUT_DIR = join(PIPELINE_DIR, 'out');
export const LEGACY_DIR = join(PIPELINE_DIR, 'legacy');
export const DATA_DIR = join(ROOT_DIR, 'web', 'public', 'data');
export const LICENSES_DIR = join(ROOT_DIR, 'web', 'public', 'licenses');

// Raw files. `scratch` = relative path in the research scratch folder (copied when present).
export const SOURCE_FILES = [
  { id: 'kaikki-en', file: 'kaikki-en.jsonl.gz', size: 534186395,
    url: 'https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl.gz' },
  { id: 'kaikki-ruwikt', file: 'kaikki-ruwikt-en.jsonl.gz', scratch: 'kaikki/ruwikt_en.jsonl.gz',
    url: 'https://kaikki.org/ruwiktionary/%D0%90%D0%BD%D0%B3%D0%BB%D0%B8%D0%B9%D1%81%D0%BA%D0%B8%D0%B9/kaikki.org-dictionary-%D0%90%D0%BD%D0%B3%D0%BB%D0%B8%D0%B9%D1%81%D0%BA%D0%B8%D0%B9.jsonl.gz' },
  { id: 'kaikki-simple', file: 'kaikki-simple.jsonl.gz', scratch: 'kaikki/simple.jsonl.gz',
    url: 'https://kaikki.org/dictionary/downloads/simple/simple-extract.jsonl.gz' },
  { id: 'oewn', file: 'oewn-2025-json.zip', scratch: 'oewn/oewn-json.zip',
    url: 'https://github.com/globalwordnet/english-wordnet/releases/download/2025-edition/english-wordnet-2025-json.zip' },
  { id: 'wikdict', file: 'wikdict-en-ru.sqlite3', scratch: 'wikdict/en-ru.sqlite3',
    url: 'https://download.wikdict.com/dictionaries/sqlite/2/en-ru.sqlite3' },
  { id: 'cefrj', file: 'cefrj-1.5.csv', scratch: 'cefr/cefrj.csv',
    url: 'https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/master/cefrj-vocabulary-profile-1.5.csv' },
  { id: 'octanove', file: 'octanove-c1c2-1.0.csv', scratch: 'cefr/octanove.csv',
    url: 'https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/master/octanove-vocabulary-profile-c1c2-1.0.csv' },
  { id: 'wordfreq-en', file: 'wordfreq-large_en.msgpack.gz', scratch: 'freq/large_en.msgpack.gz',
    url: 'https://raw.githubusercontent.com/rspeer/wordfreq/master/wordfreq/data/large_en.msgpack.gz' },
  { id: 'wordfreq-ru', file: 'wordfreq-large_ru.msgpack.gz',
    url: 'https://raw.githubusercontent.com/rspeer/wordfreq/master/wordfreq/data/large_ru.msgpack.gz' },
  { id: 'freqwords-en', file: 'freqwords-en_50k.txt', scratch: 'freq/en_50k.txt',
    url: 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/en/en_50k.txt' },
  { id: 'ngsl', file: 'ngsl-sfi-31k.xlsx', scratch: 'misc/ngsl31k.xlsx',
    url: 'https://www.newgeneralservicelist.com/s/NGSLwithSFI-31K.xlsx' },
  { id: 'lemmatization', file: 'lemmatization-en.txt', scratch: 'misc/lemmatization-en.txt',
    url: 'https://raw.githubusercontent.com/michmech/lemmatization-lists/master/lemmatization-en.txt' },
  { id: 'tatoeba-links', file: 'tatoeba-eng-rus_links.tsv.bz2', scratch: 'tatoeba/eng-rus_links.tsv.bz2',
    url: 'https://downloads.tatoeba.org/exports/per_language/eng/eng-rus_links.tsv.bz2' },
  { id: 'tatoeba-eng', file: 'tatoeba-eng_sentences_detailed.tsv.bz2',
    url: 'https://downloads.tatoeba.org/exports/per_language/eng/eng_sentences_detailed.tsv.bz2' },
  { id: 'tatoeba-rus', file: 'tatoeba-rus_sentences_detailed.tsv.bz2',
    url: 'https://downloads.tatoeba.org/exports/per_language/rus/rus_sentences_detailed.tsv.bz2' },
  { id: 'tatoeba-users', file: 'tatoeba-user_languages.tar.bz2',
    url: 'https://downloads.tatoeba.org/exports/user_languages.tar.bz2' },
  { id: 'britfone', file: 'britfone.main.3.0.1.csv',
    url: 'https://raw.githubusercontent.com/JoseLlarena/Britfone/master/britfone.main.3.0.1.csv' },
  { id: 'cmudict', file: 'cmudict.dict',
    url: 'https://raw.githubusercontent.com/cmusphinx/cmudict/master/cmudict.dict' },
];

export function cachePath(id) {
  const s = SOURCE_FILES.find((x) => x.id === id);
  if (!s) throw new Error('unknown source ' + id);
  return join(CACHE_DIR, s.file);
}

// Attribution list -> manifest.json "sources" and DATA-LICENSES.md.
export const SOURCES = [
  { id: 'wordroom', name: 'Wordroom (оригинальный словарь)', url: 'https://github.com/0xbot1337/wordroom',
    license: 'CC BY-SA 4.0', usedFor: 'уровни A1–B2, переводы, примеры, связи и материалы исходных 4 058 слов, фразовые глаголы, материалы с картинок',
    attribution: 'Hand-made Wordroom word lists (4 058 words, 297 phrasal verbs, 1 771 picture materials).' },
  { id: 'unimorph', name: 'UniMorph English', url: 'https://github.com/unimorph/eng',
    license: 'CC BY-SA 3.0', usedFor: 'формы слов исходного словаря Wordroom',
    attribution: 'UniMorph English inflection data, https://github.com/unimorph/eng (CC BY-SA 3.0); the word forms of the original Wordroom words were adapted from it.' },
  { id: 'wiktionary', name: 'Wiktionary (English edition) via kaikki.org / Wiktextract', url: 'https://kaikki.org/dictionary/English/',
    license: 'CC BY-SA 4.0 / GFDL', usedFor: 'значения, определения, транскрипция, формы, синонимы, антонимы, однокоренные слова, переводы на русский',
    attribution: 'Wiktionary contributors, https://en.wiktionary.org/ (CC BY-SA 4.0). Extracted with Wiktextract: Tatu Ylonen, "Wiktextract: Wiktionary as Machine-Readable Structured Data", Proceedings of LREC 2022, pp. 1317–1325. Data from https://kaikki.org/.' },
  { id: 'ruwiktionary', name: 'Викисловарь (русская версия) via kaikki.org', url: 'https://kaikki.org/ruwiktionary/',
    license: 'CC BY-SA 4.0 / GFDL', usedFor: 'русские переводы значений, примеры с переводом',
    attribution: 'Участники Викисловаря, https://ru.wiktionary.org/ (CC BY-SA 4.0). Extracted with Wiktextract (Ylonen 2022), https://kaikki.org/.' },
  { id: 'simplewiktionary', name: 'Simple English Wiktionary via kaikki.org', url: 'https://kaikki.org/dictionary/downloads/simple/',
    license: 'CC BY-SA 4.0 / GFDL', usedFor: 'простые английские определения',
    attribution: 'Simple English Wiktionary contributors, https://simple.wiktionary.org/ (CC BY-SA 4.0), via kaikki.org.' },
  { id: 'wordnet', name: 'Open English WordNet 2025', url: 'https://en-word.net/',
    license: 'CC BY 4.0', usedFor: 'определения, синонимы, антонимы, однокоренные слова, гиперонимы, тематические группы карты слов',
    attribution: 'John P. McCrae, Alexandre Rademaker, Francis Bond, Ewa Rudnicka, Christiane Fellbaum. "English WordNet 2019 – An Open-Source WordNet for English". Open English WordNet 2025 edition, https://github.com/globalwordnet/english-wordnet (CC BY 4.0). Based on Princeton WordNet 3.0: Princeton University "About WordNet." WordNet. Princeton University. 2010. WordNet 3.0 Copyright 2006 by Princeton University. All rights reserved (WordNet License).' },
  { id: 'cefrj', name: 'CEFR-J Wordlist 1.5', url: 'https://github.com/openlanguageprofiles/olp-en-cefrj',
    license: 'Free for research and commercial use with citation', usedFor: 'уровни A1–B2',
    attribution: 'The CEFR-J Wordlist Version 1.5. Compiled by Yukio Tono, Tokyo University of Foreign Studies. Retrieved from http://www.cefr-j.org/download.html (via openlanguageprofiles/olp-en-cefrj).' },
  { id: 'octanove', name: 'Octanove Vocabulary Profile C1/C2 1.0', url: 'https://github.com/openlanguageprofiles/olp-en-cefrj',
    license: 'CC BY-SA 4.0', usedFor: 'уровни C1–C2',
    attribution: 'Octanove Vocabulary Profile C1/C2 version 1.0, © Octanove Labs (CC BY-SA 4.0).' },
  { id: 'tatoeba', name: 'Tatoeba', url: 'https://tatoeba.org/',
    license: 'CC BY 2.0 FR', usedFor: 'примеры предложений с переводом (у каждого примера указаны номер и автор)',
    attribution: 'Tatoeba, https://tatoeba.org/ (CC BY 2.0 FR). Each example keeps its sentence id and author; the original is at https://tatoeba.org/sentences/show/<id>. The original Wordroom examples were picked from the Tatoeba eng-rus pairs published by ManyThings.org (https://www.manythings.org/anki/).' },
  { id: 'wikdict', name: 'WikDict en-ru (DBnary)', url: 'https://www.wikdict.com/',
    license: 'CC BY-SA 4.0', usedFor: 'ранжирование и запасные русские переводы',
    attribution: 'WikDict, https://www.wikdict.com/, built from DBnary (Gilles Sérasset, "DBnary: Wiktionary as a Lemon-based multilingual lexical resource in RDF", Semantic Web Journal, 2015) and Wiktionary (CC BY-SA).' },
  { id: 'wordfreq', name: 'wordfreq', url: 'https://github.com/rspeer/wordfreq',
    license: 'CC BY-SA 4.0 (data)', usedFor: 'частотность английских слов и русских переводов, оценка уровня',
    attribution: 'Robyn Speer. rspeer/wordfreq: v3.0 (2022). Zenodo. https://doi.org/10.5281/zenodo.7199437 (data CC BY-SA 4.0).' },
  { id: 'frequencywords', name: 'FrequencyWords (OpenSubtitles 2018)', url: 'https://github.com/hermitdave/FrequencyWords',
    license: 'CC BY-SA 4.0', usedFor: 'разговорная частотность',
    attribution: 'Hermit Dave, FrequencyWords, https://github.com/hermitdave/FrequencyWords (content CC BY-SA 4.0), derived from OpenSubtitles 2018.' },
  { id: 'ngsl', name: 'New General Service List 1.2 + SFI 31k', url: 'https://www.newgeneralservicelist.com/',
    license: 'CC BY-SA 4.0', usedFor: 'частотность лемм, отметка базовой лексики',
    attribution: 'Browne, C., Culligan, B., & Phillips, J. (2013). The New General Service List. http://www.newgeneralservicelist.org (CC BY-SA 4.0).' },
  { id: 'lemmatization', name: 'lemmatization-lists (English)', url: 'https://github.com/michmech/lemmatization-lists',
    license: 'ODbL 1.0', usedFor: 'сведение словоформ к леммам',
    attribution: 'Michal Měchura, lemmatization-lists, https://github.com/michmech/lemmatization-lists (Open Database License 1.0).' },
  { id: 'cmudict', name: 'CMU Pronouncing Dictionary', url: 'https://github.com/cmusphinx/cmudict',
    license: 'BSD-2-Clause', usedFor: 'американская транскрипция (запасной источник)',
    attribution: 'The Carnegie Mellon Pronouncing Dictionary, Copyright (C) 1993-2015 Carnegie Mellon University. See licenses/cmudict-LICENSE.txt.' },
  { id: 'britfone', name: 'Britfone', url: 'https://github.com/JoseLlarena/Britfone',
    license: 'MIT', usedFor: 'британская транскрипция (запасной источник)',
    attribution: 'Jose Llarena, Britfone, https://github.com/JoseLlarena/Britfone (MIT License).' },
  { id: 'kokoro', name: 'Kokoro-82M (голоса Heart и Bella)', url: 'https://huggingface.co/hexgrad/Kokoro-82M',
    license: 'Apache-2.0', usedFor: 'озвучка слов',
    attribution: 'Kokoro-82M by hexgrad, Apache License 2.0. See licenses/Kokoro-LICENSE.txt.' },
  { id: 'datamuse', name: 'Datamuse API', url: 'https://www.datamuse.com/api/',
    license: 'free use with attribution (≤ 100 000 requests per day)', usedFor: 'словосочетания (прилагательное + существительное) и ассоциации слов для карты',
    attribution: 'Datamuse API, https://www.datamuse.com/api/ (queried once, answers cached in pipeline/cache/datamuse/; only word pairs are used).' },
  { id: 'oxford-levels', name: 'Oxford 3000/5000 (список уровней, только как сигнал)', url: 'https://www.oxfordlearnersdictionaries.com/wordlists/oxford3000-5000',
    license: 'используется только сигнал «слово + часть речи + уровень»', usedFor: 'один из голосов при оценке уровня слова (точный уровень A1–C1 для слов списка)',
    attribution: 'Oxford 3000/5000 word list, © Oxford University Press: read only as a level signal (headword, part of speech, level). No definitions, audio links or other Oxford content is stored or shown.' },
  { id: 'agent', name: 'Русские переводы и аннотации, подготовленные с помощью LLM', url: 'https://creativecommons.org/licenses/by-sa/4.0/',
    license: 'CC BY-SA 4.0 (часть словаря)', usedFor: 'переводы новых слов, фразовых глаголов, словосочетаний и примеров; проверены автоматически (agent-check)',
    attribution: 'Translations and annotations written by a language model from the work lists in pipeline/agent-data/requests/ and committed in pipeline/agent-data/results/.' },
];
