// Speaking-only blocks (spec §2.2): questions with the speaking timer, vocab, phrases, dialogues, tasks.
import { useEffect, useRef, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { Mic, Square, Play, RotateCcw, Plus, Check, Timer, Users, X } from 'lucide-preact';
import { AudioButton, Button, Chip, GlossText, ProgressBar, Segmented, Translation, cx } from '../../components/index.js';
import { progress } from '../../lib/store.js';
import { playSentence, stop as stopSpeech } from '../../lib/speech.js';
import { toastSuccess, toast } from '../../lib/toast.js';
import { Example, Md } from '../grammar/blocks.jsx';
import { formatClock } from '../grammar/model.js';
import { canRecord, micErrorMessage, startRecorder } from './recorder.js';
import { addToMyWords, isAdded } from './words.js';

/** Only one speaking timer / recorder is open at a time. */
const activeKey = signal(null);

const durLabel = (s) => (s >= 60 && s % 60 === 0 ? `${s / 60} мин` : `${s} с`);

/**
 * Timer with optional local recording. phases: idle → running → done.
 * `durations` in seconds; the recording stays on the device (playback only).
 */
export function SpeakTimer({ durations = [30, 60, 90], initial, onClose, label = 'Ответ вслух' }) {
  const [dur, setDur] = useState(initial ?? durations[Math.min(1, durations.length - 1)]);
  const [phase, setPhase] = useState('idle');
  const [left, setLeft] = useState(dur);
  const [rec, setRec] = useState(canRecord());
  const [msg, setMsg] = useState('');
  const [url, setUrl] = useState(null);
  const ctl = useRef(null);
  const timer = useRef(null);
  const urlRef = useRef(null);
  const alive = useRef(true);

  const clearTimer = () => { if (timer.current) { clearInterval(timer.current); timer.current = null; } };
  const dropUrl = () => { if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = null; } setUrl(null); };

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearTimer();
      ctl.current?.cancel();
      ctl.current = null;
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  const finish = async () => {
    clearTimer();
    setPhase('done');
    const c = ctl.current;
    ctl.current = null;
    if (!c) return;
    const blob = await c.stop();
    if (!alive.current || !blob) return;
    urlRef.current = URL.createObjectURL(blob);
    setUrl(urlRef.current);
  };

  const start = async () => {
    stopSpeech();
    dropUrl();
    setMsg('');
    setLeft(dur);
    if (rec && canRecord()) {
      try {
        ctl.current = await startRecorder();
      } catch (err) {
        ctl.current = null;
        setMsg(micErrorMessage(err));
      }
      if (!alive.current) { ctl.current?.cancel(); return; }
    }
    const end = Date.now() + dur * 1000;
    setPhase('running');
    clearTimer();
    timer.current = setInterval(() => {
      const rest = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(rest);
      if (rest <= 0) finish();
    }, 250);
  };

  const again = () => { dropUrl(); setPhase('idle'); setLeft(dur); setMsg(''); };

  return (
    <div class="sp-timer" role="group" aria-label={label}>
      {phase === 'idle' && (
        <>
          <div class="sp-timer__row">
            {durations.length > 1 ? (
              <Segmented label="Сколько говорить" value={dur} onChange={(v) => { setDur(Number(v)); setLeft(Number(v)); }} options={durations.map((d) => ({ value: d, label: durLabel(d) }))} />
            ) : <span class="sp-timer__fixed">{durLabel(durations[0])}</span>}
            {canRecord() && (
              <label class="sp-timer__rec">
                <input type="checkbox" checked={rec} onChange={(e) => setRec(e.currentTarget.checked)} />
                <span>Записать голос</span>
              </label>
            )}
          </div>
          {rec && <p class="sp-timer__hint">Запись останется только на этом устройстве: ты сможешь прослушать её и сравнить с образцом.</p>}
          <div class="sp-timer__actions">
            <Button icon={Mic} onClick={start}>Начать</Button>
            <Button variant="ghost" onClick={onClose}>Закрыть</Button>
          </div>
        </>
      )}
      {phase === 'running' && (
        <>
          <p class="sp-timer__clock" role="timer" aria-live="off"><span aria-hidden="true" class="sp-timer__dot" /> {formatClock(left)}</p>
          <ProgressBar value={dur - left} max={dur} label="Прошло времени" valueText={`осталось ${formatClock(left)}`} tone="accent" size="s" />
          <span class="visually-hidden" role="status">{left === 10 ? 'Осталось 10 секунд' : ''}</span>
          <div class="sp-timer__actions">
            <Button variant="secondary" icon={Square} onClick={finish}>Закончить</Button>
          </div>
        </>
      )}
      {phase === 'done' && (
        <>
          <p class="sp-timer__done" role="status"><Check aria-hidden="true" /> {left <= 0 ? 'Время вышло.' : 'Готово.'} Скажи ещё раз, если хочется лучше.</p>
          {url && (
            <div class="sp-timer__play">
              <p class="sp-timer__hint">Твоя запись (только на этом устройстве)</p>
              <audio controls src={url} preload="metadata" />
            </div>
          )}
          <div class="sp-timer__actions">
            <Button icon={RotateCcw} onClick={again}>Ещё раз</Button>
            <Button variant="ghost" onClick={onClose}>Закрыть</Button>
          </div>
        </>
      )}
      {msg && <p class="sp-timer__msg" role="alert">{msg}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- questions
function Question({ id, text }) {
  const open = activeKey.value === id;
  return (
    <li class={cx('sp-q', open && 'is-open')}>
      <div class="sp-q__row">
        <Md as="span" class="sp-q__text" text={text} />
        <AudioButton kind="sentence" text={String(text).replace(/[*`]/g, '')} size="s" />
        <Button variant={open ? 'soft' : 'secondary'} size="m" icon={Mic} aria-expanded={open} onClick={() => { activeKey.value = open ? null : id; }}>
          Ответить вслух
        </Button>
      </div>
      {open && <SpeakTimer onClose={() => { activeKey.value = null; }} />}
    </li>
  );
}

export function QuestionsBlock({ block, bi }) {
  return (
    <section class="sp-questions" aria-label={block.title || 'Вопросы'}>
      {block.title && <h3 class="sp-sub">{block.title}</h3>}
      {(block.groups ?? []).map((g, gi) => (
        <div class="sp-qgroup" key={gi}>
          {g.level && <p class="sp-qgroup__level"><Chip size="s">{g.level}</Chip></p>}
          <ol class="sp-qlist">
            {(g.items ?? []).map((q, qi) => <Question key={qi} id={`${bi}-${gi}-${qi}`} text={q} />)}
          </ol>
        </div>
      ))}
    </section>
  );
}

// ---------------------------------------------------------------- vocab
function VocabRow({ item }) {
  const [added, setAdded] = useState(() => isAdded(progress.value, item.en));
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (added || busy) return;
    setBusy(true);
    try {
      const r = await addToMyWords(item);
      setAdded(true);
      if (r.kind === 'queued') toastSuccess(`«${r.en}» из словаря попадёт в ближайшее занятие`);
      else if (r.kind === 'custom') toastSuccess(`«${r.en}» добавлено в «Мои слова»`);
      else toast(r.kind === 'learning' ? `«${r.en}» ты уже учишь` : `«${r.en}» уже в «Моих словах»`);
    } catch {
      toast('Не получилось добавить слово. Попробуй ещё раз.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <li class="sp-vocab__row">
      <div class="sp-vocab__main">
        <GlossText as="span" class="sp-vocab__en word" lang="en" text={item.en} />
        <Translation text={item.ru} />
        {item.ex && (
          <p class="sp-vocab__ex"><GlossText text={item.ex} /></p>
        )}
      </div>
      <div class="sp-vocab__tools">
        <AudioButton text={item.en} size="s" />
        {item.ex && <AudioButton kind="sentence" text={item.ex} size="s" label="Прослушать пример" />}
        <Button variant={added ? 'soft' : 'secondary'} icon={added ? Check : Plus} onClick={add} loading={busy} disabled={added} class="sp-vocab__add" aria-label={added ? 'Уже в моих словах' : `Добавить в мои слова: ${item.en}`}>
          {added ? 'В моих словах' : 'В мои слова'}
        </Button>
      </div>
    </li>
  );
}

export function VocabBlock({ block }) {
  return (
    <section class="sp-vocab" aria-label={block.title || 'Слова'}>
      <div class="sp-vocab__head">
        {block.title && <h3 class="sp-sub">{block.title}</h3>}
        {block.level && <Chip size="s">{block.level}</Chip>}
      </div>
      <ul class="sp-vocab__list">{(block.items ?? []).map((it, i) => <VocabRow key={i} item={it} />)}</ul>
    </section>
  );
}

// ---------------------------------------------------------------- phrases
export function PhrasesBlock({ block }) {
  return (
    <section class="sp-phrases" aria-label={block.title || 'Фразы'}>
      {block.title && <h3 class="sp-sub">{block.title}</h3>}
      <div class="lx-examples">{(block.items ?? []).map((it, i) => <Example key={i} en={it.en} ru={it.ru} note={it.note} />)}</div>
    </section>
  );
}

// ---------------------------------------------------------------- dialogue
export function DialogueBlock({ block }) {
  const lines = block.lines ?? [];
  const [now, setNow] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const run = useRef(0);
  const speakers = [...new Set(lines.map((l) => l.who))];

  useEffect(() => () => { run.current++; stopSpeech(); }, []);

  const stopAll = () => { run.current++; stopSpeech(); setPlaying(false); setNow(-1); };
  const playAll = async (from = 0) => {
    const token = ++run.current;
    setPlaying(true);
    for (let i = from; i < lines.length; i++) {
      if (token !== run.current) return;
      setNow(i);
      const ok = await playSentence(String(lines[i].en).replace(/[*`]/g, ''), { key: `dlg:${i}` });
      if (token !== run.current || !ok) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    if (token === run.current) { setPlaying(false); setNow(-1); }
  };

  return (
    <section class="sp-dialogue" aria-label={block.title || 'Диалог'}>
      <div class="sp-dialogue__head">
        {block.title && <h3 class="sp-sub">{block.title}</h3>}
        <Button variant={playing ? 'secondary' : 'soft'} icon={playing ? Square : Play} onClick={() => (playing ? stopAll() : playAll(0))}>
          {playing ? 'Остановить' : 'Прослушать диалог'}
        </Button>
      </div>
      <ol class="sp-dialogue__lines">
        {lines.map((l, i) => (
          <li class={cx('sp-line', speakers.indexOf(l.who) % 2 === 1 && 'is-alt', now === i && 'is-now')} key={i}>
            <span class="sp-line__who">{l.who}</span>
            <div class="sp-line__bubble">
              <div class="sp-line__en">
                <Md text={l.en} />
                <button type="button" class="icon-btn icon-btn--ghost icon-btn--s sp-line__play" aria-label={`Прослушать реплику ${i + 1}`} title="Прослушать с этой реплики" onClick={() => { stopAll(); playAll(i); }}>
                  <Play class="icon-btn__icon" aria-hidden="true" />
                </button>
              </div>
              {l.ru && <Translation block text={<Md text={l.ru} />} />}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ---------------------------------------------------------------- task
export function TaskBlock({ block, bi }) {
  const id = `task-${bi}`;
  const open = activeKey.value === id;
  const secs = block.minutes ? Math.round(block.minutes * 60) : 120;
  return (
    <section class="sp-task" aria-label={block.title || 'Задание'}>
      <header class="sp-task__head">
        <Users aria-hidden="true" class="sp-task__icon" />
        <h3 class="sp-sub">{block.title}</h3>
        {block.level && <Chip size="s">{block.level}</Chip>}
        {block.minutes && <span class="sp-task__min"><Timer aria-hidden="true" /> {block.minutes} мин</span>}
      </header>
      {block.text && <Md as="p" class="lx-p" text={block.text} />}
      {block.roles?.length > 0 && (
        <div class="sp-roles">
          {block.roles.map((r, i) => (
            <div class="sp-role" key={i}>
              <h4>{r.name}</h4>
              <Md as="p" text={r.text} />
            </div>
          ))}
        </div>
      )}
      {open ? (
        <SpeakTimer durations={[secs]} initial={secs} label="Таймер задания" onClose={() => { activeKey.value = null; }} />
      ) : (
        <div><Button icon={Timer} onClick={() => { activeKey.value = id; }}>Запустить таймер</Button></div>
      )}
    </section>
  );
}

export const SPEAKING_BLOCKS = {
  questions: (b, i) => <QuestionsBlock block={b} bi={i} />,
  vocab: (b) => <VocabBlock block={b} />,
  phrases: (b) => <PhrasesBlock block={b} />,
  dialogue: (b) => <DialogueBlock block={b} />,
  task: (b, i) => <TaskBlock block={b} bi={i} />,
};

export const closeSpeakTimers = () => { activeKey.value = null; };
