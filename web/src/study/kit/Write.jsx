// A writing task: draft on the device, phrases to use, a check by kinds of mistakes and a sample answer.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Button, Chip, Textarea } from '../../components/index.js';
import { hintKind } from '../../lib/hint-kinds.js';
import { KINDS } from '../../lib/slips.js';
import { logSlips, recordActivity } from '../../lib/study.js';
import { drillsFor, Fixes, hasPhrase } from './Talk.jsx';
import { Quiz } from './Quiz.jsx';
import { hintsFor, useLang } from './lang.jsx';
import './kit.css';

const COMMON = new Set('about after again also always another because been before being both could does done each even every first from give have having here into just know like little many more most much must need never only other over people same should some such than that their them then there these they thing things this those time under very want well were what when where which while will with would your yours really'.split(' '));
/** Words used four times and more, without the common ones. */
export function repeats(text) {
  const n = new Map();
  for (const w of text.toLowerCase().match(/[a-z]{4,}/g) ?? []) if (!COMMON.has(w)) n.set(w, (n.get(w) ?? 0) + 1);
  return [...n].filter(([, c]) => c >= 4).sort((a, b) => b[1] - a[1]).slice(0, 4);
}
const CONTRACTED = /\b\w+(?:n't|'re|'ve|'ll|'m)\b/gi;
/** What the rules of the site can say about the style of a formal text. */
export function styleNotes(text, formal) {
  const out = [], plain = text.replace(/[’‘]/g, "'");
  for (const [w, c] of repeats(plain)) out.push(`Слово «${w}» встречается ${c} раза и больше. Часть повторов можно заменить синонимом или местоимением.`);
  const long = (plain.match(/[^.!?]+[.!?]*/g) ?? []).filter((s) => (s.match(/\S+/g) ?? []).length > 35).length;
  if (long) out.push('Есть предложение длиннее 35 слов. Раздели его: так легче уследить за мыслью и порядком слов.');
  if (formal) {
    const short = [...new Set(plain.match(CONTRACTED) ?? [])];
    if (short.length) out.push(`В официальном тексте формы пишут полностью: ${short.slice(0, 3).join(', ')}.`);
    if (/\b(gonna|wanna|kids|stuff|guys|a lot of|lots of|awesome|okay)\b/i.test(plain)) out.push('Есть разговорные слова. В официальном тексте вместо a lot of пишут many или much, вместо kids пишут children.');
  }
  if (/\bvery (good|bad|big|small|tired|happy|important|interesting|difficult)\b/i.test(plain)) out.push('Вместо very с прилагательным часто есть одно точное слово: very tired значит exhausted, very big значит huge.');
  return out;
}

export function Write({ id, task, phrases = [], min = 30, formal = false, model, points = [], onDone }) {
  const lang = useLang(), key = `wr-draft-${id}`;
  const [text, write] = useState(() => { try { return localStorage.getItem(key) ?? ''; } catch { return ''; } });
  const [result, check] = useState(null), [drill, start] = useState(null);
  const began = useRef(Date.now()), saved = useRef(false);
  useEffect(() => { try { if (text) localStorage.setItem(key, text); else localStorage.removeItem(key); } catch { /* private mode */ } }, [text]);
  const words = (text.match(/[A-Za-zÄÖÜäöüß’'-]+/g) ?? []).length;
  const sentences = (text.match(/[^.!?\n]+[.!?]*/g) ?? []).filter((s) => /[a-z]/i.test(s)).length;
  const run = () => {
    const hints = hintsFor(lang, text, 30);
    check({ hints, style: lang === 'en' ? styleNotes(text, formal) : [], of: text });
    if (!saved.current && lang === 'en') {
      saved.current = true;
      if (hints.length) logSlips(hints.map((h) => hintKind(h.why)));
      recordActivity(Date.now() - began.current, { skill: 'writing', amount: sentences });
    }
  };
  if (drill) return <Quiz tasks={drill} label="Упражнение по ошибкам" doneLabel="К тексту" onDone={() => start(null)} />;
  const groups = new Map();
  for (const h of result?.hints ?? []) { const k = lang === 'en' ? hintKind(h.why) : 'all'; groups.set(k, [...(groups.get(k) ?? []), h]); }
  return (
    <div class="kit kit-write">
      <p class="kit-task">{task}</p>
      {phrases.length > 0 && <div class="kit-words" aria-label="Слова для текста">{phrases.map((w) => <Chip key={w} size="s" tone={hasPhrase(text, w) ? 'good' : undefined}><span lang={lang}>{w}</span></Chip>)}</div>}
      {points.length > 0 && <details class="kit-more"><summary>План</summary><ul>{points.map((p) => <li key={p}>{p}</li>)}</ul></details>}
      <Textarea lang={lang} rows={9} maxLength={6000} aria-label="Твой текст" value={text} placeholder={lang === 'de' ? 'Schreib hier…' : 'Start writing…'} onInput={(e) => write(e.currentTarget.value)} />
      <p class="muted">{words} из {min} слов · черновик хранится на этом устройстве</p>
      <div class="row">
        <Button disabled={words < Math.min(8, min)} onClick={run}>{result ? 'Проверить ещё раз' : 'Проверить'}</Button>
        {result && model && <details class="kit-more"><summary>Пример ответа</summary>{model.split('\n\n').map((p) => <p key={p} lang={lang}>{p}</p>)}</details>}
      </div>
      {result && (
        <div class="kit-result" role="status">
          {result.of !== text && <p class="muted">Текст изменился после проверки.</p>}
          {words < min && <p>Пока меньше {min} слов. Добавь пример, причину или подробность.</p>}
          {!result.hints.length && <p><strong>Частых ошибок не нашлось.</strong> Проверка знает частые ошибки русскоговорящих, но не видит смысла и редких случаев.</p>}
          {[...groups].map(([k, list]) => <section key={k}><h3>{KINDS[k]?.label ?? 'Стоит проверить'}</h3><Fixes hints={list} /></section>)}
          {result.style.length > 0 && <section><h3>Стиль</h3><ul>{result.style.map((s) => <li key={s}>{s}</li>)}</ul></section>}
          <section><h3>Перечитай и проверь</h3><ul><li>Есть ли ответ на каждую часть задания?</li><li>Стоит ли глагол в нужном времени в каждом предложении?</li><li>Понятно ли, кого значат местоимения?</li></ul></section>
          <div class="row">
            {groups.size > 0 && lang === 'en' && <Button variant="secondary" onClick={() => start(drillsFor([...groups.keys()]))}>Упражнение по этим ошибкам</Button>}
            {onDone && <Button onClick={() => onDone(result)}>Готово</Button>}
          </div>
        </div>
      )}
    </div>
  );
}
