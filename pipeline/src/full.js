// Full open-source build (ARCHITECTURE.md §2, research plan in spec/legacy-sources.md §4).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { PIPELINE_DIR, OUT_DIR, SOURCES } from './sources.js';
import { downloadAll } from './download.js';
import { extractEn, EN_HEADWORDS, EN_CAPITALS } from './extract-en.js';
import { loadLegacy } from './lib/legacy.js';
import { legacyEntries, relationEdges } from './lib/legacy-entries.js';
import { layoutLevels, writeData, writeSeed } from './lib/output.js';
import { buildGraph } from './lib/graph.js';
import { buildPlacement, buildPlacementV3 } from './lib/placement.js';
import { loadWordfreq, phraseZipf } from './lib/wordfreq.js';
import { sourcePath, readLines, LEVELS, isSensitive, mentionsTomMary, stripStress, normKey, cleanMarkup } from './lib/util.js';
import { writeLicenses } from './lib/licenses.js';
import { loadCefrLists } from './lib/lists.js';
import { loadOewn, senseKeyLemma, LEXFILE_RU } from './lib/oewn.js';
import { loadNgsl } from './lib/ngsl.js';
import { loadCmudict, loadBritfone, cleanIpa, broadIpa } from './lib/ipa.js';
import { loadEnwikt, loadRuwikt, loadSimple, loadWikdict, loadLemmatization, senseOk } from './lib/sources-load.js';
import { ruGlossCandidates, normCand, ruKey, ruZipf, similarRu } from './lib/russian.js';
import { loadTatoebaPairs } from './lib/tatoeba.js';
import { legacyExtras, assignRanks } from './lib/common.js';
import { loadOxford, oxfordLevel } from './lib/oxford.js';
import { loadCorpus } from './lib/corpus.js';
import { loadResults, RequestList } from './lib/agent.js';
import { assignLevels, FINE_LEVELS } from './lib/fine.js';
import { buildV3 } from './lib/v3.js';
import { reviewLevels } from './lib/level-review.js';
import { applyEnrich } from './lib/enrich.js';
import { markSoundalikes } from './lib/sound-alikes.js';
import { formsOf, sortExamplesByPos } from './lib/example-pos.js';
import { applyHeadlines, finishSenses } from './lib/learner-senses.js';
import { sweepExamples, unsuitable } from './lib/suitable.js';
import { tidyEntries } from './lib/tidy.js';
import { forms as pilotForms } from '../../spec/calibration-en-material.mjs';
import { addSupplement } from './lib/supplement.js';
import { buildLessons } from './lessons.js';
import { buildExams } from './exams.js';
import { buildReading } from './reading.js';
import { loadPrepositions } from './prepositions.js';
import { buildExtraGloss, cleanRelated, termKey } from './lib/extra-gloss.js';

// per-kind caps of the LLM work lists (at most ~230 request files in total, A1–B2 first)
const REQUEST_CAPS = { word: 4000, colloc: 7500, 'collocation-list': 10000, example: 15000, 'colloc-gen': 3000, phrasal: 900 };
const LOCK_PATH = join(PIPELINE_DIR, 'ids.lock.json');
// Editorial corrections for new (non-Wordroom) words where every open source fails: {lemma: {ru?, pos?, drop?}}.
const OVERRIDES_PATH = join(PIPELINE_DIR, 'overrides.json');
const LV = (l) => LEVELS.indexOf(l);
const DEBUG = new Set((process.env.DEBUG_WORDS || '').split(',').filter(Boolean));
const PROFANE = /^(bitch|bitches|bitchy|ass|asshole|arse|arsehole|shit|shitty|bullshit|fuck|fucking|fucker|motherfucker|damn|damned|goddamn|crap|crappy|piss|pissed|dick|dickhead|cock|pussy|bastard|whore|slut|tits?|boobs?|cunt|wank\w*|twat|prick|bollocks|bugger|nigg\w*|fag\w*|retard\w*|homo|dyke|tranny|spic|chink|kike|wop|gook|hooker|porn\w*|horny|blowjob|dildo|jerk off|screw you|sod|cocksucker|slutty|butthurt|badass|jackass|dumbass|smartass|asshat|douchew*|skankw*|cum|jizz|shemale|spastic|spaz|gypsy|gyp|redneck|wetback|honky|bimbo)$/;
// Russian obscenities in a candidate translation (slutty -> «блядский», cocksucker -> «хуесос»)
const RU_MAT = /(^|[^а-яё])(бляд|блят|ху[йеёяи]|пизд|[её]б[аолнуы]|заеб|въеб|выеб|отъеб|сук[аи]н|мудак|мудил|залуп|гандон|пид[оа]р|шлюх|манд[аеуы](?![а-яё])|жоп)/i;
const RU_FUNC = new Set(['что', 'как', 'для', 'это', 'так', 'или', 'кто', 'чем', 'при', 'без', 'над', 'под', 'про', 'его', 'её', 'чей', 'чья', 'чьё', 'чего', 'кого', 'кому', 'себя', 'свой', 'своё']);
// A Russian infinitive (делать, смотреться) — but not a noun in -сть/-рть (радость, часть, смерть)
// or one of the few longer nouns in vowel + ть (кровать, печать).
const NOUNS_IN_TJ = new Set(['кровать', 'печать', 'благодать', 'ртуть', 'тетрадь', 'опрометь', 'исполать', 'ипостась']);
const looksLikeInfinitive = (w) => /ться$/.test(w) || (/[аяеиуыоюё]ть$/.test(w) && w.length > 5 && !NOUNS_IN_TJ.has(w));
const RU_SHORT_ADJ = new Set(['рад', 'должен', 'готов', 'жив', 'согласен', 'способен', 'виноват', 'нужен', 'болен', 'знаком', 'хаки', 'беж', 'горазд']);
const FREQ_THRESH = [[4.94, 'A1'], [4.53, 'A2'], [4.14, 'B1'], [3.70, 'B2'], [3.25, 'C1'], [2.5, 'C2']];
const PARTICLES = new Set(['up', 'down', 'out', 'off', 'in', 'on', 'away', 'back', 'over', 'through', 'about', 'around', 'along', 'across', 'by', 'forward', 'apart', 'ahead', 'aside', 'together', 'into', 'onto', 'after', 'for', 'with', 'at', 'from', 'to']);
const FUNC_POS = new Set(['pron', 'prep', 'conj', 'det', 'num', 'interj', 'particle', 'modal']);
// contract pos -> en-wikt pos groups to read
const POS_LOOKUP = {
  noun: ['noun'], verb: ['verb'], adj: ['adj'], adv: ['adv'], pron: ['pron', 'det'], prep: ['prep', 'adv'], conj: ['conj'],
  det: ['det', 'pron', 'adj'], num: ['num', 'noun'], interj: ['interj', 'phrase'], phrase: ['phrase', 'adv', 'prep', 'noun', 'adj', 'interj', 'verb'],
  phrasal: ['verb'], modal: ['verb'], particle: ['particle', 'prep', 'adv'],
};
const OEWN_POS = { noun: 'noun', verb: 'verb', adj: 'adj', adv: 'adv', phrasal: 'verb', modal: 'verb' };
const STOP = new Set('a an the of to in on at by for with from and or but as is are be been was were that this which who what it its into onto out up down off over about than then so such not no any some one ones someone something somebody person thing things used use way manner act state quality being having make makes made do does done very more most other another especially usually often etc e g i.e'.split(' '));
// "To be on the mend", "a happy smile": dictionary phrases rather than sentences
const isFragment = (t) => (/^[A-Z"“'‘¿¡]/.test(t.trim()) && /[.!?…"”']$/.test(t.trim()) && !/^To [a-z]/.test(t.trim()) ? 0 : 1);
const contentToks = (s) => (s.toLowerCase().match(/[a-z]+/g) || []).filter((t) => t.length > 2 && !STOP.has(t)).map((t) => t.slice(0, 5));
function overlap(a, b) {
  const A = new Set(contentToks(a)), B = new Set(contentToks(b));
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const x of A) if (B.has(x)) n++;
  return n / Math.sqrt(A.size * B.size);
}
// a definition cut at 160 chars must not end in "…powers of the" or "(see": cut at a clause boundary,
// otherwise at a word boundary without dangling function words, and mark the cut with "…"
const DANGLING = /\s+(the|a|an|of|to|and|or|by|with|for|in|on|at|as|from|than|that|which|who|whose|its|their|his|her|especially|usually|often|such|e\.?g\.?|i\.?e\.?|now|being|is|are|was|were|be)$/i;
const trimDef = (g) => {
  let d = cleanMarkup(g).replace(/\s*\((?:see|See|compare|Compare) [^)]*\)/g, '').replace(/\s*\([^)]*\)\s*/g, (m) => (m.length > 40 ? ' ' : m)).replace(/\s+/g, ' ').trim();
  if (d.length > 160) {
    const cut = d.slice(0, 159);
    const p = Math.max(cut.lastIndexOf(';'), cut.lastIndexOf('. '));
    const c = cut.lastIndexOf(', ');
    if (p > 50) d = cut.slice(0, p);
    else if (c > 70) d = cut.slice(0, c);
    else {
      d = cut.slice(0, cut.lastIndexOf(' '));
      const open = d.lastIndexOf('(');
      if (open > d.lastIndexOf(')')) d = d.slice(0, open);
      for (let i = 0; i < 4 && DANGLING.test(d); i++) d = d.replace(DANGLING, '');
      d = d.replace(/[,;:\s(]+$/, '') + '…';
    }
    const open = d.lastIndexOf('(');
    if (open > d.lastIndexOf(')')) d = d.slice(0, open).replace(/[,;:\s]+$/, '');
    d = d.replace(/[,;:\s]+$/, '');
  }
  return d.replace(/\.$/, '');
};
// sexual, drug and toilet senses: shown only when the headword itself is about that
const SENS_GLOSS = /\b(vulva|vagina|penis|phallus|testicles?|scrotum|genitals?|genitalia|buttocks|anus|anal|breasts?|nipples?|condoms?|sexual(ly)?|sex|intercourse|copulat\w*|masturbat\w*|orgasm|ejaculat\w*|semen|sperm|erection|prostitut\w*|brothel|pimp|homosexual\w*|lesbian|gay|promiscu\w*|fellatio|cunnilingus|drugs?|cocaine|heroin|marijuana|cannabis|LSD|MDMA|ecstasy|amphetamines?|methamphetamine|narcotics?|stoned|urin\w*|defecat\w*|feces|faeces|excrement|vomit\w*|fart\w*|pornograph\w*)\b/i;
const badSecondary = (x, lemmaSensitive) => {
  const t = x.s.t || [];
  if (t.some((y) => y === 'vulgar' || y === 'sexual' || y === 'offensive' || y === 'derogatory' || y === 'slur' || y === 'ethnic')) return true;
  if (!lemmaSensitive && SENS_GLOSS.test(x.s.g)) return true;
  // slang senses without their own translation are noise for a learner (stomp "to beat up", raincoat)
  return t.includes('slang') && !x.tr.length;
};
const REGISTER = { informal: 'informal', colloquial: 'informal', slang: 'slang', formal: 'formal', literary: 'literary', UK: 'BrE', British: 'BrE', US: 'AmE' };
const TECH = /^(mathematics|physics|chemistry|biology|medicine|law|nautical|military|computing|sciences|engineering|botany|zoology|anatomy|geology|finance|economics|linguistics|grammar|music|sports|religion|astronomy|chess|games|card-games|heraldry|ichthyology)/;

function levelFromZipf(z) {
  for (const [t, l] of FREQ_THRESH) if (z >= t) return l;
  return null;
}

