// Recordings of the exam section: a text read by device voices, one voice for women and one for men.
// The text itself stays hidden until the learner has answered.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Square, Volume2 } from 'lucide-preact';
import { Button, GlossText } from '../../components/index.js';
import { deviceVoices, playSentence, stop } from '../../lib/speech.js';

const NAMES = {
  f: /female|zira|aria|jenny|michelle|samantha|susan|hazel|libby|sonia|emma|ava\b|karen|moira|tessa|fiona|catherine|linda|heera|natasha|clara|google us english/i,
  m: /\bmale|david|guy|mark|george|ryan|daniel|alex|fred|brian|andrew|christopher|eric|roger|steffan|james|richard|william|liam|thomas/i,
};
const female = (name) => NAMES.f.test(name);
const male = (name) => !female(name) && NAMES.m.test(name);

/** Best device voice for a speaker; the other sex or the first voice when there is no better one. Null: the learner's own. */
export function voiceFor(sex, voices) {
  const fits = sex === 'm' ? male : female;
  const found = voices.find((v) => fits(v.name));
  if (found) return found.key;
  // One known voice only: the other speaker should at least sound different.
  const other = voices.find((v) => !(sex === 'm' ? female : male)(v.name));
  return (other ?? voices[0])?.key ?? null;
}

const SHORT = /\b(?:Mr|Mrs|Ms|Dr|Prof|St|[A-Z])\.$/;

/** Browsers cut long phrases, so a turn goes sentence by sentence. «Mr.» and initials do not end one. */
export function sentences(text) {
  const src = String(text).replace(/\s+/g, ' ').trim();
  const out = [];
  let from = 0;
  // No lookbehind here: older Safari refuses to load a file that has one.
  for (const m of src.matchAll(/[.!?]["”’']?\s(?=["“‘']?[A-Z\d])/g)) {
    const end = m.index + m[0].length;
    const piece = src.slice(from, end).trim();
    if (SHORT.test(piece)) continue;
    out.push(piece);
    from = end;
  }
  if (from < src.length) out.push(src.slice(from));
  return out;
}

/** `lines`: [{ who?, voice, text }]. `reveal` shows the text, `hint` tells how it goes in the exam. */
export function Listen({ lines, reveal = false, label = 'Слушать запись', hint = false }) {
  const run = useRef(0);
  const [at, setAt] = useState(-1);
  const [error, setError] = useState('');
  const halt = () => { run.current++; stop(); setAt(-1); };
  useEffect(() => () => { if (run.current) { run.current++; stop(); } }, []);
  const start = async () => {
    const mine = ++run.current;
    setError('');
    const voices = deviceVoices.peek();
    for (let i = 0; i < lines.length; i++) {
      setAt(i);
      const selectedVoice = voiceFor(lines[i].voice, voices) ?? undefined;
      for (const sentence of sentences(lines[i].text)) {
        const ok = await playSentence(sentence, { rate: 1, selectedVoice, onError: setError });
        if (mine !== run.current) return;
        if (!ok) { setAt(-1); return; }
      }
      if (i < lines.length - 1) await new Promise((r) => setTimeout(r, 300));
      if (mine !== run.current) return;
    }
    setAt(-1);
  };
  const on = at >= 0;
  return (
    <div class="exm-listen">
      <div class="row">
        <Button variant={on ? 'secondary' : 'primary'} icon={on ? Square : Volume2} onClick={on ? halt : start}>{on ? 'Остановить' : label}</Button>
        {on && lines.length > 1 && <span class="muted" role="status">{at + 1} из {lines.length}</span>}
      </div>
      {hint && !reveal && <p class="muted">На экзамене запись звучит один раз. Текст откроется после ответов.</p>}
      {error && <p role="alert">{error}</p>}
      {reveal && (
        <div class="exm-listen__text" lang="en" data-phrase-context="">
          {lines.map((l, i) => <p key={i} class={i === at ? 'is-now' : undefined}>{l.who && <b>{l.who}: </b>}<GlossText text={l.text} /></p>)}
        </div>
      )}
    </div>
  );
}
