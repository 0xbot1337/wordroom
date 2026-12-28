// Tasks without an automatic key: building a sentence (checked by the site), writing and speaking (the learner
// compares the answer with a model and marks a checklist). Value of the last two: { text?, shown, checks: [index] }.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Clock, Eye, Mic, Square } from 'lucide-preact';
import { Button, Segmented, Textarea, WritingHints, cx } from '../../components/index.js';
import { canRecord, micErrorMessage, startRecorder } from '../speaking/recorder.js';
import { countWords, formatTimer, orderPieces } from './model.js';
import { CopyButton } from '../plus/CopyButton.jsx';
import { Listen } from './listen.jsx';
import { Txt } from './text.jsx';

// ---------------------------------------------------------------- build a sentence
export function Order({ item, value, onChange, checked, right }) {
  const pieces = orderPieces(item);
  const chosen = Array.isArray(value) ? value : [];
  const put = (i) => onChange([...chosen, i]);
  const take = (k) => onChange(chosen.filter((_, j) => j !== k));
  return (
    <div class="exm-order">
      <div class={cx('exm-order__line', checked && (right ? 'is-right' : 'is-wrong'))} role="group" aria-label="Твоё предложение" lang="en">
        {item.start && <span>{item.start}</span>}
        {chosen.map((i, k) => (checked
          ? <span key={i} class="chip">{pieces[i]}</span>
          : <button key={i} type="button" class="chip chip--interactive" aria-label={`Убрать: ${pieces[i]}`} onClick={() => take(k)}>{pieces[i]}</button>))}
        {!chosen.length && <span class="muted" lang="ru">Нажимай на части по порядку</span>}
        {item.end && <span>{item.end}</span>}
      </div>
      {!checked && (
        <div class="exm-bank" role="group" aria-label="Части предложения" lang="en">
          {pieces.map((p, i) => <button key={i} type="button" class="chip chip--interactive" disabled={chosen.includes(i)} onClick={() => put(i)}>{p}</button>)}
        </div>
      )}
      {!checked && item.extra?.length > 0 && <p class="muted">Лишние части: {item.extra.length}.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- shared
/** Counts down from `seconds`; calls `onEnd` once. */
function useCountdown(onEnd) {
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(0);
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    if (!until) return undefined;
    const timer = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= until) { setUntil(0); end.current?.(); }
    }, 250);
    return () => clearInterval(timer);
  }, [until]);
  return {
    left: until ? Math.max(0, until - now) : 0,
    running: Boolean(until),
    start: (seconds) => { setNow(Date.now()); setUntil(Date.now() + seconds * 1000); },
    stop: () => setUntil(0),
  };
}