export async function fullBuild({ log, args }) {
  const T = {};
  const step = (name) => { T[name] = Date.now(); log(`== ${name}`); };
  step('download');
  await downloadAll();
  step('extract en-wiktionary');
  await extractEn({ log, force: args.includes('--reextract') });

  step('load sources');
  const L = loadLegacy();
  const freq = loadWordfreq(sourcePath('wordfreq-en'));
  const freqRu = loadWordfreq(sourcePath('wordfreq-ru'));
  const lists = loadCefrLists();
  const [en, ruw, simple, oewn, ngsl] = await Promise.all([loadEnwikt(log), loadRuwikt(), loadSimple(), loadOewn(sourcePath('oewn')), loadNgsl(sourcePath('ngsl'))]);
  const wikdict = loadWikdict();
  const lemmatization = loadLemmatization();
  const capitals = new Set();
  for await (const line of readLines(EN_CAPITALS)) if (line) capitals.add(line);
  // v3: Oxford 3000/5000 (level signal only), the whole Tatoeba English corpus, committed LLM answers
  const oxford = loadOxford();
  const corpus = await loadCorpus(log);
  const results = loadResults(log);
  const requests = new RequestList();
  log(`  oxford heads ${oxford.size}, corpus ${corpus.nTokens} tokens`);
  const cmu = loadCmudict(sourcePath('cmudict'));
  const brit = loadBritfone(sourcePath('britfone'));
  log(`  ruwikt ${ruw.size}, simple ${simple.size}, oewn ${oewn.lemmas.size}, wikdict ${wikdict.size}, ngsl ${ngsl.size}, cmu ${cmu.size}, britfone ${brit.size}`);

  const zipf = (w) => freq.get(w.toLowerCase()) ?? 0;
  // ---------- lemma frequency ----------
  const lemmaForms = new Map();
  const addForm = (l, f) => { let s = lemmaForms.get(l); if (!s) lemmaForms.set(l, (s = new Set())); s.add(f.toLowerCase()); };
  for (const [form, ls] of en.formOf) for (const l of ls) addForm(l.toLowerCase(), form);
  for (const [form, ls] of lemmatization) for (const l of ls) addForm(l.toLowerCase(), form);
  const otherLemmas = (w) => {
    const lw = w.toLowerCase();
    const s = new Set([...(en.formOf.get(lw) || []), ...(lemmatization.get(lw) || [])].map((x) => x.toLowerCase()));
    s.delete(lw);
    return [...s];
  };
  function lemmaZipf(lemma) {
    const lw = lemma.toLowerCase();
    if (/\s/.test(lw)) return phraseZipf(freq, lw);
    const zl = zipf(lw);
    let own = freq.has(lw) ? 10 ** zl : 0;
    const others = otherLemmas(lw);
    if (others.some((m) => zipf(m) >= zl - 0.5)) own *= 0.05; // the surface form is mostly an inflection of another lemma
    const cap = lw[0].toUpperCase() + lw.slice(1);
    if (lemma === lw && capitals.has(cap)) own *= 0.3; // French/french, China/china: the capitalised word takes most of the frequency
    let sum = own;
    for (const f of lemmaForms.get(lw) || []) {
      if (f === lw || !freq.has(f)) continue;
      // a form shared with other lemmas (went: go/wend) or that is a lemma itself (according) counts in proportion
      const owners = new Set([...(en.formOf.get(f) || []), ...(lemmatization.get(f) || [])].map((x) => x.toLowerCase()));
      owners.add(lw);
      let denom = 0;
      for (const o of owners) denom += 10 ** zipf(o);
      if ((en.byWord.get(f) || []).some((r) => r.P && r.s.some(senseOk))) denom += 10 ** zipf(f);
      sum += denom > 0 ? 10 ** zipf(f) * (10 ** zl / denom) : 0;
    }
    if (DEBUG.has(lemma)) log('DEBUG zipf', lemma, zl, own, others, [...(lemmaForms.get(lw) || [])].join(','), Math.log10(sum));
    return sum > 0 ? Math.log10(sum) : 0;
  }

  // ---------- legacy ----------
  step('candidates');
  const legacy = legacyEntries(L);
  const legacyKeys = new Set();
  for (const e of legacy) { legacyKeys.add(e.en.toLowerCase()); for (const v of e.variants || []) legacyKeys.add(v.toLowerCase()); }
  for (const w of L.words) legacyKeys.add(w.en.toLowerCase());
  const legacyPhrasal = new Set(L.phrasal.entries.map((p) => p.en.toLowerCase()));

  const recsFor = (lemma) => en.byWord.get(lemma) || en.byWord.get(lemma.toLowerCase()) || en.byWord.get(lemma[0].toUpperCase() + lemma.slice(1)) || [];
  let LENIENT = false;
  const ok = (s) => senseOk(s, LENIENT);
  const goodRecs = (lemma) => recsFor(lemma).filter((r) => r.P && r.s.some(ok));
  const ruwFor = (lemma) => ruw.get(lemma) || ruw.get(lemma.toLowerCase());
  const wdFor = (lemma) => wikdict.get(lemma) || wikdict.get(lemma.toLowerCase()) || [];
  const hasRu = (lemma) => goodRecs(lemma).some((r) => r.tr?.length) || !!ruwFor(lemma) || wdFor(lemma).length > 0;

  // CEFR list words (grouped by lowercase head)
  const listInfo = new Map(); // lower -> {head, variants:Set, level, src, pos}
  for (const row of lists.all) {
    const keys = [row.head, ...row.variants].map((x) => x.toLowerCase());
    if (keys.some((k) => legacyKeys.has(k))) continue;
    const k = row.head.toLowerCase();
    const cur = listInfo.get(k);
    const better = !cur || (row.src === 'cefrj' && cur.src === 'octanove') || (row.src === cur.src && LV(row.level) < LV(cur.level));
    if (!cur) listInfo.set(k, { head: row.head, variants: new Set(row.variants), level: row.level, src: row.src, pos: row.pos });
    else {
      for (const v of row.variants) cur.variants.add(v);
      if (better) Object.assign(cur, { level: row.level, src: row.src, pos: row.pos });
    }
  }
  // variant keys of list words must not become separate entries
  const listVariantKeys = new Set();
  for (const li of listInfo.values()) for (const v of li.variants) listVariantKeys.add(v.toLowerCase());

  const cands = new Map(); // lemma -> {lemma, list?}
  for (const [k, li] of listInfo) {
    if (cands.has(li.head)) continue;
    let lemma = li.head;
    if (!en.byWord.has(lemma) && en.byWord.has(k)) lemma = k;
    cands.set(lemma, { lemma, list: li });
  }
  // Oxford 3000/5000 lemmas that no other list has: kept as list words (the Oxford list is only a level signal,
  // the entry itself is built from the open sources)
  let oxAdded = 0;
  for (const [k, rows] of oxford) {
    const head = rows[0].head;
    if (legacyKeys.has(k) || listInfo.has(k) || listVariantKeys.has(k) || cands.has(head) || cands.has(k) || legacyPhrasal.has(k)) continue;
    if (head !== k && head !== head.toLowerCase()) continue;
    if (/^[a-z]$/.test(k) || /\./.test(k) || PROFANE.test(k)) continue;
    if (en.altOf.has(k) && [...en.altOf.get(k)].some((m) => en.byWord.has(m) || legacyKeys.has(m.toLowerCase()))) continue; // colour → color: a spelling variant
    if (!en.byWord.has(k) && !en.byWord.has(head)) continue;
    const lemma = en.byWord.has(head) ? head : k;
    const lvl = rows.reduce((b, r) => (LV(r.level) < LV(b) ? r.level : b), rows[0].level);
    cands.set(lemma, { lemma, list: { head: lemma, variants: new Set(), level: lvl, src: 'oxford', pos: rows[0].pos }, ox: true });
    oxAdded++;
  }
  log(`  oxford-only list words added: ${oxAdded}`);
  let multiPending = [];
  const formDrop = [];
  const ALLOWED = /^[a-z][a-z' .-]*[a-z.]$/;
  for (const [w, recs] of en.byWord) {
    if (w !== w.toLowerCase() || !ALLOWED.test(w)) continue;
    const lw = w;
    if (legacyKeys.has(lw) || listInfo.has(lw) || listVariantKeys.has(lw) || legacyPhrasal.has(lw) || cands.has(w)) continue;
    const good = recs.filter((r) => r.P && r.s.some(senseOk));
    if (!good.length) continue;
    // alternative spellings / pure inflections are not headwords
    if (good.every((r) => r.s.filter(senseOk).length === 0)) continue;
    if (/\s/.test(w)) {
      const toks = w.split(' ');
      if (toks.length > 4 || /[.']/.test(w)) continue;
      multiPending.push(w);
      continue;
    }
    if (/^[a-z]$/.test(w) || /\.$/.test(w) || /'/.test(w)) continue; // letters, abbreviations, contractions
    if (/^The name of the (Latin|Greek|Cyrillic)[- ]script letter/i.test(good[0].s.find(senseOk)?.g || '')) continue; // en, ef, ess
    if (PROFANE.test(w)) continue;
    const z = lemmaZipf(w);
    if (z < 2.5) continue;
    // inflected forms that only define themselves through their lemma ("running": the act of running)
    const others = otherLemmas(w).filter((m) => m.length >= 3);
    if (others.length) {
      const glosses = good.flatMap((r) => r.s.filter(senseOk).map((s) => s.g.toLowerCase()));
      const allRef = glosses.every((g) => others.some((m) => g.includes(m.slice(0, Math.max(3, m.length - 1)))));
      if (allRef) continue;
    }
    const inflected = others.some((m) => zipf(m) >= zipf(w) - 0.5);
    if (inflected && /ing$/.test(w) && others.some((m) => goodRecs(m).some((r) => r.P === 'verb'))) continue;
    if (inflected && [...(en.formOf.get(w) || [])].some((m) => m !== w && goodRecs(m).length)) {
      // keep only forms that are dictionary words in their own right (own translation table)
      const ownTr = new Set(good.flatMap((r) => (r.tr || []).map((t) => t[0]))).size;
      if (ownTr < 3) { formDrop.push([w, 'F', '']); continue; }
    }
    if (en.altOf.has(w) && [...en.altOf.get(w)].some((m) => m !== w && (en.byWord.has(m) || legacyKeys.has(m.toLowerCase())))) continue;
    cands.set(w, { lemma: w, z, inflected });
  }
  log(`  list candidates ${listInfo.size}, single-word candidates ${cands.size - listInfo.size}, multiword pending ${multiPending.length}, inflected forms dropped ${formDrop.length}`);

  // ---------- Tatoeba ----------
  step('tatoeba');
  const pairs = await loadTatoebaPairs(log);
  const toks = (s) => s.match(/[A-Za-z]+(?:['’][A-Za-z]+)*/g) || [];
  // multiword usage counts in Tatoeba (first word inflected)
  const mwSurface = new Map(); // surface -> lemma
  const mwVariants = (lemma) => {
    const t = lemma.split(' ');
    const forms = new Set([t[0], ...(lemmaForms.get(t[0]) || [])]);
    return [...forms].map((f) => [f, ...t.slice(1)].join(' '));
  };
  const allMulti = [...multiPending, ...[...cands.keys()].filter((w) => /\s/.test(w)), ...legacy.filter((e) => /\s/.test(e.en)).map((e) => e.en)];
  for (const m of allMulti) for (const s of mwVariants(m.toLowerCase())) if (!mwSurface.has(s)) mwSurface.set(s, m.toLowerCase());
  const mwCount = new Map();
  const sentToks = new Array(pairs.length);
  for (let i = 0; i < pairs.length; i++) {
    const t = toks(pairs[i].en);
    sentToks[i] = t;
    const lt = t.map((x) => x.toLowerCase().replace(/’/g, "'"));
    for (let a = 0; a < lt.length; a++) {
      let s = lt[a];
      for (let n = 2; n <= 4 && a + n <= lt.length; n++) {
        s += ' ' + lt[a + n - 1];
        const lem = mwSurface.get(s);
        if (lem) mwCount.set(lem, (mwCount.get(lem) || 0) + 1);
      }
    }
  }
  let mwKept = 0;
  const MW_PRON = /^(i|you|we|he|she|they|me|my|your|his|her|our|their|us|him|them|mine|yours)$/;
  const MW_KEEP = new Set(['thank you', 'excuse me', 'me too', 'see you', 'see you soon', 'see you later', 'bless you', 'mind you', 'you know what',
    'you never know', 'after you', 'my foot', 'how are you', 'do you mind', 'here you are', 'here you go', 'good for you', 'you bet', 'between you and me']);
  const MW_JUNK = new Set(['do what', 'say what', 'at it', 'up and', 'is all', 'be about', 'what is it', 'to go', 'any more', 'all of', 'that one', 'this one', 'the one', 'at that', 'as to', 'for one']);
  const NUMW = /^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|a) (hundred|thousand|million|billion)$/;
  const mwJunk = (w) => {
    const t = w.split(' ');
    if (MW_JUNK.has(w) || NUMW.test(w)) return true;
    if (t.some((x) => MW_PRON.test(x)) && !MW_KEEP.has(w)) return true; // "where are you", "my name is"
    if (t[0] === 'the' && t.length === 2) return true; // "the man", "the end"
    if (/^(is|are|was|were|am)$/.test(t[0]) || /^(and|or|is|are|was|were|a|an|the)$/.test(t[t.length - 1])) return true;
    return false;
  };
  // counts of the multiword candidates over the whole English Tatoeba corpus (15 M tokens)
  const mwFull = new Map();
  {
    const surf = new Map();
    for (const w of multiPending) for (const s of mwVariants(w)) if (!surf.has(s)) surf.set(s, w);
    const { toks: ct, starts: cs, words: cw } = corpus;
    for (let i = 0; i < corpus.sents.length; i++) {
      const a = cs[i], b = cs[i + 1];
      for (let k = a; k < b - 1; k++) {
        let s = cw[ct[k]];
        for (let n = 2; n <= 4 && k + n <= b; n++) {
          s += ' ' + cw[ct[k + n - 1]];
          const l = surf.get(s);
          if (l) mwFull.set(l, (mwFull.get(l) || 0) + 1);
        }
      }
    }
  }
  const MW_FIRST_BAD = new Set('the a an this that these those my your his her our their its some any no all what which who whose every each one two three four five six seven eight nine ten will would can could shall should may might must do does did is are was were be been am have has had not more most less than so too very just only also even still much many such how where when why there here'.split(' '));
  const isNounish = (t) => (en.byWord.get(t) || []).some((r) => (r.P === 'noun' || r.P === 'adj') && r.s.some(senseOk));
  const isNoun = (t) => (en.byWord.get(t) || []).some((r) => r.P === 'noun' && r.s.some(senseOk));
  const nounCompound = (w) => {
    const t = w.split(' ');
    if (t.length < 2 || t.length > 3 || /[.']/.test(w)) return false;
    if (MW_FIRST_BAD.has(t[0]) || PARTICLES.has(t[t.length - 1]) || MW_PRON.test(t[0]) || MW_PRON.test(t[t.length - 1])) return false;
    if (t.some((x) => x.length < 2 && x !== 'a')) return false;
    if (!isNoun(t[t.length - 1])) return false;
    if (t.length === 2) return isNounish(t[0]);
    return t[1] === 'of' ? isNounish(t[0]) : isNounish(t[0]) && isNounish(t[1]);
  };
  const nounLikeRec = (w) => (en.byWord.get(w) || []).find((r) => r.P && r.s.some(senseOk));
  for (const w of multiPending) {
    if (mwJunk(w)) continue;
    const c = mwCount.get(w) || 0;
    const cf = mwFull.get(w) || 0;
    const z = phraseZipf(freq, w);
    const good = (en.byWord.get(w) || []).filter((r) => r.P && r.s.some(senseOk));
    const hasTr = good.some((r) => r.tr?.length) || ruw.has(w);
    const oldOk = c >= 20 && z >= 3 && hasTr;
    // everyday noun compounds (bus stop, living room, ice cream): Russian from the sources or from an LLM request
    const nounOk = !oldOk && nounLikeRec(w)?.P === 'noun' && cf >= (hasTr ? 10 : 15) && nounCompound(w) && !isSensitive(w, '') && !PROFANE.test(w);
    if (!oldOk && !nounOk) continue;
    const firstGloss = good[0]?.s.find(senseOk)?.g || '';
    if (/^Used other than figuratively|^See\b/i.test(firstGloss)) continue;
    const zT = Math.log10(250 * c); // ~4M tokens in the Tatoeba eng-rus set
    cands.set(w, oldOk ? { lemma: w, z: Math.min(z, zT), multi: true, zt: corpus.zipf(cf) } : { lemma: w, z: Math.min(Math.max(z, 3), corpus.zipf(cf)), multi: true, llmOk: !hasTr, zt: corpus.zipf(cf), compound: true });
    mwKept++;
  }
  log(`  multiword entries kept: ${mwKept} of ${multiPending.length}`);


  // ---------- Tatoeba postings: lemma -> sentence indices (any inflected form; multiword by n-grams) ----------
  const allLemmas = new Set([...legacy.map((e) => e.en), ...cands.keys()]);
  const lowerLemmas = new Map();
  for (const l of allLemmas) { const k = l.toLowerCase(); if (!lowerLemmas.has(k)) lowerLemmas.set(k, []); lowerLemmas.get(k).push(l); }
  const lemmaOfTok = (t) => {
    const lt = t.toLowerCase();
    const out = new Set(lowerLemmas.get(lt) || []);
    for (const m of [...(en.formOf.get(lt) || []), ...(lemmatization.get(lt) || [])]) for (const x of lowerLemmas.get(m.toLowerCase()) || []) out.add(x);
    return out;
  };
  const postings = new Map();
  const caseCount = new Map(); // lowercase token -> [lowercase mid-sentence, Capitalized mid-sentence]
  const mwByLemma = new Map();
  for (const l of allLemmas) if (/\s/.test(l)) for (const s of mwVariants(l.toLowerCase())) mwByLemma.set(s, l);
  const post = (l, i) => { let p = postings.get(l); if (!p) postings.set(l, (p = [])); if (p.length < 4000) p.push(i); };
  for (let i = 0; i < pairs.length; i++) {
    const t = sentToks[i];
    if (t.length < 3 || t.length > 16) continue;
    const seen = new Set();
    t.forEach((tok, j) => {
      if (j > 0 && tok !== 'I' && /^[A-Za-z]/.test(tok)) { // mid-sentence case: Billy/billy, Bill/bill
        const lk = tok.toLowerCase();
        const cc = caseCount.get(lk) || [0, 0];
        cc[tok[0] === lk[0] ? 0 : 1]++;
        caseCount.set(lk, cc);
      }
      for (const l of lemmaOfTok(tok)) {
        if (seen.has(l)) continue;
        const cap = l[0] !== l[0].toLowerCase();
        if (cap ? (tok[0] !== tok[0].toUpperCase() || j === 0) : (j > 0 && tok[0] !== tok[0].toLowerCase() && tok !== 'I')) continue;
        seen.add(l);
        post(l, i);
      }
    });
    const lt = t.map((x) => x.toLowerCase());
    for (let x = 0; x < lt.length; x++) {
      let s = lt[x];
      for (let n = 2; n <= 4 && x + n <= lt.length; n++) {
        s += ' ' + lt[x + n - 1];
        const l = mwByLemma.get(s);
        if (l && !seen.has(l)) { seen.add(l); post(l, i); }
      }
    }
  }
  // share of Tatoeba translations of a lemma that contain a Russian candidate (stem match)
  const ruStem = (w) => { w = w.toLowerCase().replace(/ё/g, 'е'); return w.length >= 6 ? w.slice(0, w.length - 3) : w.length >= 4 ? w.slice(0, w.length - 1) : w; };
  const corpusCache = new Map();
  // baseline: how often the candidate's stems occur in any Russian sentence (это, быть, что… are everywhere)
  const baseSample = [];
  for (let k = 0; k < pairs.length; k += Math.max(1, Math.floor(pairs.length / 6000))) baseSample.push(' ' + pairs[k].ru.toLowerCase().replace(/ё/g, 'е'));
  const baseCache = new Map();
  const stemHit = (s, stems) => stems.every((st) => s.includes(' ' + st) || s.includes('-' + st));
  function baseline(stems) {
    const key = stems.join(' ');
    if (!baseCache.has(key)) { let h = 0; for (const s of baseSample) if (stemHit(s, stems)) h++; baseCache.set(key, h / baseSample.length); }
    return baseCache.get(key);
  }
  // share of Tatoeba translations of the lemma containing the candidate, above its baseline rate
  function corpusShare(lemma, cand) {
    const p = postings.get(lemma);
    if (!p || p.length < 5) return null;
    let sample = corpusCache.get(lemma);
    if (!sample) {
      const stride = Math.max(1, Math.floor(p.length / 300));
      sample = [];
      for (let k = 0; k < p.length; k += stride) sample.push(' ' + pairs[p[k]].ru.toLowerCase().replace(/ё/g, 'е'));
      corpusCache.set(lemma, sample);
    }
    const words = cand.replace(/\(.*?\)/g, ' ').toLowerCase().split(/[^а-яё-]+/).filter((x) => x.length >= 3);
    if (!words.length) return null;
    const stems = words.map(ruStem);
    let hit = 0;
    for (const s of sample) if (stemHit(s, stems)) hit++;
    return Math.max(0, hit / sample.length - baseline(stems));
  }

  let nameDrop = 0, nameDiscount = 0;
  const nameDropped = [];
  for (const [l, c] of cands) {
    if (c.list || c.multi) continue;
    const [low, cap] = caseCount.get(l) || [0, 0];
    if (DEBUG.has(l)) log("DEBUG case", l, low, cap, capitals.has(l[0].toUpperCase() + l.slice(1)), JSON.stringify(c).slice(0, 200));
    if (!capitals.has(l[0].toUpperCase() + l.slice(1)) && cap <= Math.max(3, low)) continue;
    if (low >= 5 && cap <= 2 * low) continue;
    // a frequent capitalized homograph (York, Miller, Senate) inflates the lowercase count:
    // words WordNet does not know are dropped, the rest get a lower frequency estimate
    if (!oewn.lemmas.has(l) || (cap >= 20 && cap > 5 * Math.max(low, 1)) || (low === 0 && cap >= 2 && capitals.has(l[0].toUpperCase() + l.slice(1)))) { cands.delete(l); nameDrop++; nameDropped.push([l, 'N', String(c.z?.toFixed?.(2) ?? '')]); }
    else if (c.z != null) { c.z -= 0.6; nameDiscount++; }
  }
  log(`  name homographs: dropped ${nameDrop}, frequency lowered for ${nameDiscount}`);

  // ---------- per-entry assembly ----------
  step('assemble');
  const oewnFor = (lemma) => oewn.lemmas.get(lemma) || oewn.lemmas.get(lemma.toLowerCase());
  const simpleFor = (lemma) => simple.get(lemma) || simple.get(lemma.toLowerCase());

  function trAttach(rec) {
    // -> Map(senseIndexInRec -> [tr...]) plus unattached
    const map = new Map();
    const goodIdx = rec.s.map((s, i) => (ok(s) ? i : -1)).filter((i) => i >= 0);
    for (const tr of rec.tr || []) {
      const [word, senseText, dis, , sidx] = tr;
      let idx = sidx ?? -1;
      if (idx < 0 && dis && dis.length === rec.s.length) {
        let best = -1, bi = -1, second = -1;
        dis.forEach((v, i) => { if (v > best) { second = best; best = v; bi = i; } else if (v > second) second = v; });
        if (best > 0 && best > second) idx = bi;
      }
      if (idx < 0 && senseText) {
        let bo = 0;
        for (const i of goodIdx) { const o = overlap(senseText, rec.s[i].g); if (o > bo) { bo = o; idx = i; } }
        if (bo < 0.2) idx = -1;
      }
      if (idx < 0 && !senseText && goodIdx.length) idx = goodIdx[0];
      if (!map.has(idx)) map.set(idx, []);
      map.get(idx).push(word);
    }
    return map;
  }

  function rankedSenses(recs) {
    const out = [];
    let order = 0;
    for (const rec of recs) {
      const att = trAttach(rec);
      rec.s.forEach((s, i) => {
        if (!ok(s)) return;
        const tags = s.t || [];
        let sc = -0.35 * order;
        const tr = att.get(i) || [];
        if (tr.length) sc += 1.2;
        if (s.ex) sc += 0.4;
        if (order > 0 && (s.tp || []).some((t) => TECH.test(t))) sc -= 1.2;
        if (tags.some((t) => t === 'slang' || t === 'Internet' || t === 'historical' || t === 'figuratively' || t === 'humorous' || t === 'euphemistic' || t === 'poetic' || t === 'literary')) sc -= 0.7;
        if (tags.some((t) => /^(Australia|New-Zealand|Ireland|Scotland|India|South-Africa|Canada|regional)$/.test(t))) sc -= 0.8;
        if (/^(Used|Indicates|Expresses|Introduces|Forms)\b/.test(s.g) && FUNC_POS.has(rec.P)) sc += 0.2;
        out.push({ s, rec, tr, sc, order });
        order++;
      });
    }
    out.sort((a, b) => b.sc - a.sc || a.order - b.order);
    out.forEach((x, rank) => { x.rank = rank; });
    return out;
  }

  // Russian candidates for one lemma + POS group
  function ruCandidates(lemma, wiktPos, senses) {
    const C = new Map();
    const add = (raw, sc, src) => {
      const t = normCand(raw);
      if (!t) return;
      const k = ruKey(t);
      let c = C.get(k);
      if (!c) C.set(k, (c = { text: t, sc: 0, srcs: new Set(), first: false }));
      c.sc += sc;
      if (src) c.srcs.add(src);
      return c;
    };
    const ruRecs = wiktPos.flatMap((p) => ruwFor(lemma)?.get(p) || []);
    let si = 0;
    for (const rec of ruRecs) {
      for (const s of rec.senses.slice(0, 6)) {
        const { cands, special, mild } = ruGlossCandidates(s.g);
        cands.forEach((c, j) => {
          const x = add(c, (si === 0 ? 3 : Math.max(1, 2 - si * 0.25)) - (special ? (si === 0 ? 0.8 : 2.5) : 0) - (mild ? 0.3 : 0) - j * 0.2, 'ruwikt');
          if (x && si === 0 && j === 0) x.first = true;
        });
        if (cands.length) si++;
      }
    }
    for (const x of senses) {
      x.tr.forEach((w, j) => {
        const c = add(w, 0.5 + (j === 0 ? 1.5 : 0) + (x.rank === 0 ? 1 : x.rank === 1 ? 0.5 : 0), 'enwikt');
        if (c && j === 0 && x.rank === 0) c.first = true;
      });
    }
    const wd = wdFor(lemma).filter((r) => wiktPos.includes(r.pos));
    const maxImp = Math.max(0, ...wd.map((r) => r.imp || 0));
    wd.sort((a, b) => (b.imp || 0) - (a.imp || 0) || (b.score || 0) - (a.score || 0));
    wd.forEach((r, ri) => r.trans.forEach((t, j) => {
      const c = add(t, 1 + (ri === 0 ? 0.5 : 0) + (j === 0 ? 1 : j === 1 ? 0.4 : 0), 'wikdict');
      if (c && ri === 0 && j === 0) c.wdFirst = true;
    }));
    const shapeP = wiktPos.length === 1 ? wiktPos[0] : null;
    for (const c of C.values()) {
      const single = !/\s/.test(c.text.replace(/\s*\(.*?\)/g, ''));
      const w0 = c.text.replace(/\s*\(.*?\)/g, '').toLowerCase();
      // the Russian word must look like the English part of speech (a verb for a verb, an adjective for an adjective…)
      const bad = (pen) => { c.sc -= pen; c.shapeBad = true; };
      if (single && shapeP === 'verb' && !/(ть|ться|ти|тись|чь|чься)$/.test(w0)) bad(2.5);
      if (single && shapeP === 'noun' && /(ый|ий|ой|ая|яя)$/.test(w0)) bad(1.5);
      if (single && (shapeP === 'noun' || shapeP === 'adj' || shapeP === 'adv') && looksLikeInfinitive(w0)) bad(2.5);
      if (single && shapeP === 'adj' && !/(ый|ий|ой|ая|яя|ое|ее|ые|ие|ин|ов|ен|ан|ён|ийся|ыйся|аяся)$/.test(w0) && !RU_SHORT_ADJ.has(w0)) bad(2);
      if (single && shapeP === 'adj' && /(ая|яя)$/.test(w0)) c.sc -= 0.6; // prefer the masculine dictionary form
      if (single && shapeP === 'adv' && /(ый|ий|ой|ая|яя|ое|ые|ие)$/.test(w0)) bad(2);
      // "обходиться без" for "dispense": a dangling preposition belongs to another headword (dispense with)
      if (!/\s/.test(lemma) && /\s(без|с|со|на|в|во|от|к|ко|за|по|о|об|для|из|у|над|под|при|про|через|перед)$/.test(w0)) c.sc -= 1.5;
      c.z = ruZipf(freqRu, c.text);
      c.sc += 0.6 * c.z;
      const share = corpusShare(lemma, c.text);
      if (share != null) { c.share = share; c.sc += Math.min(4, 8 * share); if (share >= 0.12) c.srcs.add('tatoeba'); }
      if (c.text.length > 22) c.sc -= 1;
      if (/[()]/.test(c.text)) c.sc -= 0.4;
      c.reliable = (c.srcs.size >= 2 || c.first || (c.wdFirst && c.z >= 2)) && !c.shapeBad;
    }
    let out = [...C.values()].sort((a, b) => b.sc - a.sc);
    const byShare = out.filter((c) => c.share != null && !c.shapeBad && c.z >= 2.5).sort((a, b) => b.share - a.share);
    if (DEBUG.has(lemma) && byShare.length) log('DEBUG share', lemma, byShare.slice(0, 3).map((c) => c.text + ':' + c.share + ':' + c.z), out[0].text, out[0].share);
    if (out.length > 1 && byShare.length && byShare[0] !== out[0] && byShare[0].share >= 0.2 && byShare[0].share >= 2 * (out[0].share ?? 0) + 0.05) {
      byShare[0].sc = Math.max(byShare[0].sc + 3, out[0].sc + 0.3);
      out = out.sort((a, b) => b.sc - a.sc);
    }
    // a Russian phrase on top of a one-word English headword is usually a narrow sense boosted by a
    // fixed expression in the corpus (limitation -> «срок давности» from "statute of limitations")
    if (!/\s/.test(lemma) && out.length > 1 && /\s/.test(out[0].text.replace(/\s*\(.*?\)/g, ''))) {
      const one = out.find((c) => !/\s/.test(c.text) && !c.shapeBad && (c.first || c.wdFirst) && c.srcs.size >= 3 && c.z >= 2.5 && c.sc >= out[0].sc - 2);
      if (one) { out[0].sc = Math.min(out[0].sc, one.sc) - 1.2; out = out.sort((a, b) => b.sc - a.sc); }
    }
    if (DEBUG.has(lemma)) log('DEBUG ru', lemma, wiktPos.join(','), out.slice(0, 8).map((c) => `${c.text}:${c.sc.toFixed(2)}:${[...c.srcs].join('+')}:z${c.z.toFixed(1)}:sh${c.share?.toFixed(2) ?? '-'}`).join(' | '));
    return out;
  }

  let lastPrimaryRu = '';
  function composeRu(primary, secondary, secondaryListed = false) {
    const out = [];
    const push = (c) => { if (c && !out.some((o) => similarRu(o, c.text)) && out.length < 3) out.push(c.text); };
    if (!primary.length) return '';
    push(primary[0]);
    for (const c of primary.slice(1, 6)) {
      if (out.length >= 2) break;
      // a phrase as the second variant of a one-word translation is usually a narrower sense (halt → «класть на полку»)
      const gap = / /.test(c.text) && !/ /.test(primary[0].text) ? 1 : 2.2;
      if (c.sc >= primary[0].sc - gap && c.z >= 2.5 && c.srcs.size >= 2 && !c.shapeBad) push(c);
    }
    const nPrim = out.length;
    // only when the lists give both parts of speech, or the two Russian words are one family (brake: тормоз; тормозить);
    // otherwise the second part of speech is usually a rare sense (sponge: губка; паразитировать)
    const kin = (a, b) => { a = a.toLowerCase().replace(/ё/g, 'е'); b = b.toLowerCase().replace(/ё/g, 'е'); return a.length >= 4 && b.length >= 4 && a.slice(0, 4) === b.slice(0, 4); };
    if ((out.length < 2 || secondaryListed) && secondary?.length && secondary[0].reliable && (secondaryListed || kin(out[0], secondary[0].text))) push(secondary[0]); // a second part of speech (dislike: неприязнь; не любить)
    let s = out.join('; ');
    while (s.length > 48 && out.length > 1) { out.pop(); s = out.join('; '); }
    lastPrimaryRu = out.slice(0, Math.min(nPrim, 2)).join('; ');
    return s;
  }

  function adverbFromAdj(lemma) {
    if (!lemma.endsWith('ly')) return null;
    const bases = [lemma.slice(0, -2), lemma.slice(0, -3) + 'y', lemma.slice(0, -1) + 'e', lemma.replace(/ically$/, 'ic'), lemma.replace(/ally$/, 'al'), lemma.slice(0, -2) + 'e'];
    for (const b of bases) {
      const recs = goodRecs(b).filter((r) => r.P === 'adj');
      if (!recs.length) continue;
      const c = ruCandidates(b, ['adj'], rankedSenses(recs))[0];
      if (!c) continue;
      const w = c.text.split(' ')[0];
      // творческий -> творчески, блестящий -> блестяще, весёлый -> весело
      const adv = w.replace(/(ск|цк)ий$/, '$1и').replace(/(ший|щий|жий|чий)$/, (m) => m[0] + 'е').replace(/(ый|ой|ий)$/, 'о').replace(/ё/g, 'е');
      if (adv !== w) return adv;
    }
    return null;
  }

  // ---------- assemble every entry ----------
  const entries = [];
  const byLemma = new Map(); // lowercase -> entry (prefer exact case)
  const dropped = { noRu: 0, noSense: 0, llm: 0 };
  const droppedList = [...nameDropped, ...formDrop];

  // translations borrowed from the word a list word points to (alt spelling, clipping, synonym)
  function fallbackRu(lemma, pos0 = null) {
    const targets = [];
    for (const r of recsFor(lemma)) for (const s of r.s) {
      for (const x of [...(s.ao || []), ...(s.fo || [])]) targets.push(x);
      const m = (s.g || '').match(/^(?:Clipping|Short|Abbreviation|Ellipsis|Alternative (?:form|spelling|letter-case form)|(?:(?:American|British|Canadian|Australian|Commonwealth|US|UK) )?(?:standard |nonstandard )?spelling|Diminutive|Synonym|Initialism|Acronym) (?:of|for) ([A-Za-z' .-]+?)(?:[.;,(]|$)/i);
      if (m) targets.push(m[1].trim());
    }
    for (const r of goodRecs(lemma)) { const s = r.s.find(ok); for (const y of s?.syn || []) targets.push(y); }
    const direct = new Set(targets);
    // near-synonyms: members of the first WordNet synset of the main POS, then Wiktionary synonyms of the first sense
    const p0 = pos0 || goodRecs(lemma)[0]?.P;
    const ow = oewnFor(lemma)?.[OEWN_POS[p0] || p0];
    for (const s of (ow?.senses || []).slice(0, 1)) for (const mbr of oewn.synsets.get(s.synset)?.members || []) targets.push(mbr);
    for (const r of goodRecs(lemma)) for (const [w, , sense] of r.syn || []) if (!sense || sense === (r.s.find(ok)?.g || '').slice(0, sense.length)) targets.push(w);
    for (const t of [...new Set(targets)].filter((x) => x.toLowerCase() !== lemma.toLowerCase() && !/\s/.test(x) === !/\s/.test(lemma)).slice(0, 6)) {
      const recs = goodRecs(t);
      const tps = [...new Set(recs.map((r) => r.P))];
      const ps = tps.includes(p0) ? [p0] : direct.has(t) ? tps : [];
      if (!ps.length && (!direct.has(t) || (!ruwFor(t) && !wdFor(t).length))) continue;
      const c = ruCandidates(t, ps.length ? ps : ['noun', 'verb', 'adj', 'adv'], ps.flatMap((p) => rankedSenses(recs.filter((r) => r.P === p))));
      if (DEBUG.has(lemma)) log('DEBUG fallback', lemma, '->', t, ps.join(','), c.slice(0, 3).map((x) => x.text + ':' + x.reliable).join(' | '));
      if (!c.length || !c[0].reliable) continue;
      if (direct.has(t)) return composeRu(c.slice(0, 2));
      if (c[0].srcs.size >= 2 && c[0].z >= 2.5) return c[0].text;
    }
    return '';
  }

  function assemble(lemma, base) {
    LENIENT = !!(base.list || base.legacy);
    const recs = goodRecs(lemma);
    // POS groups by en-wikt pos, primary first
    const groups = new Map();
    for (const r of recs) { if (!groups.has(r.P)) groups.set(r.P, []); groups.get(r.P).push(r); }
    let posOrder = [...groups.keys()];
    // main part of speech: real senses, translations, WordNet senses and Simple Wiktionary presence;
    // nominalisations like vile (n.) "that which is vile" barely count
    const NOMINAL = /^(That which|Something (that|which)|Someone who|One who|A person who|The state of being|The quality of being)\b/i;
    const gscore = (p) => groups.get(p).reduce((a, r) => a + r.s.filter(ok).reduce((x, s) => x + (NOMINAL.test(s.g) ? 0.3 : 1), 0) + Math.min(3, new Set((r.tr || []).map((t) => t[0])).size), 0)
      + 1.5 * Math.min(6, oewnFor(lemma)?.[p]?.senses.length || 0) + (simpleFor(lemma)?.get(p)?.length ? 2 : 0);
    posOrder.sort((a, b) => gscore(b) - gscore(a));
    // a frequency word is entered under the part of speech that has a reliable translation (conjugate: verb, not adj)
    if (!base.pos && !base.ru && posOrder.length > 1) {
      const reliableFor = (p) => { const c = ruCandidates(lemma, [p], rankedSenses(groups.get(p))); return c.length > 0 && c[0].reliable; };
      if (!reliableFor(posOrder[0])) {
        const alt = posOrder.slice(1, 3).find(reliableFor);
        if (alt) posOrder = [alt, ...posOrder.filter((p) => p !== alt)];
      }
    }
    let pos = base.pos;
    if (pos) {
      const look = POS_LOOKUP[pos] || [pos];
      const hit = look.find((p) => posOrder.includes(p));
      if (hit) posOrder = [hit, ...posOrder.filter((p) => p !== hit)];
    } else {
      const p0 = posOrder[0];
      if (!p0) return null;
      pos = p0;
      if (/\s/.test(lemma)) {
        const t = lemma.split(' ');
        pos = p0 === 'verb' ? (PARTICLES.has(t[t.length - 1]) || PARTICLES.has(t[1]) ? 'phrasal' : 'phrase') : (FUNC_POS.has(p0) || p0 === 'noun' || p0 === 'adj' ? p0 : 'phrase');
        if (p0 === 'noun' && t.length > 1) pos = 'noun';
      }
    }
    posOrder = posOrder.slice(0, 3);
    const ranked = new Map(posOrder.map((p) => [p, rankedSenses(groups.get(p))]));
    if (!base.legacy && !posOrder.length) { dropped.noSense++; return null; }

    // ---- Russian ----
    const primP = posOrder[0];
    let ru = base.ru;
    let llmLevel = null;
    let ruPath = base.edited ? 'edited' : base.ru ? 'wordroom' : '';
    let ruCands = primP ? ruCandidates(lemma, [primP], ranked.get(primP)) : [];
    if (!ru) {
      let sec = null;
      if (posOrder[1]) {
        const p1 = posOrder[1];
        const strong = (base.listPosAll || []).includes(p1) || (groups.get(p1).some((r) => (r.tr?.length || 0) >= 3) && ranked.get(p1).length >= 2);
        if (strong && !FUNC_POS.has(p1) && !FUNC_POS.has(pos) && pos !== 'interj' && primP !== 'interj') sec = ruCandidates(lemma, [p1], ranked.get(p1));
      }
      let anyC = null;
      if (!ruCands.length || !ruCands[0].reliable) {
        // the rest of the POS groups or ru-wikt any POS
        anyC = ruCandidates(lemma, posOrder.length ? posOrder : ['noun', 'verb', 'adj', 'adv', 'phrase'], posOrder.flatMap((p) => ranked.get(p)));
        if (anyC.length && anyC[0].reliable) ruCands = anyC;
      }
      if (base.multi) ruCands = ruCands.filter((c) => (c.srcs.has('ruwikt') || c.srcs.has('enwikt')) && !c.shapeBad && (c.share == null || c.share >= 0.04));
      lastPrimaryRu = '';
      if (ruCands.length && ruCands[0].reliable) { ru = composeRu(ruCands, sec, !!sec && (base.listPosNear || []).includes(posOrder[1])); ruPath = 'scored'; }
      if (!ru && base.list) {
        // a list word is never dropped: borrow from its base/synonym, derive an adverb, or take the best candidate
        ru = fallbackRu(lemma, primP); ruPath = 'fallback';
        if (!ru) { ru = adverbFromAdj(lemma) || ''; ruPath = 'adverb'; }
        if (!ru) { const best = ruCands.length ? ruCands : anyC || []; if (best.length) ru = composeRu(best); ruPath = 'best'; }
      }
      if (ru && RU_MAT.test(ru)) {
        // an obscene Russian rendering means the English word is obscene too; for list words keep the clean variants
        const clean = ru.split('; ').filter((v) => !RU_MAT.test(v));
        ru = base.list ? clean.join('; ') : '';
        if (!ru) { droppedList.push([lemma, 'X', 'obscene translation']); return null; }
      }
      var primRu = ru ? (lastPrimaryRu && ru.startsWith(lastPrimaryRu) ? lastPrimaryRu : ru.split('; ')[0]) : '';
      if (!ru && !base.inflected && !PROFANE.test(lemma)) {
        // no reliable open translation: a real lemma with an English definition that is listed or frequent goes to
        // an LLM `word` request; the committed answer (if any) is used, a null answer drops the word
        const llm = results.get('word', lemma);
        if (llm) {
          if (llm.ru && !RU_MAT.test(llm.ru)) { ru = llm.ru; primRu = ru.split('; ')[0]; ruPath = 'llm'; llmLevel = llm.level || null; dropped.llm++; }
          else { droppedList.push([lemma, 'Q', 'llm: not a word']); return null; }
        } else if (primP && ranked.get(primP)?.length && (base.list || base.llmOk || (base.z ?? 0) >= 2.8) && (base.list || /^[a-z][a-z' -]+$/.test(lemma)) && !(/\s/.test(lemma) && (pos === 'verb' || pos === 'phrasal'))) {
          const defs = ranked.get(primP).slice(0, 3).map((x) => trimDef(x.s.g)).filter(Boolean);
          const exs = ranked.get(primP).flatMap((x) => x.s.ex || []).map(cleanMarkup).find((t) => t && t.length <= 120);
          requests.add('word', { key: lemma, en: lemma, pos, defs, ...(exs ? { ex: exs } : {}) }, (base.list ? 0 : base.llmOk ? 20 : 40) + (10 - (base.z ?? 0)));
        }
      }
      if (!ru) { dropped.noRu++; droppedList.push([lemma, base.list ? 'L' : '', ruCands.slice(0, 3).map((c) => c.text + ':' + c.sc.toFixed(1) + ':' + [...c.srcs].join('+')).join(' | ')]); return null; }
    }

    // ---- senses ----
    const sp = simpleFor(lemma);
    const ow = oewnFor(lemma);
    const senses = [];
    const usedSimple = new Set();
    const ownTr = new Map(); // sense -> its own en-wikt translations (normalised)
    const lemmaSensitive = SENS_GLOSS.test(lemma) || isSensitive(lemma, '');
    posOrder.forEach((p, pi) => {
      const maxN = pi === 0 ? 4 : pi === 1 ? 2 : 1;
      // secondary senses a learner should not meet: taco "the vulva", raincoat "a condom", lemonade "weak heroin"
      const list = ranked.get(p).filter((x, i) => (pi === 0 && i === 0) || !badSecondary(x, lemmaSensitive)).slice(0, maxN);
      const simpleList = sp?.get(p) || [];
      const synsets = (ow?.[OEWN_POS[p] || p]?.senses || []).map((s) => oewn.synsets.get(s.synset)).filter(Boolean);
      list.forEach((x, k) => {
        let def = null;
        let bestO = 0, bestJ = -1;
        simpleList.forEach((ss, j) => { if (usedSimple.has(p + j)) return; const o = overlap(x.s.g, ss.g); if (o > bestO) { bestO = o; bestJ = j; } });
        if (bestJ >= 0 && bestO >= 0.3 && simpleList[bestJ].g.length <= 160) { def = simpleList[bestJ].g; usedSimple.add(p + bestJ); }
        else if (k === 0 && pi === 0 && simpleList.length === 1 && !usedSimple.has(p + 0) && simpleList[0].g.length <= 160 && bestO >= 0.15) { def = simpleList[0].g; usedSimple.add(p + 0); }
        if (!def) {
          let bo = 0, bs = null;
          for (const syn of synsets.slice(0, 8)) { const o = overlap(x.s.g, syn.def); if (o > bo) { bo = o; bs = syn; } }
          if (bs && (bo >= 0.35 || (bo >= 0.2 && x.s.g.length > 160)) && bs.def.length <= 160 && bs.def.length < x.s.g.length) def = bs.def;
        }
        def = trimDef(def || x.s.g);
        if (senses.some((o) => o.def === def)) return;
        if (senses.filter((o) => o.pos === (pi === 0 ? pos : (p === 'intj' ? 'interj' : p))).length >= 5) return;
        const sense = { pos: pi === 0 ? pos : (p === 'intj' ? 'interj' : p), def };
        ownTr.set(sense, x.tr.map((w) => ruKey(normCand(w) || w)));
        if (pi === 0 && k === 0) sense.ru = base.legacy ? base.ru : (primRu || ru.split('; ')[0]);
        else if (x.tr.length) {
          const rc = [];
          for (const w of x.tr) { const t = normCand(w); if (t && !RU_MAT.test(t) && !rc.some((r) => similarRu(r, t)) && rc.length < 2) rc.push(t); }
          rc.sort((a, b) => ruZipf(freqRu, b) - ruZipf(freqRu, a));
          if (rc.length) sense.ru = rc.join('; ');
        } else if (k === 0) {
          const rc = ruCandidates(lemma, [p], ranked.get(p));
          if (rc[0]?.reliable && !RU_MAT.test(rc[0].text)) sense.ru = rc[0].text;
        }
        const sx = x.s.ex?.[0] && cleanMarkup(x.s.ex[0]);
        if (sx && !isSensitive(sx, lemma)) sense.ex = [{ en: sx }];
        senses.push(sense);
      });
    });
    // the first sense shown must be the main one: tooth "hard bonelike structure", not "a projection on a gear".
    // Moved only when the first WordNet sense and the first Simple Wiktionary sense both point to the same
    // later sense and the current first sense matches neither (either source alone is sometimes odd).
    if (senses.length > 1) {
      const head = ruKey((base.legacy ? base.ru : ru).split('; ')[0]);
      const legacyKeys = base.legacy ? base.ru.split(/;\s*/).map((r) => ruKey(r)) : [];
      const sp0 = sp?.get(primP)?.[0]?.g;
      const ow0 = ow?.[OEWN_POS[primP] || primP]?.senses?.[0];
      const syn0 = ow0 && oewn.synsets.get(ow0.synset);
      if (sp0 && syn0?.def) {
        const fitOne = (a, s) => (trimDef(a) === s.def ? 1 : overlap(a, s.def));
        const trHit = (s) => (ownTr.get(s) || []).some((k) => legacyKeys.includes(k));
        const f0 = Math.max(fitOne(syn0.def, senses[0]), fitOne(sp0, senses[0]));
        let j = -1, bj = 0;
        senses.forEach((s, i) => {
          if (i === 0 || i > 3 || s.pos !== senses[0].pos) return;
          const w = fitOne(syn0.def, s), p = fitOne(sp0, s);
          if (w >= 0.3 && p >= 0.15 && w + p > bj) { bj = w + p; j = i; }
        });
        const keep0 = j < 0 || f0 >= 0.15 || (base.legacy
          ? trHit(senses[0]) && (ownTr.get(senses[j]) || []).length > 0 && !trHit(senses[j])
          : (ownTr.get(senses[0]) || []).includes(head));
        if (!keep0) {
          const [m] = senses.splice(j, 1);
          m.ru = senses[0].ru; // the main translation moves with the main sense
          delete senses[0].ru;
          senses.unshift(m);
        }
      }
    }
    if (!base.legacy && senses.length > 1) {
      const head = ruKey(ru.split('; ')[0]);
      const j = senses.findIndex((x, i) => i > 0 && i <= 2 && x.pos === senses[0].pos && x.ru && x.ru.split('; ').some((r) => ruKey(r) === head));
      if (j > 0 && !(ownTr.get(senses[0]) || []).includes(head)) {
        const [m] = senses.splice(j, 1);
        m.ru = senses[0].ru; // keeps the main translation on the first sense
        delete senses[0].ru;
        senses.unshift(m);
      }
    }
    if (!senses.length) senses.push({ pos, ru });
    if (base.legacy && senses[0]) { senses[0].pos = pos; senses[0].ru = base.ru; }
    // a Wordroom word without a usable Wiktionary sense (months are proper nouns, has/did are forms, TV is an
    // abbreviation): definition from Simple Wiktionary, WordNet or the raw Wiktionary gloss
    if (!senses[0].def) {
      // May/March: exact case only, never the modal "may" or the verb "march"
      const cap = lemma !== lemma.toLowerCase();
      const sp1 = cap ? simple.get(lemma) : sp, ow1 = cap ? oewn.lemmas.get(lemma) : ow;
      const spAny = sp1 ? [...sp1.values()].flat()[0]?.g : null;
      const owAny = ow1 ? (ow1[OEWN_POS[pos] || pos] || Object.values(ow1)[0])?.senses?.[0] : null;
      const raw = (cap ? en.byWord.get(lemma) || [] : recsFor(lemma)).flatMap((r) => r.s).find((s) => s.g && !(s.t || []).some((t) => /obsolete|archaic|vulgar|offensive|misspelling/.test(t)))?.g;
      const g = (spAny && spAny.length <= 160 && spAny) || (owAny && oewn.synsets.get(owAny.synset)?.def) || raw;
      if (g) senses[0].def = trimDef(g.replace(/^Synonym of [^:;]{1,40}: (.)/, (m, c) => c.toUpperCase()));
    }

    // ---- IPA ----
    const ipa = {};
    for (const p of posOrder) for (const r of groups.get(p)) for (const [v, tags] of r.ipa || []) {
      if (/^-|^\/-/.test(v)) continue;
      const c = cleanIpa(v);
      if (!c) continue;
      if (!ipa.uk && tags.some((t) => t === 'Received-Pronunciation' || t === 'UK' || t === 'British')) ipa.uk = c;
      if (!ipa.us && tags.some((t) => t === 'General-American' || t === 'US' || t === 'American')) ipa.us = c;
      if (!ipa.any) ipa.any = c;
    }
    if (ow) for (const p of Object.values(ow)) for (const pr of p.pron) {
      if (!ipa.uk && pr.variety === 'GB') ipa.uk = pr.value.replace(/\./g, '');
      if (!ipa.us && pr.variety === 'US') ipa.us = pr.value.replace(/\./g, '');
      if (!ipa.any) ipa.any = pr.value.replace(/\./g, '');
    }
    const lw = lemma.toLowerCase();
    if (!ipa.uk && brit.get(lw)) ipa.uk = brit.get(lw);
    if (!ipa.us && cmu.get(lw)) ipa.us = cmu.get(lw);
    if (!ipa.us && base.legacyIpa) ipa.us = base.legacyIpa;
    if (!ipa.uk && !ipa.us && !ipa.any) {
      // multiword entries from their words (bus stop, all along); -ly adverbs from their adjective (negligently)
      const toks = lw.split(/[\s-]+/).filter(Boolean);
      for (const [dict, key] of [[cmu, 'us'], [brit, 'uk']]) {
        if (toks.length > 1) {
          const parts = toks.map((t) => dict.get(t));
          if (parts.every(Boolean)) ipa[key] = parts.join(' ');
        } else if (/ly$/.test(lw) && [lw.slice(0, -2), lw.replace(/ily$/, 'y'), lw.replace(/ly$/, 'le'), lw.replace(/ally$/, 'al')].some((x) => x.length > 3 && dict.get(x))) {
          const b = [lw.slice(0, -2), lw.replace(/ily$/, 'y'), lw.replace(/ly$/, 'le'), lw.replace(/ally$/, 'al')].find((x) => x.length > 3 && dict.get(x));
          const x = dict.get(b).replace(/l̩$/, 'əl');
          ipa[key] = x + (/l$/.test(x) ? 'i' : 'li');
        } else {
          // affixes and closed compounds: unselfish, gracefulness, chaotically, hairdryer, midfielder
          const g = (w) => dict.get(w);
          let v = null;
          if (/ness$/.test(lw) && (g(lw.slice(0, -4)) || g(lw.slice(0, -5) + 'y'))) v = (g(lw.slice(0, -4)) || g(lw.slice(0, -5) + 'y')) + 'nəs';
          else if (/ically$/.test(lw) && g(lw.slice(0, -4))) v = g(lw.slice(0, -4)) + 'li';
          else if (/^un/.test(lw) && g(lw.slice(2))) v = 'ʌn' + g(lw.slice(2));
          else {
            for (let i = lw.length - 3; i >= 3 && !v; i--) {
              const a1 = g(lw.slice(0, i)), b1 = g(lw.slice(i));
              if (a1 && b1 && zipf(lw.slice(0, i)) >= 3 && zipf(lw.slice(i)) >= 3) v = (/[ˈˌ]/.test(a1) ? a1 : 'ˈ' + a1) + b1.replace(/ˈ/g, 'ˌ');
            }
          }
          if (v) ipa[key] = v;
        }
      }
    }
    if (!ipa.uk && !ipa.us && ipa.any) ipa.us = ipa.any;
    delete ipa.any;

    // ---- forms ----
    let forms = base.forms ? { ...base.forms } : {};
    const fr = (groups.get(primP) || [])[0]?.f || [];
    const bad = (tags) => tags.some((t) => /obsolete|archaic|dialectal|nonstandard|rare|alternative|poetic|dated|misspelling/.test(t));
    const firstForm = (pred) => fr.find(([f, tags]) => f && f !== '-' && pred(tags) && !bad(tags) && (zipf(f) > 0 || /\s/.test(f)))?.[0];
    if (!base.forms) {
      const topTags = ranked.get(primP)?.[0]?.s.t || [];
      const uncountable = topTags.includes('uncountable') && !topTags.includes('countable');
      if (pos === 'noun' && !/\s/.test(lemma) && !uncountable) { const pl = firstForm((t) => t.includes('plural') && !t.includes('singular')); if (pl && pl !== lemma) forms.plural = pl; }
      if (pos === 'verb' || pos === 'phrasal') {
        const third = firstForm((t) => t.includes('third-person') && t.includes('singular'));
        const past = firstForm((t) => t.includes('past') && !t.includes('participle'));
        const pp = firstForm((t) => t.includes('past') && t.includes('participle'));
        const ing = firstForm((t) => (t.includes('present') && t.includes('participle')) || t.includes('gerund'));
        Object.assign(forms, third ? { third } : {}, past ? { past } : {}, pp ? { pp } : {}, ing ? { ing } : {});
      }
      if (pos === 'adj' || pos === 'adv') {
        const c = firstForm((t) => t.includes('comparative')); const s = firstForm((t) => t.includes('superlative'));
        const lyAdv = pos === 'adv' && /ly$/.test(lemma) && goodRecs(lemma.slice(0, -2)).some((r) => r.P === 'adj');
        if (c && !/^more /.test(c) && !lyAdv) forms.comparative = c;
        if (s && !/^most /.test(s) && !lyAdv) forms.superlative = s;
      }
    }
    if (!Object.keys(forms).length) forms = null;

    // ---- register ----
    let register = base.register ? [...base.register] : [];
    if (!base.legacy) {
      const top = ranked.get(primP)?.[0]?.s;
      for (const t of top?.t || []) if (REGISTER[t] && !register.includes(REGISTER[t])) register.push(REGISTER[t]);
    }

    // ---- relation candidates (resolved after all entries exist) ----
    const rel = { syn: [], ant: [], fam: [], related: [], hyper: [], col: [] };
    const top2 = (ranked.get(primP) || []).slice(0, 2);
    // a long alphabetical synonym list is a thesaurus dump cut at some letter (joyous: berserk, bonnie, bright…)
    const dump = (l) => l.length >= 10 || (l.length >= 6 && l.every((w, k) => !k || l[k - 1].toLowerCase() <= w.toLowerCase()));
    top2.forEach((x, i) => { const sl = x.s.syn || []; const dw = dump(sl); for (const s of sl) rel.syn.push([s, dw ? 0.3 : i === 0 ? 2 : 0.8]); for (const a of x.s.ant || []) rel.ant.push([a, i === 0 ? 2 : 0.5]); });
    const op = ow?.[OEWN_POS[pos] || OEWN_POS[primP] || primP];
    const firstSyn = op?.senses?.[0] ? oewn.synsets.get(op.senses[0].synset) : null;
    if (op) {
      op.senses.slice(0, 2).forEach((s, i) => {
        const syn = oewn.synsets.get(s.synset);
        for (const m of syn?.members || []) rel.syn.push([m, i === 0 ? 2.5 : 0.8]);
      });
      for (const s of op.senses.slice(0, 3)) for (const a of s.ant) rel.ant.push([senseKeyLemma(a), 3]);
    }
    if (ow) for (const p of Object.values(ow)) for (const s of p.senses) { for (const d of s.der) rel.fam.push([senseKeyLemma(d), 2]); for (const d of s.per) rel.fam.push([senseKeyLemma(d), 2]); }
    for (const r of recs) {
      for (const d of r.der || []) if (!/\s/.test(d)) rel.fam.push([d, 1]); else rel.col.push(d);
      for (const d of r.ety || []) if (!d.startsWith('-') && !d.endsWith('-')) rel.fam.push([d, 1.5]);
      for (const d of r.rel || []) rel.related.push([d, 1]);
      const mainG = (ranked.get(primP)?.[0]?.s.g || '');
      const forMain = (sense) => !sense || overlap(sense, mainG) >= 0.2;
      for (const [a, thes, sense] of r.ant || []) if (!thes) rel.ant.push([a, forMain(sense) ? 1 : 0.3]);
      for (const [s, thes, sense] of r.syn || []) rel.syn.push([s, thes ? 0.3 : forMain(sense) ? 1 : 0.3]);
    }
    const simplePrim = sp?.get(primP)?.[0];
    if (simplePrim) { for (const s of simplePrim.syn) rel.syn.push([s, 1]); for (const a of simplePrim.ant) rel.ant.push([a, 1.5]); }
    for (const p of posOrder) for (const rr of ruwFor(lemma)?.get(p) || []) {
      for (const [s, si] of rr.syn) rel.syn.push([s, si <= 1 ? 1.5 : 0.5]);
      for (const [a, si] of rr.ant) rel.ant.push([a, si <= 1 ? 2 : 1]);
    }
    if (firstSyn) for (const h of firstSyn.hyper.slice(0, 2)) for (const m of oewn.synsets.get(h)?.members?.slice(0, 2) || []) rel.hyper.push([m, 1]);
    let cluster = 'Разное';
    if (firstSyn) cluster = LEXFILE_RU[firstSyn.lexfile] || cluster;
    else if (FUNC_POS.has(pos)) cluster = 'Служебные слова';
    else if (pos === 'phrase' || pos === 'phrasal') cluster = 'Фразы и выражения';
    else if (ow) { const any = Object.values(ow)[0]?.senses?.[0]; const s = any && oewn.synsets.get(any.synset); if (s) cluster = LEXFILE_RU[s.lexfile] || cluster; }
    if (FUNC_POS.has(pos)) cluster = 'Служебные слова';

    // ---- examples (EN+RU from ru-wikt, EN-only usage examples kept as fallback) ----
    const ruwEx = [];
    for (const p of posOrder.length ? posOrder : [primP]) for (const rr of ruwFor(lemma)?.get(p) || []) for (const s of rr.senses) for (const e of s.ex) {
      if (e.en.length > 120 || e.ru.length > 160 || isSensitive(e.en, lemma) || RU_MAT.test(e.ru)) continue;
      if (/^[а-яё]/.test(e.ru.trim()) || /\bLORD\b|\bGod\b|\bJesus\b/.test(e.en) || /Господ|(^|[^а-яё])Бог(а|у|е|ом)?([^а-яё]|$)|Иисус/.test(e.ru)) continue; // Bible verses, fragments
      if (!/[.!?…]$/.test(e.en.trim()) && e.en.split(' ').length < 5) continue; // fragments like "to run a business"
      ruwEx.push({ en: e.en.trim(), ru: e.ru.trim(), src: 'ruwiktionary' });
    }
    ruwEx.sort((x, y) => isFragment(x.en) - isFragment(y.en));
    const enEx = [];
    for (const x of (ranked.get(primP) || []).slice(0, 4)) for (const t0 of x.s.ex || []) {
      const t = cleanMarkup(t0);
      if (!isSensitive(t, lemma) && t.length <= 120 && t.split(' ').length >= 3) enEx.push({ en: t, src: 'wiktionary' });
    }
    enEx.sort((x, y) => isFragment(x.en) - isFragment(y.en));
    // WordNet usage examples ("he hacked his way through the jungle") for words Tatoeba and Wiktionary lack
    const owEx = [];
    for (const s of (op?.senses || []).slice(0, 3)) for (const t0 of oewn.synsets.get(s.synset)?.ex || []) {
      let t = String(t0).replace(/^["“]|["”]$/g, '').trim();
      if (t.split(' ').length < 5 || t.length > 110 || isSensitive(t, lemma) || /["“”;]/.test(t)) continue;
      const tt = t.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) || [];
      const hf = new Set([lemma.toLowerCase(), ...(lemmaForms.get(lemma.toLowerCase()) || [])]);
      if (/\s/.test(lemma) ? !t.toLowerCase().includes(lemma.toLowerCase()) : !tt.some((w) => hf.has(w))) continue;
      // a clause, not a noun phrase: a subject pronoun or a finite verb ("the crude oil from the well" is skipped)
      if (!/^(i|you|he|she|it|we|they|there|this|that|these|those|his|her|my|our|their|the|a|an)$/.test(tt[0]) ||
        !tt.slice(1).some((w) => /^(is|are|was|were|be|been|has|have|had|will|would|can|could|did|does|do|must|should|may|might|shall|[a-z]{3,}ed|[a-z]{3,}s)$/.test(w))) continue;
      t = t[0].toUpperCase() + t.slice(1);
      if (!/[.!?]$/.test(t)) t += '.';
      owEx.push({ en: t, src: 'wordnet' });
    }

    const srcs = new Set(base.legacy ? ['wordroom'] : []);
    if (recs.length) srcs.add('wiktionary');
    if (ruwFor(lemma)) srcs.add('ruwiktionary');
    if (sp) srcs.add('simplewiktionary');
    if (ow) srcs.add('wordnet');
    if (base.legacy && base.details?.srcs?.includes('tatoeba')) srcs.add('tatoeba');

    return {
      pos, primP, ru, ruPath, llmLevel, ipa, forms, register, rel, cluster, senses, ruwEx, enEx, owEx, srcs,
      oewnFirstLexfile: firstSyn?.lexfile || null,
      colCands: rel.col,
    };
  }

  const overrides = existsSync(OVERRIDES_PATH) ? JSON.parse(readFileSync(OVERRIDES_PATH, 'utf8')) : {};
  const ov = (w) => (Object.hasOwn(overrides, w) && typeof overrides[w] === 'object' ? overrides[w] : null);
  // legacy words; an override touches one only when it says so ({ legacy: true })
  for (const e of legacy) {
    const lex = L.lexicon[e.id] || {};
    const o = ov(e.en);
    if (o?.legacy) { e.ru = o.ru ?? e.ru; e.pos = o.pos ?? e.pos; }
    const a = assemble(e.en, { legacy: true, pos: e.pos, ru: e.ru, forms: e.details.forms, register: e.details.register, legacyIpa: lex.ipa?.[0], details: e.details });
    e.A = a;
    e.zipf = lemmaZipf(e.en);
    entries.push(e);
  }
  // new words
  let order = legacy.length;
  let nOverride = 0;
  for (const c of cands.values()) {
    const li = c.list;
    const o = ov(c.lemma);
    if (o?.drop) { droppedList.push([c.lemma, 'X', 'overrides.json']); continue; }
    if (o) nOverride++;
    const listRows = li ? lists.all.filter((r) => r.head.toLowerCase() === li.head.toLowerCase()) : [];
    const listPosAll = listRows.map((r) => r.pos);
    // a second listed part of speech at most one level above the main one also goes into ru (dislike n. A2 / v. B1)
    const listPosNear = listRows.filter((r) => r.pos !== li.pos && LV(r.level) <= LV(li.level) + 1).map((r) => r.pos);
    const a = assemble(c.lemma, { pos: o?.pos || li?.pos || null, list: !!li, listPosAll, listPosNear, multi: !!c.multi, ru: o?.ru || null, edited: !!o?.ru, z: c.z ?? lemmaZipf(c.lemma), llmOk: !!c.llmOk, inflected: !!c.inflected });
    if (!a) continue;
    const z = c.z ?? lemmaZipf(c.lemma);
    const e = {
      en: c.lemma, pos: a.pos, ru: a.ru, A: a, zipf: z, order: order++,
      lsrc: li ? li.src : 'freq', level: li ? li.level : levelFromZipf(z) || 'C2',
      multi: !!c.multi, inflected: !!c.inflected, ruPath: a.ruPath, zt: c.zt, ox: !!c.ox, compound: !!c.compound,
      variants: li ? [...li.variants] : [],
    };
    entries.push(e);
  }
  log(`  assembled ${entries.length} entries (dropped: no ru ${dropped.noRu}, no sense ${dropped.noSense}); editorial overrides ${nOverride}`);

  // ---------- dictionary index ----------
  for (const e of entries) {
    const k = e.en.toLowerCase();
    const cur = byLemma.get(k);
    if (!cur || (e.en === k && cur.en !== k)) byLemma.set(k, e);
  }
  const inDict = (w) => byLemma.get(String(w).toLowerCase().replace(/_/g, ' '));

  // variants: alternative spellings (colour/color) for answer checking
  // both ways: neighbor is «US spelling of neighbour» in the source, and the headword here is neighbor
  // (only when the word is nothing but a spelling: pal has a life of its own beside Paul)
  const onlySpelling = (w) => !(en.byWord.get(w) || []).some((r) => r.s.some(senseOk));
  const spellings = [...en.altOf].flatMap(([alt, ls]) => [...ls].flatMap((l) => (onlySpelling(alt) ? [[alt, l], [l, alt]] : [[alt, l]])));
  for (const [alt, l] of spellings) {
    if (/\s/.test(alt) || alt !== alt.toLowerCase() || zipf(alt) < 2.5) continue;
    const e = inDict(l);
    if (!e || e.en.toLowerCase() === alt || inDict(alt)) continue;
    if (Math.abs(alt.length - e.en.length) > 2 || alt.slice(0, 2) !== e.en.toLowerCase().slice(0, 2)) continue;
    e.variants = e.variants || [];
    if (!e.variants.includes(alt) && e.variants.length < 4) e.variants.push(alt);
  }

  // ---------- levels: fine difficulty d (spec §1.1), group level, derived-word rule ----------
  step('levels');
  const listLv = { cefrj: new Map(), octanove: new Map() };
  for (const row of lists.all) {
    for (const k of [row.head, ...row.variants].map((x) => x.toLowerCase())) {
      const m = listLv[row.src];
      if (!m.has(k) || LV(row.level) < LV(m.get(k))) m.set(k, row.level);
    }
  }
  // Tatoeba lemma frequency (whole English corpus): surface counts shared between the lemmas that own a form
  const tatLemmaZipf = (lemma) => {
    const lw = lemma.toLowerCase();
    if (/\s/.test(lw)) return 0;
    let sum = corpus.count(lw) * (otherLemmas(lw).some((m) => zipf(m) >= zipf(lw) - 0.5) ? 0.05 : 1);
    for (const f of lemmaForms.get(lw) || []) {
      if (f === lw) continue;
      const c = corpus.count(f);
      if (!c) continue;
      const owners = new Set([...(en.formOf.get(f) || []), ...(lemmatization.get(f) || [])].map((x) => x.toLowerCase()));
      owners.add(lw);
      let denom = 0;
      for (const o of owners) denom += 10 ** zipf(o);
      if ((en.byWord.get(f) || []).some((r) => r.P && r.s.some(senseOk))) denom += 10 ** zipf(f);
      sum += denom > 0 ? c * (10 ** zipf(lw) / denom) : c;
    }
    return sum > 0 ? corpus.zipf(sum) : 0;
  };
  for (const e of entries) {
    const lw = e.en.toLowerCase();
    const keys = [lw, ...(e.variants || []).map((v) => v.toLowerCase())];
    const best = (m) => keys.map((k) => m.get(k)).filter(Boolean).sort((x, y) => LV(x) - LV(y))[0] || null;
    const pick = (rows) => rows.reduce((b2, r) => (b2 == null || LV(r) < LV(b2) ? r : b2), null);
    const ng = ngsl.get(lw);
    const oxl = pick(keys.map((k) => oxfordLevel(oxford, k, e.pos === 'phrasal' ? 'verb' : e.pos)).filter(Boolean));
    const llmRes = e.A?.llmLevel;
    const z = e.zipf || 0;
    e.F = {
      legacy: e.legacy ? e.level : null, cefrj: best(listLv.cefrj), octanove: best(listLv.octanove), oxford: oxl,
      llm: llmRes || null, z, zt: e.zt ?? tatLemmaZipf(e.en), ngslRank: ng?.sfiRank || null, ngslCore: ng?.list === 'NGSL',
    };
    if (e.multi && e.zt != null) { e.F.z = e.zt; }
    // never-listed words: derived words and everyday compounds cannot be easier than their components
    if (!e.F.legacy && !e.F.cefrj && !e.F.octanove && !e.F.oxford) {
      if (e.inflected) e.F.minD = 4;
      else if (e.multi) e.F.minD = e.compound ? 2 : 4;
    }
  }
  if (process.env.DEBUG_FINE) writeFileSync(join(OUT_DIR, 'fine-debug.jsonl'), entries.map((e) => JSON.stringify({ en: e.en, pos: e.pos, multi: !!e.multi, F: e.F, lsrc0: e.lsrc, level0: e.level })).join('\n'));
  const fineInfo = assignLevels(entries, { log });
  // a derived word is not easier than its base (joyous > joy)
  for (const e of entries) {
    if (e.lsrc !== 'freq' || e.F.oxford) continue;
    for (const [d] of e.A.rel.fam) {
      const b = inDict(d);
      if (b && b !== e && b.en.length < e.en.length && e.en.toLowerCase().startsWith(b.en.toLowerCase().slice(0, Math.min(4, b.en.length))) && b.d > e.d) {
        e.d = b.d; e.fine = FINE_LEVELS[Math.min(11, Math.floor(e.d))]; e.level = LEVELS[Math.min(5, Math.floor(e.d / 2))];
      }
    }
  }
  {
    const dist = Object.fromEntries(LEVELS.map((l) => [l, [0, 0]]));
    for (const e of entries) dist[e.level][e.fine.endsWith('+') ? 1 : 0]++;
    log('  fine levels (base/+): ' + LEVELS.map((l) => `${l} ${dist[l][0]}/${dist[l][1]}`).join(', '));
  }

  // ---------- ids (stable, ids.lock.json) ----------
  const lock = existsSync(LOCK_PATH) ? JSON.parse(readFileSync(LOCK_PATH, 'utf8')) : {};
  const usedIds = new Set(legacy.map((e) => e.id));
  for (const e of entries) {
    if (e.legacy) continue;
    let id = Object.hasOwn(lock, e.en) ? lock[e.en] : null; // never read inherited keys ("constructor")
    if (!id) {
      id = `${e.level}:${e.en}`;
      lock[e.en] = id;
    }
    if (usedIds.has(id)) throw new Error('duplicate id ' + id);
    usedIds.add(id);
    e.id = id;
  }
  // word ids first (flat, sorted), then the sections «@colloc» and «@phrasal» (new ids of collocations and phrasal verbs)
  const writeLock = () => {
    const lines = Object.keys(lock).filter((k) => !k.startsWith('@')).sort().map((k) => JSON.stringify(k) + ': ' + JSON.stringify(lock[k]));
    for (const sec of Object.keys(lock).filter((k) => k.startsWith('@')).sort()) {
      const o = lock[sec];
      lines.push(JSON.stringify(sec) + ': {\n' + Object.keys(o).sort().map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(o[k])).join(',\n') + '\n}');
    }
    writeFileSync(LOCK_PATH, '{\n' + lines.join(',\n') + '\n}\n');
  };
  writeLock();

  // ---------- examples from Tatoeba ----------
  step('examples');
  const levelOfTok = new Map();
  for (const [k, e] of byLemma) levelOfTok.set(k, LV(e.level));
  const tokLevel = (tok) => {
    const lt = tok.toLowerCase();
    if (levelOfTok.has(lt)) return levelOfTok.get(lt);
    let best = 9;
    for (const m of [...(en.formOf.get(lt) || []), ...(lemmatization.get(lt) || [])]) { const l = levelOfTok.get(m.toLowerCase()); if (l != null && l < best) best = l; }
    if (best === 9 && /^[A-Z]/.test(tok)) return 0; // names
    return best === 9 ? 6 : best;
  };
  const usedSentence = new Map();
  // stems of the word's Russian translations; an example "agrees" when its Russian side contains one
  const ruStems = (ru) => ru.toLowerCase().replace(/ё/g, 'е').replace(/\(.*?\)/g, ' ').split(/[;,]/)
    .map((v) => v.split(/[^а-я-]+/).filter((w) => w.length >= 3 && !RU_FUNC.has(w)).map(ruStem)).filter((x) => x.length);
  const ruAgrees = (text, stems) => { const t = ' ' + text.toLowerCase().replace(/ё/g, 'е'); return stems.some((v) => v.every((st) => t.includes(' ' + st) || t.includes('-' + st))); };
  function tatoebaFor(e, max) {
    const p = postings.get(e.en);
    if (!p) return [];
    const target = LV(e.level);
    const headForms = new Set([e.en.toLowerCase(), ...(lemmaForms.get(e.en.toLowerCase()) || [])]);
    const scored = [];
    const ruSt = ruStems(e.ru);
    const stride = Math.max(1, Math.floor(p.length / 1500));
    for (let k = 0; k < p.length; k += stride) {
      const i = p[k];
      const s = pairs[i];
      if (s.en.length > 110 || s.ru.length > 140 || s.ru.length < 2) continue;
      if (isSensitive(s.en, e.en) || unsuitable(s.en) || RU_MAT.test(s.ru)) continue;
      const t = sentToks[i];
      let hard = 0;
      for (const tok of t) if (!headForms.has(tok.toLowerCase()) && tokLevel(tok) > target) hard++;
      let sc = -Math.abs(t.length - 8) * 0.25 - hard * 1.3;
      if (t.length < 4) sc -= 1.5;
      if (s.natEn) sc += 0.8;
      if (s.natRu) sc += 0.4;
      if (mentionsTomMary(s.en)) sc -= 1.6;
      if (ruAgrees(s.ru, ruSt)) sc += 1.5;
      sc -= (usedSentence.get(i) || 0) * 0.8;
      scored.push([sc, i]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    const out = [];
    const starts = new Set();
    for (const [, i] of scored) {
      const s = pairs[i];
      const st = sentToks[i].slice(0, 3).join(' ').toLowerCase();
      if (starts.has(st)) continue;
      starts.add(st);
      usedSentence.set(i, (usedSentence.get(i) || 0) + 1);
      out.push({ en: s.en, ru: s.ru, src: 'tatoeba', sid: s.id, ...(s.author ? { author: s.author } : {}), ruSid: s.ruId, ...(s.ruAuthor ? { ruAuthor: s.ruAuthor } : {}) });
      if (out.length >= max) break;
    }
    return out;
  }

  // ---------- details ----------
  step('details');
  const posCache = new Map();
  const posOf = (w) => {
    if (posCache.has(w)) return posCache.get(w);
    const s = new Set((en.byWord.get(w) || []).filter((r) => r.P && r.s.some(senseOk)).map((r) => r.P));
    for (const p of Object.keys(oewnFor(w) || {})) s.add(p);
    posCache.set(w, s);
    return s;
  };
  // word family must be transparent to a learner: joy -> joyous, weigh -> outweigh, begin -> beginner;
  // not banal -> ban, moa -> moan, fare -> welfare
  const FAM_SUFFIX = /^(s|es|er|ers|or|y|ly|ily|ful|less|ous|ness|ish|ing|ed|d|en|ment|ity|ty|ive|ion|tion|ation|able|ible|ist|ism|ize|ise|al|ally|ical|ic|ance|ence|ant|ent|ship|hood|dom|ward|wards|ee|ess)/;
  const FAM_PREFIX = /^(un|in|im|il|ir|dis|re|mis|over|under|out|non|pre|en|em|be|co|counter|inter|super|sub|anti|de|fore|up|self-)$/;
  const sameStem = (a, b) => {
    const x = a.toLowerCase(), y = b.toLowerCase();
    const [s, l] = x.length < y.length ? [x, y] : [y, x];
    let i = 0;
    while (i < s.length && s[i] === l[i]) i++;
    if (s.length <= 3) return l.startsWith(s) && /^(s|er|ers|y|ly|ful|less|ous|ness|ish|ing|ed|ty|en)$/.test(l.slice(s.length));
    if (i >= 5 || (i >= 4 && i >= s.length - 2)) return true; // decide/decision, happy/happiness
    if (i === 4 && FAM_SUFFIX.test(l.slice(4))) return true;
    const core = s.replace(/[ey]$/, '');
    const k = l.indexOf(core);
    return k > 0 && FAM_PREFIX.test(l.slice(0, k));
  };
  const resolveList = (cands, max, self, { needDict = true, minZ = 3.0, minScore = 0, pos = null, stem = false, noFunc = false, floorZ = 0 } = {}) => {
    const score = new Map();
    for (const [w, sc] of cands) {
      const s = String(w).replace(/_/g, ' ').trim();
      if (!s || s.toLowerCase() === self.toLowerCase() || /[()[\]{}:;,/]/.test(s) || /^Thesaurus/i.test(s)) continue;
      const d = inDict(s);
      if (needDict && !d) continue;
      if (noFunc && d && FUNC_POS.has(d.pos)) continue; // persecution -> "per"
      if (floorZ && zipf(s) < floorZ) continue; // mend -> "bushel"
      if (!d && (zipf(s) < minZ || /\s/.test(s) || s !== s.toLowerCase())) continue;
      if (s.length < 3 && (!d || FUNC_POS.has(d.pos))) continue; // overweight -> "un"
      if (!d && (!posOf(s).size || !oewnFor(s))) continue; // not a current English word: "und" (German), baxter (archaic)
      if (stem && !sameStem(s, self)) continue;
      const key = d ? d.en : s;
      score.set(key, (score.get(key) || 0) + sc);
    }
    return [...score.entries()].filter((x) => x[1] >= minScore)
      .filter((x) => { if (!pos) return true; const ps = posOf(x[0]); return !ps.size || ps.has(pos) || (pos === 'adj' && ps.has('adv')); })
      .sort((a, b) => b[1] - a[1] || zipf(b[0]) - zipf(a[0])).slice(0, max).map((x) => x[0]);
  };
  const ARCHAIC = /\b(ye|thee|thou|thy|thine|hath|doth|shalt|unto|wilt|[a-z]+eth)\b/i;
  const exOk = (x, e) => {
    if (ARCHAIC.test(x.en) || x.en.length > 110) return false;
    const t = toks(x.en);
    if (t.length < 3 || t.length > 18) return false;
    const headForms = new Set([e.en.toLowerCase(), ...(lemmaForms.get(e.en.toLowerCase()) || [])]);
    let hard = 0;
    for (const tok of t) if (!headForms.has(tok.toLowerCase()) && tokLevel(tok) > LV(e.level)) hard++;
    return hard <= (LV(e.level) <= 3 ? 2 : 4);
  };
  const exKey = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
  for (const e of entries) {
    const a = e.A;
    const d = {};
    const ipa = {};
    if (a.ipa.uk) ipa.uk = broadIpa(a.ipa.uk, e.en);
    if (a.ipa.us) ipa.us = broadIpa(a.ipa.us, e.en);
    if (Object.keys(ipa).length) d.ipa = ipa;
    e.ipa = ipa.us || ipa.uk || '';
    d.senses = a.senses;
    // examples
    let ex = e.legacy ? [...(e.details.examples || [])] : [];
    const seen = new Set(ex.map((x) => exKey(x.en)));
    const addEx = (x) => { if (!seen.has(exKey(x.en))) { seen.add(exKey(x.en)); ex.push(x); } };
    const want = e.legacy ? 4 : 4;
    const withRu = () => ex.filter((x) => x.ru).length;
    for (const x of a.ruwEx) { if (ex.length >= want + 1 || withRu() >= want) break; if (exOk(x, e)) addEx(x); }
    if (withRu() < 3 && ex.length < 6) for (const x of tatoebaFor(e, 3 - withRu() + 1)) { if (withRu() >= 3 || ex.length >= 6) break; addEx(x); }
    // English-only fallbacks: Wiktionary sentences, then WordNet sentences, then Wiktionary phrases ("a phantom limb")
    const enSent = a.enEx.filter((x) => !isFragment(x.en)), enFrag = a.enEx.filter((x) => isFragment(x.en));
    if (ex.length < 2) for (const x of enSent) { if (ex.length >= 3) break; if (!ARCHAIC.test(x.en)) addEx(x); }
    if (ex.length < 2) for (const x of a.owEx) { if (ex.length >= 2) break; if (exOk(x, e)) addEx(x); }
    if (ex.length < 2) for (const x of enFrag) { if (ex.length >= 2) break; if (!ARCHAIC.test(x.en) && x.en.split(' ').length >= 3) addEx(x); }
    ex = ex.slice(0, 6);
    if (ex.length) d.examples = ex;
    if (ex.some((x) => x.src === 'tatoeba')) a.srcs.add('tatoeba');
    // card example
    if (!e.legacy) {
      const st = ruStems(e.ru);
      const cardScore = (x) => (x.ru ? 3 : 0) + (isFragment(x.en) ? 0 : 2) + (x.ru && ruAgrees(x.ru, st) ? 2 : 0) - (mentionsTomMary(x.en) ? 1.5 : 0) - (x.en.length > 90 ? 2 : 0);
      const c = ex.filter((x) => toks(x.en).length >= 4 && x.en.length <= 110).sort((x, y) => cardScore(y) - cardScore(x))[0];
      if (c) { e.ex = c.en; if (c.ru) e.exRu = c.ru; }
    } else if (!e.ex && ex[0]) { e.ex = ex[0].en; if (ex[0].ru) e.exRu = ex[0].ru; }
    // relations
    const legacyD = e.legacy ? e.details : {};
    const synScore = new Map();
    for (const [w, sc] of a.rel.syn) synScore.set(String(w).toLowerCase(), (synScore.get(String(w).toLowerCase()) || 0) + sc);
    if (DEBUG.has(e.en)) log("DEBUG syn", e.en, JSON.stringify(a.rel.syn).slice(0, 600), "fam", JSON.stringify(a.rel.fam).slice(0, 300));
    const confirmed = new Set([...synScore].filter(([, sc]) => sc >= 1.5).map(([w]) => w));
    const legacySyn = (legacyD.synonyms || []).filter((s) => confirmed.has(s.toLowerCase()) || (inDict(s) && a.rel.syn.length === 0));
    const syn = [...new Set([...legacySyn, ...resolveList(a.rel.syn, 6, e.en, { needDict: false, minZ: 3.5, minScore: 1.5, pos: a.primP, floorZ: e.zipf >= 3.2 ? 2.7 : 0 })])].filter((s) => s.toLowerCase() !== e.en.toLowerCase()).slice(0, 6);
    const ant = [...new Set([...(legacyD.antonyms || []), ...resolveList(a.rel.ant, 4, e.en, { needDict: false, minZ: 3.0, minScore: 1, pos: a.primP })])].slice(0, 4);
    const famLegacy = legacyD.family || [];
    const fam = [...new Set([...famLegacy, ...resolveList(a.rel.fam, 8, e.en, { needDict: true, stem: true, noFunc: true })])].filter((s) => !syn.includes(s) && s.toLowerCase() !== e.en.toLowerCase()).slice(0, 8);
    const related = resolveList(a.rel.related, 4, e.en).filter((s) => !syn.includes(s) && !fam.includes(s) && !ant.includes(s));
    if (syn.length) d.synonyms = syn;
    if (ant.length) d.antonyms = ant;
    if (fam.length) d.family = fam;
    if (related.length) d.related = related;
    let col = legacyD.collocations || [];
    if (!col.length) {
      col = [...new Set(a.colCands)].filter((c) => c.toLowerCase().split(' ').includes(e.en.toLowerCase()) && c.split(' ').length <= 3 && c === c.toLowerCase() && c.split(' ').every((t) => zipf(t) >= 3.5))
        .sort((x, y) => phraseZipf(freq, y) - phraseZipf(freq, x)).slice(0, 4);
    }
    if (col.length) d.collocations = col;
    if (legacyD.confusing) d.confusing = legacyD.confusing;
    if (a.register.length) d.register = a.register;
    if (a.forms) d.forms = a.forms;
    d.srcs = [...a.srcs];
    e.details = d;
    e.hyper = resolveList(a.rel.hyper, 2, e.en);
    e.cluster = a.cluster;
    e.audio = e.audio || (Object.hasOwn(L.audio.byText, normKey(e.en)) ? L.audio.byText[normKey(e.en)] : undefined);
    if (e.variants && !e.variants.length) delete e.variants;
  }

  // ---------- v3: phrasal verbs, collocations, relations, forms, gloss, LLM work lists ----------
  step('v3 data');
  log(`  headlines after the learner's senses: ${applyHeadlines(entries)} changed`);
  const ipaFor = (text) => {
    const t = text.toLowerCase().split(/\s+/);
    for (const dict of [cmu, brit]) { const parts = t.map((x) => dict.get(x)); if (parts.every(Boolean)) return parts.join(' '); }
    return null;
  };
  const v3 = await buildV3({ log, entries, L, en, corpus, pairs, lemmaForms, lemmatization, freq, results, requests, lock, inDict, oewn, ipaFor, caps: REQUEST_CAPS });
  log(`  reviewed levels: ${reviewLevels(entries)} changed`);
  const added = addSupplement({ entries, byLemma, lock, usedIds, v3, freq, anchors: fineInfo.anchors, ipaFor, spellings: spellings.filter(([alt]) => zipf(alt) >= 2.5), lemmaForms });
  log(`  lesson supplement: ${added} new headwords`);
  // Lesson words enter after the main relation pass. Apply their reviewed definitions too.
  if (added) applyEnrich({ entries: entries.slice(-added), results, log });
  writeLock();

  // ---------- rank, layout, graph ----------
  step('graph');
  assignRanks(entries);
  const byLevel = layoutLevels(entries);
  const nodes = LEVELS.flatMap((l) => byLevel[l]);
  const resolveId = (s) => inDict(s)?.id;
  const edges = relationEdges(entries, resolveId);
  for (const e of entries) for (const h of e.hyper) { const t = resolveId(h); if (t && t !== e.id) edges.push([e.id, t, 'hypernym']); }
  const graph = buildGraph(nodes, edges, { log, maxEdges: 220000 });

  // ---------- placement ----------
  step('placement');
  const heads = new Set();
  for await (const line of readLines(EN_HEADWORDS)) heads.add(line);
  for (const k of freq.keys()) heads.add(k);
  for (const k of lemmatization.keys()) heads.add(k.toLowerCase());
  for (const e of entries) heads.add(e.en.toLowerCase());
  for (const r of lists.all) { heads.add(r.head.toLowerCase()); for (const v of r.variants) heads.add(v.toLowerCase()); }
  for (const k of simple.keys()) heads.add(k.toLowerCase());
  for (const k of ruw.keys()) heads.add(k.toLowerCase());
  const isKnown = (w) => [w, w + 's', w + 'e', w + 'es', w.replace(/e$/, ''), w.replace(/(s|es|ed|er|ing|ly|y)$/, '')].some((x) => heads.has(x));
  const placement = buildPlacementV3(byLevel, isKnown, {
    ruOk: (r) => ruZipf(freqRu, r) >= 3.0, collocRows: v3.collocRows,
    // the words of the calibration pilot must not be known from the placement test
    exclude: new Set(Object.values(pilotForms).flat().map(([text]) => text.match(/\[(.+?)\]/)?.[1].toLowerCase())),
    phrasal: v3.phrasal.entries.map((p) => ({ id: p.id, en: p.en, ru: p.ru, level: p.level, fine: p.fine, d: p.d })),
  });

  // ---------- write ----------
  step('write');
  tidyEntries(entries, v3.colloc, log);
  sweepExamples(entries, v3.colloc, log);
  const suspects = sortExamplesByPos(entries, log);
  markSoundalikes(entries, log);
  finishSenses(entries, { formsOf, ruOf: (w) => inDict(w)?.ru, levelOf: (w) => [w, w.replace(/s$/, ''), w.replace(/(es|ed|ing)$/, ''), w.replace(/(ed|ing)$/, 'e'), w.replace(/ies$|ied$/, 'y'), w.replace(/(.)\1(ed|ing)$/, '$1')].map((x) => inDict(x)?.level).filter(Boolean).sort()[0] ?? null, log });
  const review = entries.filter((e) => e.lsrc === 'cefrj' || e.lsrc === 'octanove').filter((e) => e.A.ruPath !== 'scored')
    .map((e) => [e.level, e.en, e.pos, e.A.ruPath, e.ru].join('\t'));
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, 'review-pos.tsv'), suspects.map((r) => r.join('\t')).join('\n') + '\n');
  writeFileSync(join(OUT_DIR, 'review-list.tsv'), review.join('\n') + '\n');
  for (const e of entries) { delete e.A; delete e.F; }
  const extras = legacyExtras(L);
  extras.phrasal = v3.phrasal;
  const openable = new Set([...entries.map((e) => termKey(e.en)), ...Object.keys(v3.forms || {}).map(termKey),
    ...v3.phrasal.entries.map((p) => termKey(p.en)), ...v3.colloc.rows.map((r) => termKey(r[v3.colloc.fields.indexOf('en')]))]);
  const cleaned = cleanRelated(entries, (k) => openable.has(k));
  log(`  related words removed: ${cleaned.rude} rude, ${cleaned.dead} without a translation or an entry`);
  const rest = buildExtraGloss(entries, (k) => openable.has(k), { ipaFor });
  log(`  related words without an entry: ${Object.keys(rest.extra).length} with a translation, ${rest.missing.length} without`);
  writeFileSync(join(OUT_DIR, 'extra-missing.tsv'), rest.missing.map((r) => r.join('\t')).join('\n') + '\n');
  const { manifest, sizes, removed } = writeData({
    byLevel, graph, placement, sources: SOURCES, ...extras,
    extra: { colloc: v3.colloc, rel: v3.rel, forms: v3.forms, gloss: v3.gloss, extra: rest.extra },
    lessons: (put) => buildLessons(put, log),
    exams: (put) => buildExams(put, log),
    reading: (put) => buildReading(put, log),
    prepositions: loadPrepositions(log),
    counts: { phrasal: extras.phrasal.entries.length, images: extras.images.entries.length, colloc: v3.colloc.rows.length },
  });
  writeLicenses(SOURCES);
  const seed = await writeSeed(byLevel);
  mkdirSync(OUT_DIR, { recursive: true });
  const stats = { version: manifest.version, counts: manifest.counts, lsrc: {}, byLevelLsrc: {}, dropped, sizes, removed: removed.length, timings: {} };
  for (const e of entries) {
    stats.lsrc[e.lsrc] = (stats.lsrc[e.lsrc] || 0) + 1;
    const k = `${e.level}/${e.lsrc}`;
    stats.byLevelLsrc[k] = (stats.byLevelLsrc[k] || 0) + 1;
  }
  const names = Object.keys(T);
  names.forEach((n, i) => { stats.timings[n] = (((T[names[i + 1]] || Date.now()) - T[n]) / 1000).toFixed(1) + ' s'; });
  writeFileSync(join(OUT_DIR, 'build-stats.json'), JSON.stringify(stats, null, 1));
  writeFileSync(join(OUT_DIR, 'dropped.tsv'), droppedList.map((r) => r.join('\t')).join('\n'));
  const total = Object.values(sizes).reduce((x, y) => x + y, 0);
  log('counts', JSON.stringify(manifest.counts));
  log('lsrc', JSON.stringify(stats.lsrc));
  log(`placement items ${placement.items.length}, pseudo ${placement.pseudo.length}`);
  log(`data ${(total / 1048576).toFixed(2)} MB in ${Object.keys(sizes).length} files; removed ${removed.length} stale; seed ${seed.n} rows`);
  log('timings', JSON.stringify(stats.timings));
  log('agent requests (candidates)', JSON.stringify(requests.counts()));
  if (args.includes('--write-requests')) requests.write({ log, caps: REQUEST_CAPS });
}
