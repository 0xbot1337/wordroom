// A short run of questions with an explanation after each answer. Shared by themed lessons, «Слабые места», similar
// words and paraphrase. task: { q, right, wrong: [], why, proof?, kind?, lang?, type?: 'type', accept?: [] }.
// proof: a sentence of `body` (paragraphs); the learner looks for it before it is shown.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Button, OptionButton, ProgressBar, TextInput } from '../../components/index.js';
import { normalize } from '../../lib/normalize.js';
import { useHotkeys } from '../../lib/hotkeys.js';
import { shuffle } from '../text.js';
import { Line, useLang } from './lang.jsx';
import './kit.css';

export const sentencesOf = (paragraphs) => paragraphs.flatMap((p) => p.match(/[^.!?]+[.!?]+[”’"]?|[^.!?]+$/g) ?? []).map((s) => s.trim()).filter(Boolean);
const same = (a, b) => normalize(a) === normalize(b);

/** The sentences around the proof, one of them is right. The learner presses the one that gives the answer. */
export function ProofPicker({ paragraphs, proof, onFound }) {
  const [tried, tryAt] = useState([]);
  const lang = useLang();
  const list = useMemo(() => {
    const home = paragraphs.find((p) => p.includes(proof)) ?? paragraphs.find((p) => sentencesOf([p]).some((s) => proof.includes(s)));
    if (!home) return [];
    const near = sentencesOf([home]);
    const other = paragraphs[paragraphs.indexOf(home) + 1] ?? paragraphs[paragraphs.indexOf(home) - 1];
    return near.length > 2 || !other ? near : [...near, ...sentencesOf([other])];
  }, [proof]);
  const right = (s) => proof.includes(s) || s.includes(proof);
  const found = tried.some((i) => right(list[i]));
  if (list.length < 2) return <Proof text={proof} />;
  return (
    <div class="kit-proof">
      <p><strong>{found ? 'Верно, ответ здесь' : 'Найди предложение, которое это подтверждает'}</strong></p>
      <p lang={lang} class="kit-proof__text">
        {list.map((s, i) => (
          <button key={i} type="button" disabled={found || tried.includes(i)} class={tried.includes(i) ? (right(s) ? 'is-right' : 'is-wrong') : ''}
            onClick={() => { tryAt([...tried, i]); if (right(s)) onFound?.(tried.length === 0); }}>{s} </button>
        ))}
      </p>
      {!found && tried.length > 0 && <p role="status">Не это предложение. Попробуй другое.</p>}
      {!found && tried.length > 1 && <Button variant="ghost" onClick={() => tryAt([...tried, list.findIndex(right)])}>Показать</Button>}
    </div>
  );
}
const Proof = ({ text }) => <p class="kit-proof"><span class="muted">Подтверждение:</span> <Line as="q" text={text} /></p>;

export function Quiz({ tasks, body = null, label = 'Задания', onDone, onAnswer, doneLabel = 'Дальше' }) {
  const lang = useLang();
  const [at, go] = useState(0);
  const [pick, choose] = useState(null); // text of the answer
  const [typed, type] = useState('');
  const [again, repeat] = useState([]); // tasks answered wrongly come back once at the end
  const ok = useRef(0), finished = useRef(false), box = useRef(null);
  const queue = [...tasks, ...again];
  const task = queue[at];
  const options = useMemo(() => (task && task.type !== 'type' ? shuffle([task.right, ...task.wrong]) : []), [at]);
  const second = at >= tasks.length;
  const isRight = pick != null && (task.type === 'type' ? [task.right, ...(task.accept ?? [])].some((a) => same(a, pick)) : pick === task.right);
  useEffect(() => { box.current?.querySelector(task?.type === 'type' ? 'input' : '.kit-quiz__q')?.focus?.({ preventScroll: true }); }, [at]);
  if (!task) return null;
  const answer = (v) => {
    if (pick != null || v == null || !String(v).trim()) return;
    choose(v);
    const good = task.type === 'type' ? [task.right, ...(task.accept ?? [])].some((a) => same(a, v)) : v === task.right;
    if (good && !second) ok.current += 1;
    if (!good && !second) repeat([...again, task]);
    onAnswer?.(task, good, second);
  };
  const next = () => {
    if (pick == null) return;
    if (at + 1 < queue.length) { go(at + 1); choose(null); type(''); return; }
    if (!finished.current) { finished.current = true; onDone?.(ok.current, tasks.length); }
  };
  useHotkeys({
    1: () => answer(options[0]), 2: () => answer(options[1]), 3: () => answer(options[2]), 4: () => answer(options[3]), 5: () => answer(options[4]),
    Enter: { allowInInput: true, handler: () => (pick != null ? next() : task.type === 'type' && answer(typed)) },
  });
  return (
    <section class="kit-quiz" ref={box} aria-label={label}>
      <ProgressBar size="s" value={at} max={queue.length} label={label} valueText={`${at + 1} из ${queue.length}`} />
      <p class="muted">{second ? 'Ещё раз то, что не получилось' : `${label} · ${at + 1} из ${tasks.length}`}</p>
      <p class="kit-quiz__q" tabIndex={-1} lang={task.lang ?? lang}>{task.q}</p>
      {task.type === 'type' ? (
        <div class="row kit-quiz__type">
          <TextInput lang={lang} aria-label="Твой ответ" autocomplete="off" autocapitalize="off" spellcheck={false} value={pick ?? typed} readOnly={pick != null} onInput={(e) => type(e.currentTarget.value)} />
          {pick == null && <Button disabled={!typed.trim()} onClick={() => answer(typed)}>Проверить</Button>}
        </div>
      ) : (
        <div class="kit-quiz__options">
          {options.map((o, i) => (
            <OptionButton key={o} index={i} lang={/[а-яё]/i.test(o) ? 'ru' : lang} onClick={() => answer(o)}
              state={pick == null ? 'idle' : o === task.right ? 'correct' : o === pick ? 'wrong' : 'disabled'}>{o}</OptionButton>
          ))}
        </div>
      )}
      {pick != null && (
        <div class="kit-quiz__after" role="status">
          <p><strong>{isRight ? 'Верно.' : <>Пока нет. Правильно: <span lang={/[а-яё]/i.test(task.right) ? 'ru' : lang}>{task.right}</span>.</>}</strong> {task.why}</p>
          {task.proof && (body ? <ProofPicker key={at} paragraphs={body} proof={task.proof} /> : <Proof text={task.proof} />)}
          <Button onClick={next}>{at + 1 < queue.length ? 'Дальше' : doneLabel}</Button>
        </div>
      )}
    </section>
  );
}
