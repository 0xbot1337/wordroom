// A talk with free answers: the partner speaks, the learner writes or says the line, common mistakes are explained after
// each answer and collected for a short exercise at the end. Checked: whether the task of the line is met (key words)
// and the rules of lib/writing-hints.js. Nothing is sent anywhere.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Volume2 } from 'lucide-preact';
import { Button, Chip, IconButton, Textarea } from '../../components/index.js';
import { hintKind } from '../../lib/hint-kinds.js';
import { playSentence, stop } from '../../lib/speech.js';
import { logSlips } from '../../lib/study.js';
import { lemmaCandidates } from '../../lib/glossary.js';
import { DRILLS } from '../../lib/drill-bank.js';
import Recorder from '../../views/speaking/Recorder.jsx';
import { Quiz } from './Quiz.jsx';
import { shuffle } from '../text.js';
import { Line, hintsFor, useLang, useVoices } from './lang.jsx';
import './kit.css';

/** Is a phrase in the text, in any form of its first word? */
export function hasPhrase(text, phrase) {
  const words = String(text).toLowerCase().replace(/’/g, "'").match(/[a-zäöüß']+/g) ?? [];
  const goal = phrase.toLowerCase().replace(/’/g, "'").match(/[a-zäöüß']+/g) ?? [];
  return goal.length > 0 && words.some((_, i) => goal.every((g, j) => { const w = words[i + j]; return w && (w === g || lemmaCandidates(w).includes(g)); }));
}
/** 'ok' | 'short' | 'off' (the task of the line is not met) */
export function checkReply(text, need) {
  const words = String(text).match(/[A-Za-zÄÖÜäöüß’']+/g) ?? [];
  if (words.length < 2) return 'short';
  return !need || new RegExp(need, 'i').test(text) ? 'ok' : 'off';
}

export function Fixes({ hints }) {
  const lang = useLang();
  if (!hints.length) return null;
  return (
    <ul class="kit-fixes">
      {hints.map((h) => <li key={h.at + h.text}><mark lang={lang}>{h.text}</mark>{h.better && <> → <strong lang={lang}>{h.better}</strong></>}<br /><span class="muted">{h.why}</span></li>)}
    </ul>
  );
}
/** Up to six exercises on the kinds of mistakes made. */
export const drillsFor = (kinds, n = 6) => {
  const own = [...new Set(kinds)].filter((k) => DRILLS[k]);
  return own.flatMap((k) => shuffle(DRILLS[k].tasks).slice(0, Math.max(2, Math.floor(n / own.length))).map((t) => ({ ...t, kind: k }))).slice(0, n);
};

export function Talk({ talk, words = [], onDone }) {
  const lang = useLang(), voices = useVoices();
  const [at, go] = useState(0), [text, write] = useState(''), [state, set] = useState(null), [tries, count] = useState(0);
  const [log, keep] = useState([]); // [{ who, text, hints }]
  const [stage, move] = useState('talk'); // talk | end | drill
  const started = useRef(Date.now()), foot = useRef(null);
  const turn = talk.turns[at];
  const said = log.filter((l) => l.who === 'me').map((l) => l.text).join(' ');
  const hints = log.flatMap((l) => l.hints ?? []);
  const say = (line) => { void playSentence(line, { selectedVoice: lang === 'en' ? undefined : voices[0]?.voice, onError: () => {} }); };
  useEffect(() => { if (turn && voices.length) say(turn[0]); return () => stop(); }, [at]);
  useEffect(() => { foot.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }, [log.length, state]);

  const send = () => {
    const verdict = checkReply(text, turn[2]);
    if (verdict !== 'ok') { set(verdict); count(tries + 1); return; }
    accept(text.trim());
  };
  const accept = (mine) => {
    const found = hintsFor(lang, mine);
    if (found.length && lang === 'en') logSlips(found.map((h) => hintKind(h.why)));
    keep([...log, { who: 'them', text: turn[0] }, { who: 'me', text: mine, hints: found, model: turn[4] }]);
    write(''); set(null); count(0);
    if (at + 1 < talk.turns.length) go(at + 1);
    else move('end');
  };
  const finish = () => onDone?.({ ms: Date.now() - started.current, turns: log.filter((l) => l.who === 'me').length, slips: hints.length });
  const tasks = useRef(null);
  if (stage === 'drill') {
    tasks.current ??= drillsFor(hints.map((h) => hintKind(h.why)));
    return <div class="kit"><h2>Упражнение по твоим ошибкам</h2><Quiz tasks={tasks.current} label="Задание" onDone={finish} doneLabel="Закончить" /></div>;
  }
  return (
    <div class="kit kit-chat">
      {words.length > 0 && <div class="kit-words" aria-label="Слова темы">{words.map((w) => <Chip key={w} size="s" tone={hasPhrase(`${said} ${text}`, w) ? 'good' : undefined}><span lang={lang}>{w}</span></Chip>)}</div>}
      {log.map((l, i) => (
        <div key={i} class={`kit-bubble kit-bubble--${l.who}`}>
          <Line as="p" text={l.text} />
          {l.who === 'me' && (l.hints.length > 0
            ? <Fixes hints={l.hints} />
            : <p class="muted kit-ok">Частых ошибок не видно.</p>)}
          {l.model && l.model !== l.text && <details><summary>Как ещё можно сказать</summary><p lang={lang}>{l.model}</p></details>}
        </div>
      ))}
      {stage === 'talk' && turn && (
        <>
          <div class="kit-bubble kit-bubble--them">
            <IconButton icon={Volume2} label="Послушать реплику" onClick={() => say(turn[0])} />
            <Line as="p" text={turn[0]} />
          </div>
          {state && <div class="kit-bubble kit-bubble--them" role="status"><p lang={lang}>{state === 'off' ? turn[3] : lang === 'de' ? 'Kannst du etwas mehr sagen?' : 'Could you say a little more, please?'}</p></div>}
          <div class="kit-reply">
            <p><strong>Твоя реплика.</strong> {turn[1]}</p>
            <Textarea lang={lang} rows={2} maxLength={400} aria-label="Твоя реплика" value={text} placeholder={lang === 'de' ? 'Deine Antwort…' : 'Write your answer…'} onInput={(e) => { write(e.currentTarget.value); set(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (text.trim()) send(); } }} />
            <div class="row">
              <Button disabled={!text.trim()} onClick={send}>Ответить</Button>
              {tries > 0 && text.trim() && <Button variant="secondary" onClick={() => accept(text.trim())}>Оставить так</Button>}
              {tries > 0 && <Button variant="ghost" onClick={() => write(turn[4])}>Подсказать ответ</Button>}
            </div>
            <details class="kit-more"><summary>Сказать вслух</summary><Recorder key={at} prompt={turn[1]} /></details>
          </div>
        </>
      )}
      {stage === 'end' && (
        <div class="kit-end" role="status">
          <div class="kit-bubble kit-bubble--them"><p lang={lang}>{talk.end}</p></div>
          <h2>Разговор закончен</h2>
          <p>{hints.length ? `Мест, которые стоит проверить: ${hints.length}. Они отмечены в твоих репликах.` : 'Частых ошибок в репликах не нашлось. Проверка знает не всё, поэтому сравни свои ответы с примерами.'}</p>
          {words.length > 0 && <p>Слов темы в разговоре: {words.filter((w) => hasPhrase(said, w)).length} из {words.length}.</p>}
          <div class="row">
            {hints.length > 0 && lang === 'en' && <Button onClick={() => move('drill')}>Короткое упражнение по ошибкам</Button>}
            <Button variant={hints.length && lang === 'en' ? 'secondary' : 'primary'} onClick={finish}>Закончить</Button>
          </div>
        </div>
      )}
      <div ref={foot} />
    </div>
  );
}