/** Answers of several levels (item.models) or one model answer, with the phrases worth taking. */
function Models({ item }) {
  const list = item.models?.length ? item.models : [{ band: '', text: item.model }];
  const [at, setAt] = useState(Math.min(1, list.length - 1));
  const m = list[at];
  return (
    <div class="exm-models">
      {list.length > 1 && <Segmented block label="Уровень ответа" value={at} onChange={setAt} options={list.map((x, i) => ({ value: i, label: `Балл ${x.band}` }))} />}
      <div>{String(m.text).split(/\n{2,}/).map((p, i) => <Txt as="p" key={`${at}-${i}`} text={p} />)}</div>
      {m.note && <p class="exm-models__note"><Txt text={m.note} /></p>}
      {item.useful?.length > 0 && (
        <div>
          <p class="muted">Слова и фразы по теме</p>
          <ul class="exm-useful">{item.useful.map((u) => <li key={u.en}><Txt as="strong" text={u.en} /> — {u.ru}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

function Compare({ item, value, onChange, checked }) {
  const checks = value?.checks ?? [];
  const toggle = (i) => onChange({ ...value, checks: checks.includes(i) ? checks.filter((x) => x !== i) : [...checks, i] });
  return (
    <div class="exm-compare">
      <details open={!checked}>
        <summary>{item.models?.length > 1 ? 'Ответы на разные баллы' : 'Образец ответа'}</summary>
        <Models item={item} />
      </details>
      <fieldset disabled={checked}>
        <legend>Проверь свой ответ: что в нём есть?</legend>
        {item.checks.map((c, i) => <label key={i} class="exm-check"><input type="checkbox" checked={checks.includes(i)} onChange={() => toggle(i)} /> <Txt text={c} gloss={false} /></label>)}
      </fieldset>
    </div>
  );
}

// ---------------------------------------------------------------- writing
export function Essay({ item, value, onChange, checked }) {
  const text = value?.text ?? '';
  const n = countWords(text);
  const [min, max] = item.words;
  const [over, setOver] = useState(false);
  const clock = useCountdown(() => setOver(true));
  const locked = checked || value?.shown;
  return (
    <div class="exm-open">
      {!locked && (
        <div class="row">
          <Button variant="secondary" size="s" icon={Clock} onClick={() => { setOver(false); if (clock.running) clock.stop(); else clock.start(item.minutes * 60); }}>
            {clock.running ? `Осталось ${formatTimer(clock.left)}` : `Засечь ${item.minutes} мин`}
          </Button>
          {over && <span role="status">Время вышло. Допиши мысль и сравни с образцом.</span>}
        </div>
      )}
      <Textarea value={text} rows={12} readOnly={locked} lang="en" spellcheck={false} aria-label="Твой текст" onInput={(e) => onChange({ ...value, text: e.currentTarget.value })} />
      <p class="muted" role="status">Слов: {n}. Нужно от {min}{n > max ? `, а больше ${max} уже отнимает время на проверку` : ''}.</p>
      {!locked && <Button icon={Eye} variant="secondary" disabled={n < 20} onClick={() => { clock.stop(); onChange({ ...value, shown: true, checks: [] }); }}>Сравнить с образцом</Button>}
      {locked && <WritingHints text={text} delay={0} />}
      {locked && n > 0 && <CopyButton text={text} size="s">Скопировать мой текст</CopyButton>}
      {locked && <Compare item={item} value={value} onChange={onChange} checked={checked} />}
    </div>
  );
}

// ---------------------------------------------------------------- speaking
export function Speak({ item, value, onChange, checked }) {
  const [phase, setPhase] = useState('idle'); // idle | prep | talk | done
  const [clip, setClip] = useState(null);
  const [note, setNote] = useState('');
  const rec = useRef(null);
  const alive = useRef(true);
  const url = useRef(null);
  const forget = () => { if (url.current) URL.revokeObjectURL(url.current); url.current = null; };
  useEffect(() => () => { alive.current = false; rec.current?.cancel(); forget(); }, []);

  const talk = async () => {
    setPhase('talk');
    clock.start(item.seconds);
    if (!canRecord()) return;
    try {
      const r = await startRecorder();
      if (!alive.current) r.cancel(); else rec.current = r;
    } catch (err) { if (alive.current) setNote(micErrorMessage(err)); }
  };
  const finish = async () => {
    clock.stop();
    setPhase('done');
    const r = rec.current;
    rec.current = null;
    const blob = await r?.stop();
    if (!blob || !alive.current) return;
    forget();
    url.current = URL.createObjectURL(blob);
    setClip(url.current);
  };
  const clock = useCountdown(() => { if (phase === 'prep') talk(); else finish(); });
  const start = () => {
    setNote(''); setClip(null); forget();
    if (item.prep) { setPhase('prep'); clock.start(item.prep); } else talk();
  };
  const shown = checked || value?.shown;
  const busy = phase === 'prep' || phase === 'talk';
  return (
    <div class="exm-open">
      {!checked && (
        <div class="row">
          {phase === 'prep' && <Button icon={Mic} onClick={() => { clock.stop(); talk(); }}>Начать говорить</Button>}
          {phase === 'talk' && <Button icon={Square} onClick={finish}>Закончить</Button>}
          {!busy && <Button icon={Mic} variant={phase === 'done' ? 'secondary' : 'primary'} onClick={start}>{phase === 'done' ? 'Ответить ещё раз' : 'Ответить вслух'}</Button>}
          {busy && <span class="exm-open__clock" role="timer">{phase === 'prep' ? 'Подготовка' : 'Ответ'} {formatTimer(clock.left)}</span>}
        </div>
      )}
      {!checked && phase === 'idle' && <p class="muted">{item.prep ? `${formatTimer(item.prep * 1000)} на подготовку, затем ` : ''}{formatTimer(item.seconds * 1000)} на ответ. Запись остаётся в этой вкладке и никуда не отправляется.</p>}
      {note && <p role="status">{note}</p>}
      {clip && <audio controls src={clip} aria-label="Мой ответ" />}
      {!shown && <Button icon={Eye} variant="secondary" disabled={busy} onClick={() => onChange({ ...value, shown: true, checks: [] })}>Сравнить с образцом</Button>}
      {shown && <Compare item={item} value={value} onChange={onChange} checked={checked} />}
    </div>
  );
}

/** Spoken prompt of one item. */
export const Say = ({ item, reveal }) => <Listen lines={[{ voice: 'f', text: item.say }]} reveal={reveal} label="Слушать" />;
